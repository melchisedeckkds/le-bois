-- ============================================================================
-- LE BOIS — 0011 : messagerie « façon WhatsApp » + notifications sur le téléphone
--
--   * réponse à un message précis (citation) et tags @pseudo dans les coins ;
--   * état de lecture par personne et par conversation : messages non lus, « premier message non lu »,
--     coches « lu » en message direct, sourdine ;
--   * suppression « pour tous » de ses propres messages (la bulle devient « message supprimé ») ;
--   * notifications Web Push (téléphone verrouillé / application fermée) ;
--   * likes : une seule réaction par compte (durcissement, quel que soit le masque Mesquin).
--
-- Cette migration est rejouable sans danger (create or replace / if not exists).
-- ============================================================================

-- ───────────── Colonnes et tables ─────────────

alter table public.messages add column if not exists reply_to uuid references public.messages(id) on delete set null;
alter table public.messages add column if not exists mentions text[] not null default '{}';

-- état de lecture + sourdine, par personne et par conversation (jamais exposé : schéma coffre)
create table if not exists coffre.conv_reads (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  muted boolean not null default false,
  primary key (conversation_id, user_id)
);
alter table coffre.conv_reads enable row level security;

-- appareils abonnés aux notifications (un compte peut en avoir plusieurs, 5 au maximum)
create table if not exists coffre.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  ua text not null default '',
  created_date timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on coffre.push_subscriptions (user_id);
alter table coffre.push_subscriptions enable row level security;

-- adresse de la fonction d'envoi + secret partagé (à renseigner une fois, voir 0012_config_push.sql)
create table if not exists coffre.push_settings (key text primary key, value text not null);
alter table coffre.push_settings enable row level security;

-- Pour ne pas inonder tout le monde de « non lus » au déploiement : tout l'historique existant est considéré comme lu.
insert into coffre.conv_reads (conversation_id, user_id, last_read_at)
select g.conversation_id, m.user_id, now()
  from coffre.group_members m join public.groups g on g.id = m.group_id
 where m.status = 'active' and g.conversation_id is not null
on conflict do nothing;
insert into coffre.conv_reads (conversation_id, user_id, last_read_at)
select conversation_id, user_id, now() from coffre.conversation_members
on conflict do nothing;

-- ───────────── Fonctions internes ─────────────

-- Droit d'accès à une conversation (coin : membre actif ; direct : participant). Retourne un descriptif.
create or replace function coffre.chat_access(cid uuid, u uuid) returns jsonb
language plpgsql as $$
declare c public.conversations; g public.groups; m coffre.group_members; cm coffre.conversation_members; o coffre.conversation_members;
begin
  select * into c from public.conversations where id = cid;
  if not found then perform coffre.fail('Conversation introuvable.', 'NOT_FOUND'); end if;
  if c.kind = 'group' then
    select * into g from public.groups where conversation_id = cid and status = 'active' limit 1;
    if not found then perform coffre.fail('Ce coin n’existe pas.', 'NOT_FOUND'); end if;
    select * into m from coffre.group_members where group_id = g.id and user_id = u and status = 'active';
    if not found then perform coffre.fail('Tu n’es pas membre de ce coin.', 'NOT_MEMBER'); end if;
    return jsonb_build_object('kind', 'group', 'groupId', g.id, 'name', g.name,
      'since', case when g.archive_policy = 'since_join' then m.joined_at end);
  end if;
  select * into cm from coffre.conversation_members where conversation_id = cid and user_id = u;
  if not found then perform coffre.fail('Cette conversation ne t’appartient pas.', 'FORBIDDEN'); end if;
  select * into o from coffre.conversation_members where conversation_id = cid and user_id <> u limit 1;
  return jsonb_build_object('kind', 'direct', 'other', o.user_id, 'myStatus', cm.status);
end $$;

-- Jusqu'où cette personne a lu (à défaut : son arrivée dans le coin / la création de la conversation)
create or replace function coffre.read_mark(cid uuid, u uuid) returns timestamptz
language sql stable as $$
  select coalesce(
    (select last_read_at from coffre.conv_reads where conversation_id = cid and user_id = u),
    (select m.joined_at from coffre.group_members m join public.groups g on g.id = m.group_id
      where g.conversation_id = cid and m.user_id = u limit 1),
    (select created_date from public.conversations where id = cid))
$$;

-- Nombre de messages non lus (les siens, les messages supprimés et les messages système ne comptent pas)
create or replace function coffre.conv_unread(cid uuid, u uuid) returns int
language plpgsql stable as $$
declare lr timestamptz := coffre.read_mark(cid, u); n int;
begin
  select count(*)::int into n from public.messages ms
   where ms.conversation_id = cid and not ms.deleted and ms.kind <> 'system' and ms.created_date > lr
     and not exists (select 1 from coffre.record_owners o
                      where o.target_type = 'message' and o.target_id = ms.id and o.user_id = u);
  return n;
end $$;

-- Un message tel que l'application l'affiche (avec la citation éventuelle)
create or replace function coffre.msg_json(ms public.messages, u uuid) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'id', ms.id, 'conversation_id', ms.conversation_id,
    'body', case when ms.deleted then '' else ms.body end,
    'kind', ms.kind, 'author_kind', ms.author_kind, 'author_handle', ms.author_handle,
    'author_avatar', ms.author_avatar, 'created_date', ms.created_date, 'deleted', ms.deleted,
    'mentions', to_jsonb(ms.mentions),
    'mine', exists (select 1 from coffre.record_owners o
                     where o.target_type = 'message' and o.target_id = ms.id and o.user_id = u),
    'reply', (select jsonb_build_object('id', r.id, 'author_kind', r.author_kind, 'author_handle', r.author_handle,
                'body', case when r.deleted then '' else left(r.body, 140) end, 'deleted', r.deleted)
                from public.messages r where r.id = ms.reply_to))
$$;

-- ───────────── Notifications Web Push (envoi par la fonction « send-push », voir supabase/functions) ─────────────

-- Envoie la liste « appareil + contenu » à la fonction d'envoi. Silencieux et asynchrone : ne bloque jamais l'action.
-- Sans configuration (0012) ou sans l'extension pg_net, rien n'est envoyé et rien ne casse.
create or replace function coffre.push_send(items jsonb) returns void
language plpgsql as $$
declare v_url text; v_secret text;
begin
  if items is null or jsonb_typeof(items) <> 'array' or jsonb_array_length(items) = 0 then return; end if;
  select value into v_url from coffre.push_settings where key = 'url';
  select value into v_secret from coffre.push_settings where key = 'secret';
  if coalesce(v_url, '') = '' or coalesce(v_secret, '') = '' then return; end if;
  if to_regnamespace('net') is null then return; end if;
  execute 'select net.http_post(url := $1, body := $2, headers := $3)'
    using v_url, jsonb_build_object('items', items),
          jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', v_secret);
exception when others then null;
end $$;

create or replace function coffre.push_items(u uuid, payload jsonb) returns jsonb
language sql stable as $$
  select coalesce(jsonb_agg(jsonb_build_object('endpoint', endpoint, 'p256dh', p256dh, 'auth', auth, 'payload', payload)), '[]'::jsonb)
    from coffre.push_subscriptions where user_id = u
$$;

-- Toute notification enregistrée dans l'application part aussi sur le téléphone.
-- Vie privée : sous le masque Mesquin (et pour les sanctions), l'écran verrouillé n'affiche JAMAIS le détail.
create or replace function coffre.trg_push_notification() returns trigger language plpgsql as $$
declare pl jsonb; lnk text := coalesce(nullif(new.link, ''), '/notifications');
begin
  if left(lnk, 1) <> '/' then lnk := '/notifications'; end if;
  if new.persona_kind = 'mesquin' or new.type = 'sanction' then
    pl := jsonb_build_object('title', 'LE BOIS', 'body', 'Nouvelle notification', 'url', '/notifications', 'tag', 'notif-' || new.id);
  else
    pl := jsonb_build_object('title', 'LE BOIS', 'body', left(new.text, 140), 'url', lnk, 'tag', 'notif-' || new.id);
  end if;
  perform coffre.push_send(coffre.push_items(new.user_id, pl));
  return new;
exception when others then return new;
end $$;
drop trigger if exists push_notification on coffre.notifications;
create trigger push_notification after insert on coffre.notifications
  for each row execute function coffre.trg_push_notification();

-- Nouveau message : on prévient les autres membres (sauf sourdine). Les personnes tagguées reçoivent leur propre
-- notification « mention », donc pas de doublon ici. Membre sous masque Mesquin : aucun détail sur l'écran verrouillé.
create or replace function coffre.push_message(mid uuid, author uuid) returns void
language plpgsql as $$
declare
  ms public.messages; c public.conversations; g public.groups; r record; items jsonb := '[]'::jsonb; pl jsonb;
  pre text; who text; ment text[];
begin
  select * into ms from public.messages where id = mid;
  if not found or ms.deleted or ms.kind = 'system' then return; end if;
  select * into c from public.conversations where id = ms.conversation_id;
  pre := left(regexp_replace(ms.body, '\s+', ' ', 'g'), 100);
  who := case when ms.author_kind = 'mesquin' then ms.author_handle else '@' || ms.author_handle end;
  select coalesce(array_agg(lower(x)), '{}') into ment from unnest(ms.mentions) x;
  if c.kind = 'group' then
    select * into g from public.groups where conversation_id = c.id limit 1;
    if not found then return; end if;
    for r in
      select m.user_id, m.persona_kind from coffre.group_members m
        left join coffre.conv_reads cr on cr.conversation_id = c.id and cr.user_id = m.user_id
       where m.group_id = g.id and m.status = 'active' and m.user_id <> author
         and coalesce(cr.muted, false) = false and not (lower(m.handle) = any(ment))
       limit 200
    loop
      if r.persona_kind = 'mesquin' then
        pl := jsonb_build_object('title', 'LE BOIS', 'body', 'Nouveau message', 'url', '/coins/' || g.id, 'tag', 'conv-' || c.id);
      else
        pl := jsonb_build_object('title', left(g.name, 60), 'body', who || ' : ' || pre, 'url', '/coins/' || g.id, 'tag', 'conv-' || c.id);
      end if;
      items := items || coffre.push_items(r.user_id, pl);
    end loop;
  else
    for r in
      select cm.user_id from coffre.conversation_members cm
        left join coffre.conv_reads cr on cr.conversation_id = c.id and cr.user_id = cm.user_id
       where cm.conversation_id = c.id and cm.status = 'active' and cm.user_id <> author and coalesce(cr.muted, false) = false
    loop
      pl := jsonb_build_object('title', who, 'body', pre, 'url', '/coins/messages/' || c.id, 'tag', 'conv-' || c.id);
      items := items || coffre.push_items(r.user_id, pl);
    end loop;
  end if;
  perform coffre.push_send(items);
exception when others then null;
end $$;

-- ───────────── RPC : abonnement aux notifications ─────────────

create or replace function public.bois_push_subscribe(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.uid(); ep text := btrim(coalesce(p->>'endpoint', ''));
  k1 text := coalesce(p->>'p256dh', ''); k2 text := coalesce(p->>'auth', '');
begin
  if ep !~ '^https://' or length(ep) > 700 or length(k1) not between 60 and 120 or length(k2) not between 12 and 40 then
    perform coffre.fail('Abonnement invalide.');
  end if;
  perform coffre.hit(u, 'push_sub', 30, interval '1 day', 'Trop d’abonnements aujourd’hui. Réessaie demain.');
  -- un téléphone partagé : l'appareil passe au compte qui vient de s'y connecter
  insert into coffre.push_subscriptions (user_id, endpoint, p256dh, auth, ua)
  values (u, ep, k1, k2, left(coalesce(p->>'ua', ''), 200))
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, ua = excluded.ua, created_date = now();
  delete from coffre.push_subscriptions
   where user_id = u and id not in (select id from coffre.push_subscriptions where user_id = u order by created_date desc limit 5);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.bois_push_unsubscribe(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid();
begin
  if nullif(p->>'endpoint', '') is not null then
    delete from coffre.push_subscriptions where user_id = u and endpoint = p->>'endpoint';
  else
    delete from coffre.push_subscriptions where user_id = u;
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- Appelée UNIQUEMENT par la fonction d'envoi (clé de service) pour retirer les appareils qui ne répondent plus.
create or replace function public.push_prune_service(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
begin
  delete from coffre.push_subscriptions
   where endpoint = any (array(select jsonb_array_elements_text(coalesce(p->'endpoints', '[]'::jsonb))));
  return jsonb_build_object('ok', true);
end $$;

-- ───────────── RPC : messagerie ─────────────

-- Ouverture d'une conversation : fenêtre de messages autour du dernier message lu + nombre de non lus.
create or replace function public.bois_chat_open(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.uid(); cid uuid := (p->>'conversationId')::uuid; a jsonb := coffre.chat_access(cid, u);
  since timestamptz := nullif(a->>'since', '')::timestamptz; lr timestamptz := coffre.read_mark(cid, u);
  n_after int; lim int; ids uuid[]; old_cd timestamptz; msgs jsonb; fu uuid; unread int; more boolean := false;
  other_read timestamptz; mt boolean;
begin
  select count(*) into n_after from public.messages
   where conversation_id = cid and created_date > lr and (since is null or created_date >= since);
  lim := case when n_after = 0 then 40 else least(n_after, 150) + 25 end;
  select array_agg(id) into ids from (
    select id from public.messages where conversation_id = cid and (since is null or created_date >= since)
     order by created_date desc, id desc limit lim) q;
  ids := coalesce(ids, '{}');
  select min(created_date) into old_cd from public.messages where id = any(ids);
  if old_cd is not null then
    more := exists (select 1 from public.messages where conversation_id = cid and created_date < old_cd
                     and (since is null or created_date >= since));
  end if;
  select coalesce(jsonb_agg(coffre.msg_json(m, u) order by m.created_date, m.id), '[]') into msgs
    from public.messages m where m.id = any(ids);
  select ms.id into fu from public.messages ms
   where ms.id = any(ids) and not ms.deleted and ms.kind <> 'system' and ms.created_date > lr
     and not exists (select 1 from coffre.record_owners o where o.target_type = 'message' and o.target_id = ms.id and o.user_id = u)
   order by ms.created_date, ms.id limit 1;
  unread := coffre.conv_unread(cid, u);
  if a->>'kind' = 'direct' then
    select last_read_at into other_read from coffre.conv_reads where conversation_id = cid and user_id = (a->>'other')::uuid;
  end if;
  select coalesce(muted, false) into mt from coffre.conv_reads where conversation_id = cid and user_id = u;
  return jsonb_build_object('messages', msgs, 'hasMore', more, 'firstUnreadId', fu, 'unreadCount', unread,
    'lastReadAt', lr, 'otherReadAt', other_read, 'muted', coalesce(mt, false));
end $$;

-- Derniers messages (rafraîchissement) ou page de messages plus anciens (`before` + `beforeId`).
create or replace function public.bois_chat_messages(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.uid(); cid uuid := (p->>'conversationId')::uuid; a jsonb := coffre.chat_access(cid, u);
  since timestamptz := nullif(a->>'since', '')::timestamptz;
  b_cd timestamptz := nullif(p->>'before', '')::timestamptz; b_id uuid := nullif(p->>'beforeId', '')::uuid;
  lim int := least(greatest(coalesce((p->>'limit')::int, case when nullif(p->>'before', '') is null then 60 else 40 end), 1), 100);
  ids uuid[]; old_cd timestamptz; msgs jsonb; more boolean := false; other_read timestamptz;
begin
  select array_agg(id) into ids from (
    select id from public.messages
     where conversation_id = cid and (since is null or created_date >= since)
       and (b_cd is null or (created_date, id) < (b_cd, coalesce(b_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
     order by created_date desc, id desc limit lim) q;
  ids := coalesce(ids, '{}');
  select min(created_date) into old_cd from public.messages where id = any(ids);
  if old_cd is not null then
    more := exists (select 1 from public.messages where conversation_id = cid and created_date < old_cd
                     and (since is null or created_date >= since));
  end if;
  select coalesce(jsonb_agg(coffre.msg_json(m, u) order by m.created_date, m.id), '[]') into msgs
    from public.messages m where m.id = any(ids);
  if a->>'kind' = 'direct' then
    select last_read_at into other_read from coffre.conv_reads where conversation_id = cid and user_id = (a->>'other')::uuid;
  end if;
  return jsonb_build_object('messages', msgs, 'hasMore', more, 'otherReadAt', other_read);
end $$;

-- « J'ai lu jusqu'à ce message » (sans `messageId` : tout est lu). Ne recule jamais.
create or replace function public.bois_chat_read(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid(); cid uuid := (p->>'conversationId')::uuid; a jsonb; mark timestamptz;
begin
  a := coffre.chat_access(cid, u);
  if nullif(p->>'messageId', '') is not null then
    select created_date into mark from public.messages where id = (p->>'messageId')::uuid and conversation_id = cid;
  end if;
  mark := greatest(coalesce(mark, now()), coffre.read_mark(cid, u));
  insert into coffre.conv_reads (conversation_id, user_id, last_read_at) values (cid, u, mark)
  on conflict (conversation_id, user_id)
    do update set last_read_at = greatest(coffre.conv_reads.last_read_at, excluded.last_read_at);
  return jsonb_build_object('ok', true);
end $$;

-- Total des messages non lus (pastille de l'onglet « Les Coins » et de l'icône de l'application). Sourdine exclue.
create or replace function public.bois_unread_messages()
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid(); total int := 0; r record;
begin
  for r in
    select g.conversation_id as cid from coffre.group_members m join public.groups g on g.id = m.group_id
     where m.user_id = u and m.status = 'active' and g.status = 'active' and g.conversation_id is not null
    union all
    select conversation_id from coffre.conversation_members where user_id = u and status in ('active', 'pending')
  loop
    if not coalesce((select muted from coffre.conv_reads where conversation_id = r.cid and user_id = u), false) then
      total := total + coffre.conv_unread(r.cid, u);
    end if;
  end loop;
  return jsonb_build_object('count', total);
end $$;

create or replace function public.bois_chat_mute(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid(); cid uuid := (p->>'conversationId')::uuid; mt boolean := coalesce((p->>'muted')::boolean, true);
begin
  perform coffre.chat_access(cid, u);
  insert into coffre.conv_reads (conversation_id, user_id, last_read_at, muted)
  values (cid, u, coffre.read_mark(cid, u), mt)
  on conflict (conversation_id, user_id) do update set muted = excluded.muted;
  return jsonb_build_object('ok', true, 'muted', mt);
end $$;

-- Supprimer SON message pour tous : le texte est effacé de la base, la bulle devient « Ce message a été supprimé ».
create or replace function public.bois_delete_message(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid(); mid uuid := (p->>'messageId')::uuid; ms public.messages; lastm public.messages;
begin
  select * into ms from public.messages where id = mid;
  if not found or not exists (select 1 from coffre.record_owners where target_type = 'message' and target_id = mid and user_id = u) then
    perform coffre.fail('Tu ne peux supprimer que tes propres messages.', 'FORBIDDEN');
  end if;
  update public.messages set deleted = true, body = '', mentions = '{}' where id = mid;
  select * into lastm from public.messages where conversation_id = ms.conversation_id and not deleted and kind <> 'system'
   order by created_date desc, id desc limit 1;
  update public.conversations set last_preview = left(coalesce(lastm.body, ''), 90) where id = ms.conversation_id;
  return jsonb_build_object('ok', true);
end $$;

-- ───────────── Envoi (coin) : citation, tags @pseudo, lecture, notifications ─────────────

create or replace function public.bois_send_group_message(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.uid(); pr public.profiles; who jsonb; g public.groups; ms public.messages;
  v_body text := coffre.cap(p->>'body', 1000); v_reply uuid := nullif(p->>'replyTo', '')::uuid;
  ments text[]; mm record; label text;
begin
  pr := coffre.writable(u);
  select * into g from public.groups where id = (p->>'groupId')::uuid and status = 'active';
  if not found or not exists (select 1 from coffre.group_members where group_id = g.id and user_id = u and status = 'active') then
    perform coffre.fail('Tu n’es pas membre de ce coin.', 'NOT_MEMBER');
  end if;
  if v_body = '' then perform coffre.fail('Écris un message.', 'EMPTY'); end if;
  if v_reply is not null and not exists (select 1 from public.messages where id = v_reply and conversation_id = g.conversation_id) then
    perform coffre.fail('Le message cité est introuvable.', 'NOT_FOUND');
  end if;
  perform coffre.assert_clean(v_body);
  perform coffre.hit(u, 'msg', 40, interval '1 minute', 'Tu écris très vite. Respire un instant.');
  who := coffre.persona(pr, coalesce(p->>'identity', pr.identity_mode));
  -- tags : uniquement des membres actifs du coin (3 à 20 caractères), 5 au maximum, jamais soi-même
  select coalesce(array_agg(gm.handle), '{}') into ments
    from (select distinct lower(x[1]) h from regexp_matches(v_body, '@([A-Za-z0-9_]{3,20})', 'g') x) t
    join coffre.group_members gm on gm.group_id = g.id and gm.status = 'active' and lower(gm.handle) = t.h and gm.user_id <> u;
  ments := ments[1:5];
  insert into public.messages (conversation_id, body, author_kind, author_handle, author_avatar, reply_to, mentions)
  values (g.conversation_id, v_body, who->>'kind', who->>'handle', who->>'avatar', v_reply, ments) returning * into ms;
  insert into coffre.record_owners (user_id, target_type, target_id) values (u, 'message', ms.id);
  update public.conversations set last_preview = left(v_body, 90), last_at = now() where id = g.conversation_id;
  insert into coffre.conv_reads (conversation_id, user_id, last_read_at) values (g.conversation_id, u, ms.created_date)
  on conflict (conversation_id, user_id) do update set last_read_at = greatest(coffre.conv_reads.last_read_at, excluded.last_read_at);
  label := case when who->>'kind' = 'mesquin' then who->>'handle' else '@' || (who->>'handle') end;
  for mm in select user_id, persona_kind from coffre.group_members
             where group_id = g.id and status = 'active' and handle = any(ments) loop
    perform coffre.notify(mm.user_id, mm.persona_kind, 'mention_msg', label || ' t’a tagué dans « ' || g.name || ' ».', '/coins/' || g.id);
  end loop;
  perform coffre.push_message(ms.id, u);
  return coffre.msg_json(ms, u);
end $$;

-- ───────────── Envoi (direct) : citation ; une notification seulement pour la DEMANDE, ensuite pastille + push ─────────────

create or replace function public.bois_send_direct(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.uid(); pr public.profiles; cid uuid := (p->>'conversationId')::uuid;
  me coffre.conversation_members; o coffre.conversation_members; ms public.messages; mine_count int;
  v_body text := coffre.cap(p->>'body', 1000); v_reply uuid := nullif(p->>'replyTo', '')::uuid;
begin
  pr := coffre.writable(u);
  select * into me from coffre.conversation_members where conversation_id = cid and user_id = u;
  if not found then perform coffre.fail('Conversation introuvable.', 'FORBIDDEN'); end if;
  select * into o from coffre.conversation_members where conversation_id = cid and user_id <> u limit 1;
  if me.status = 'blocked' then perform coffre.fail('Tu as bloqué cette personne. Débloque-la pour écrire.', 'BLOCKED'); end if;
  if me.status = 'pending' then perform coffre.fail('Accepte d’abord la demande pour répondre.', 'PENDING'); end if;
  if o.status in ('blocked','declined') then perform coffre.fail('Impossible d’écrire à cette personne.', 'FORBIDDEN'); end if;
  if v_body = '' then perform coffre.fail('Écris un message.', 'EMPTY'); end if;
  if v_reply is not null and not exists (select 1 from public.messages where id = v_reply and conversation_id = cid) then
    perform coffre.fail('Le message cité est introuvable.', 'NOT_FOUND');
  end if;
  perform coffre.assert_clean(v_body);
  if o.status = 'pending' then
    select count(*) into mine_count from public.messages mm
      join coffre.record_owners ow on ow.target_type = 'message' and ow.target_id = mm.id and ow.user_id = u
     where mm.conversation_id = cid;
    if mine_count >= 1 then
      perform coffre.fail('Ton message attend que @' || o.handle || ' accepte la conversation.', 'PENDING');
    end if;
  end if;
  perform coffre.hit(u, 'msg', 40, interval '1 minute', 'Tu écris très vite. Respire un instant.');
  insert into public.messages (conversation_id, body, author_kind, author_handle, author_avatar, reply_to)
  values (cid, v_body, 'chill', pr.chill_handle, pr.avatar_url, v_reply) returning * into ms;
  insert into coffre.record_owners (user_id, target_type, target_id) values (u, 'message', ms.id);
  update public.conversations set last_preview = left(v_body, 90), last_at = now() where id = cid;
  insert into coffre.conv_reads (conversation_id, user_id, last_read_at) values (cid, u, ms.created_date)
  on conflict (conversation_id, user_id) do update set last_read_at = greatest(coffre.conv_reads.last_read_at, excluded.last_read_at);
  if o.status = 'pending' then
    perform coffre.notify(o.user_id, 'chill', 'dm', '@' || pr.chill_handle || ' veut t’écrire.', '/coins/messages/' || cid);
  else
    perform coffre.push_message(ms.id, u);
  end if;
  return coffre.msg_json(ms, u);
end $$;

-- ───────────── Liste des coins / conversations : aperçu, heure, non lus, sourdine ─────────────

create or replace function public.bois_list_coins()
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid(); mine jsonb; disc jsonb; dms jsonb;
begin
  select coalesce(jsonb_agg(to_jsonb(g) || jsonb_build_object('membership', m.status, 'role', m.role,
            'last_preview', coalesce(c.last_preview, ''), 'last_at', c.last_at,
            'unread', case when m.status = 'active' and g.conversation_id is not null then coffre.conv_unread(g.conversation_id, u) else 0 end,
            'muted', coalesce(cr.muted, false))
          order by (case when m.status = 'active' then c.last_at end) desc nulls last, g.created_date desc), '[]')
    into mine
    from public.groups g
    join coffre.group_members m on m.group_id = g.id and m.user_id = u
    left join public.conversations c on c.id = g.conversation_id
    left join coffre.conv_reads cr on cr.conversation_id = g.conversation_id and cr.user_id = u
   where m.status in ('active','pending') and g.status = 'active';
  select coalesce(jsonb_agg(to_jsonb(g) order by g.member_count desc), '[]') into disc from (
    select * from public.groups g where g.status = 'active' and g.access in ('public','restricted')
       and not exists (select 1 from coffre.group_members m where m.group_id = g.id and m.user_id = u
                          and m.status in ('active','pending','banned'))
     order by member_count desc limit 40) g;
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'kind', 'direct', 'title', o.handle, 'last_preview', c.last_preview, 'last_at', c.last_at,
      'status', me.status, 'incoming', (me.status = 'pending'),
      'unread', coffre.conv_unread(c.id, u), 'muted', coalesce(cr.muted, false)) order by c.last_at desc), '[]')
    into dms
    from coffre.conversation_members me
    join public.conversations c on c.id = me.conversation_id and c.kind = 'direct'
    join coffre.conversation_members o on o.conversation_id = c.id and o.user_id <> me.user_id
    left join coffre.conv_reads cr on cr.conversation_id = c.id and cr.user_id = u
   where me.user_id = u and me.status in ('active','pending');
  return jsonb_build_object('myGroups', mine, 'discover', disc, 'conversations', dms);
end $$;

-- ───────────── Anciennes lectures : on peut désormais ne pas charger les messages (l'écran de discussion les gère) ─────────────

create or replace function public.bois_group_room(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.uid(); g public.groups; m coffre.group_members; adm boolean := coffre.is_admin(u);
  members jsonb; msgs jsonb; pend jsonb := '[]'; code text; mod boolean; is_m boolean;
  skip boolean := coalesce((p->>'noMessages')::boolean, false);
begin
  select * into g from public.groups where id = (p->>'groupId')::uuid;
  if not found or (g.status <> 'active' and not adm) then
    perform coffre.fail('Ce coin n’existe pas.', 'NOT_FOUND');
  end if;
  select * into m from coffre.group_members where group_id = g.id and user_id = u;
  is_m := found;
  if g.access = 'private' and (not is_m or m.status <> 'active') and not adm then
    return jsonb_build_object('group', jsonb_build_object('id', g.id, 'name', g.name, 'access', g.access,
              'category', g.category, 'member_count', g.member_count, 'description', '', 'rules', ''),
            'membership', case when is_m then m.status end, 'role', null, 'locked', true,
            'members', '[]'::jsonb, 'messages', '[]'::jsonb);
  end if;
  mod := is_m and m.status = 'active' and m.role in ('admin','moderator');
  select coalesce(jsonb_agg(jsonb_build_object('handle', handle, 'avatar', avatar, 'persona_kind', persona_kind,
                                               'role', role) order by joined_at), '[]')
    into members from (select * from coffre.group_members where group_id = g.id and status = 'active'
                        order by joined_at limit 200) x;
  if is_m and m.status = 'active' and not skip then
    select coalesce(jsonb_agg(to_jsonb(y) order by y.created_date), '[]') into msgs from (
      select ms.id, ms.conversation_id, ms.body, ms.kind, ms.author_kind, ms.author_handle, ms.author_avatar,
             ms.created_date, (o.user_id is not null) as mine
        from public.messages ms
        left join coffre.record_owners o on o.target_type = 'message' and o.target_id = ms.id and o.user_id = u
       where ms.conversation_id = g.conversation_id and not ms.deleted
         and (g.archive_policy = 'full' or ms.created_date >= m.joined_at)
       order by ms.created_date desc limit 80) y;
  else msgs := '[]'; end if;
  if mod then
    select coalesce(jsonb_agg(jsonb_build_object('handle', handle, 'avatar', avatar, 'persona_kind', persona_kind)
                              order by joined_at), '[]')
      into pend from coffre.group_members where group_id = g.id and status = 'pending';
    select invite_code into code from coffre.group_secrets where group_id = g.id;
  end if;
  return jsonb_build_object('group', to_jsonb(g), 'membership', case when is_m then m.status end,
    'role', case when is_m then m.role end, 'members', members,
    'conversationId', g.conversation_id, 'messages', msgs, 'pending', pend,
    'inviteCode', case when g.access <> 'public' then code end, 'canModerate', coalesce(mod, false));
end $$;

create or replace function public.bois_get_conversation(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.uid(); cid uuid := (p->>'conversationId')::uuid;
  me coffre.conversation_members; o coffre.conversation_members; msgs jsonb := '[]';
  skip boolean := coalesce((p->>'noMessages')::boolean, false);
begin
  select * into me from coffre.conversation_members where conversation_id = cid and user_id = u;
  if not found then perform coffre.fail('Cette conversation ne t’appartient pas.', 'FORBIDDEN'); end if;
  select * into o from coffre.conversation_members where conversation_id = cid and user_id <> u limit 1;
  if not skip then
    select coalesce(jsonb_agg(to_jsonb(y) order by y.created_date), '[]') into msgs from (
      select ms.id, ms.body, ms.kind, ms.author_kind, ms.author_handle, ms.author_avatar, ms.created_date,
             (ow.user_id is not null) as mine
        from public.messages ms
        left join coffre.record_owners ow on ow.target_type = 'message' and ow.target_id = ms.id and ow.user_id = u
       where ms.conversation_id = cid and not ms.deleted
       order by ms.created_date desc limit 100) y;
  end if;
  return jsonb_build_object('conversation', jsonb_build_object('id', cid, 'title', o.handle),
    'myStatus', me.status,
    'otherStatus', case when o.status = 'blocked' then 'active' else o.status end,
    'messages', msgs);
end $$;

-- ───────────── Réactions : UNE SEULE par compte et par publication, quel que soit le masque ─────────────
-- La clé (compte, cible) de coffre.reactions l'impose déjà ; ici on supprime en plus l'erreur « doublon » en cas de
-- double-clic simultané (le deuxième appel est simplement ignoré) et on recompte toujours depuis la table.

create or replace function public.bois_react(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.uid(); tt text := p->>'targetType'; tid uuid := (p->>'targetId')::uuid; ty text := p->>'type';
  ex coffre.reactions; mine text := null; total int; owner uuid; akind text; added int;
begin
  perform coffre.writable(u);
  if tt not in ('post','comment') then perform coffre.fail('Cible inconnue.'); end if;
  if ty is not null and ty not in ('like','approve','laugh','hot','surprised','think') then
    perform coffre.fail('Réaction inconnue.');
  end if;
  if tt = 'post' then
    select author_kind into akind from public.posts where id = tid and status = 'visible';
  else
    select author_kind into akind from public.comments where id = tid and status = 'visible';
  end if;
  if akind is null then perform coffre.fail('Contenu introuvable.', 'NOT_FOUND'); end if;
  select * into ex from coffre.reactions where user_id = u and target_type = tt and target_id = tid;
  if found and (ty is null or ex.type = ty) then
    delete from coffre.reactions where user_id = u and target_type = tt and target_id = tid;
  elsif found then
    update coffre.reactions set type = ty where user_id = u and target_type = tt and target_id = tid;
    mine := ty;
  elsif ty is not null then
    perform coffre.hit(u, 'react', 120, interval '1 hour', 'Trop de réactions d’affilée.');
    insert into coffre.reactions (user_id, target_type, target_id, type) values (u, tt, tid, ty)
    on conflict (user_id, target_type, target_id) do nothing;
    get diagnostics added = row_count;
    select type into mine from coffre.reactions where user_id = u and target_type = tt and target_id = tid;
    if added > 0 and tt = 'post' then
      select user_id into owner from coffre.record_owners where target_type = 'post' and target_id = tid;
      if owner is not null and owner <> u then
        perform coffre.notify(owner, akind, 'reaction', 'Quelqu’un a réagi à ta publication.', '/p/' || tid);
      end if;
    end if;
  end if;
  select count(*) into total from coffre.reactions where target_type = tt and target_id = tid;
  if tt = 'post' then update public.posts set reaction_total = total where id = tid;
  else update public.comments set reaction_total = total where id = tid; end if;
  return jsonb_build_object('total', total, 'mine', mine);
end $$;

-- ───────────── Droits d'exécution ─────────────
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and (p.proname like 'bois\_%' or p.proname = 'push_prune_service')
  loop
    execute format('revoke all on function %s from public', f.sig);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on function %s from anon', f.sig);
      execute format('revoke all on function %s from authenticated', f.sig);
    end if;
  end loop;
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname like 'bois\_%'
  loop
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('grant execute on function %s to authenticated', f.sig);
      if f.proname = 'bois_share_preview' then execute format('grant execute on function %s to anon', f.sig); end if;
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.push_prune_service(jsonb) to service_role;
  end if;
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'coffre'
  loop
    execute format('revoke all on function %s from public', f.sig);
  end loop;
end $$;
