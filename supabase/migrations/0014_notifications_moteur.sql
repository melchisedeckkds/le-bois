-- ============================================================================
-- LE BOIS — 0014 : moteur de notifications « Ça chauffe ! »
--
--   * toutes les notifications passent par un seul moteur : coffre.notify (centre) puis coffre.enqueue (push) ;
--   * préférences par catégorie, heures silencieuses, aperçu verrouillé, plafonds : appliqués CÔTÉ SERVEUR ;
--   * file d'attente avec regroupement, déduplication, reprise sur échec et expiration ;
--   * arrêt d'urgence des notifications non essentielles.
--
-- Migration additive et rejouable : aucune donnée n'est supprimée.
-- ============================================================================

-- ───────────── Tables ─────────────

create table if not exists coffre.notif_prefs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  push_dm boolean not null default true,
  push_replies boolean not null default true,
  push_reactions boolean not null default true,
  push_boxes boolean not null default true,
  push_groups boolean not null default true,
  push_discover boolean not null default true,
  push_return boolean not null default true,
  push_news boolean not null default true,
  push_digest boolean not null default false,
  delivery text not null default 'immediate' check (delivery in ('immediate','digest')),
  quiet_on boolean not null default true,
  quiet_start int not null default 22 check (quiet_start between 0 and 23),
  quiet_end int not null default 8 check (quiet_end between 0 and 23),
  tz text not null default 'Africa/Douala',
  preview text not null default 'masked' check (preview in ('full','masked','generic')),
  updated_date timestamptz not null default now()
);

-- traçabilité des consentements et des changements de préférences
create table if not exists coffre.notif_consent_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  at timestamptz not null default now(),
  action text not null,
  detail jsonb not null default '{}'
);
create index if not exists notif_consent_log_idx on coffre.notif_consent_log (at desc, action);

-- présence (pour ne pas faire sonner quelqu'un qui est déjà là) et proposition d'activation
create table if not exists coffre.presence (
  user_id uuid primary key references auth.users(id) on delete cascade,
  last_seen timestamptz not null default now(),
  first_seen timestamptz not null default now(),
  opens int not null default 1,
  prompt_after timestamptz,
  prompt_refusals int not null default 0
);
create table if not exists coffre.activity_days (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  primary key (user_id, day)
);

alter table coffre.notifications add column if not exists category text not null default 'system';
alter table coffre.notifications add column if not exists count int not null default 1;

create table if not exists coffre.push_outbox (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null,
  urgent boolean not null default false,
  essential boolean not null default false,
  sensitive boolean not null default false,
  collapse_key text not null,
  dedupe_key text,
  title_full text not null, body_full text not null,
  title_masked text not null, body_masked text not null,
  url text not null default '/notifications',
  target_type text, target_id uuid,
  notification_id uuid,
  campaign_id uuid,
  variant text not null default 'a',
  events int not null default 1,
  send_after timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours',
  status text not null default 'pending' check (status in ('pending','sent','skipped','failed')),
  reason text not null default '',
  attempts int not null default 0,
  click_token uuid not null default gen_random_uuid(),
  created_date timestamptz not null default now(),
  sent_at timestamptz,
  clicked_at timestamptz,
  returned_at timestamptz
);
create unique index if not exists push_outbox_pending_idx on coffre.push_outbox (user_id, collapse_key) where status = 'pending';
create unique index if not exists push_outbox_dedupe_idx on coffre.push_outbox (user_id, dedupe_key) where dedupe_key is not null;
create index if not exists push_outbox_due_idx on coffre.push_outbox (send_after) where status = 'pending';
create index if not exists push_outbox_user_idx on coffre.push_outbox (user_id, sent_at desc);
create unique index if not exists push_outbox_token_idx on coffre.push_outbox (click_token);

create table if not exists coffre.notif_control (key text primary key, value text not null);

alter table coffre.notif_prefs enable row level security;
alter table coffre.notif_consent_log enable row level security;
alter table coffre.presence enable row level security;
alter table coffre.activity_days enable row level security;
alter table coffre.push_outbox enable row level security;
alter table coffre.notif_control enable row level security;

-- ───────────── Réglages ─────────────

create or replace function coffre.control(k text, fallback text) returns text language sql stable as $$
  select coalesce((select value from coffre.notif_control where key = k), fallback) $$;

-- Plafond quotidien des push non urgents : réglable, mais toujours borné entre 0 et 5.
create or replace function coffre.daily_cap() returns int language sql stable as $$
  select least(greatest(coffre.control('daily_cap', '3')::int, 0), 5) $$;

create or replace function coffre.prefs_of(u uuid) returns coffre.notif_prefs language plpgsql stable as $$
declare p coffre.notif_prefs;
begin
  select * into p from coffre.notif_prefs where user_id = u;
  if not found then
    p.user_id := u; p.push_dm := true; p.push_replies := true; p.push_reactions := true; p.push_boxes := true;
    p.push_groups := true; p.push_discover := true; p.push_return := true; p.push_news := true; p.push_digest := false;
    p.delivery := 'immediate'; p.quiet_on := true; p.quiet_start := 22; p.quiet_end := 8;
    p.tz := 'Africa/Douala'; p.preview := 'masked';
  end if;
  return p;
end $$;

create or replace function coffre.category_on(p coffre.notif_prefs, cat text) returns boolean language sql immutable as $$
  select case cat
    when 'dm' then p.push_dm when 'replies' then p.push_replies when 'reactions' then p.push_reactions
    when 'boxes' then p.push_boxes when 'groups' then p.push_groups when 'discover' then p.push_discover
    when 'return' then p.push_return when 'news' then p.push_news when 'digest' then p.push_digest or p.delivery = 'digest'
    else true end $$;

-- Fin de la plage silencieuse (ou maintenant si on n'y est pas), dans le fuseau de la personne.
create or replace function coffre.quiet_until(p coffre.notif_prefs, at timestamptz) returns timestamptz
language plpgsql stable as $$
declare local timestamp := at at time zone p.tz; h int := extract(hour from local); quiet boolean; d date := local::date;
begin
  if not p.quiet_on or p.quiet_start = p.quiet_end then return at; end if;
  if p.quiet_start < p.quiet_end then quiet := h >= p.quiet_start and h < p.quiet_end;
  else quiet := h >= p.quiet_start or h < p.quiet_end; end if;
  if not quiet then return at; end if;
  if h >= p.quiet_end then d := d + 1; end if;
  return (d + make_time(p.quiet_end, 0, 0)) at time zone p.tz;
end $$;

-- ───────────── Entrée du moteur : mise en file ─────────────

-- p : {category, collapse, dedupe?, title, body, maskedTitle?, maskedBody?, url, urgent?, essential?, sensitive?,
--      targetType?, targetId?, notificationId?, campaignId?, variant?, delaySeconds?, minGapSeconds?, ttlSeconds?, grouped?}
create or replace function coffre.enqueue(u uuid, p jsonb) returns uuid
language plpgsql as $$
declare
  v_id uuid; v_cat text := p->>'category'; v_key text := p->>'collapse';
  v_after timestamptz := now() + make_interval(secs => coalesce((p->>'delaySeconds')::int, 0));
  v_gap int := coalesce((p->>'minGapSeconds')::int, 0); v_last timestamptz;
begin
  if u is null or not exists (select 1 from coffre.push_subscriptions where user_id = u) then return null; end if;
  -- événement déjà traité : rien
  if p->>'dedupe' is not null and exists (select 1 from coffre.push_outbox where user_id = u and dedupe_key = p->>'dedupe') then
    return null;
  end if;
  if v_gap > 0 then
    select max(sent_at) into v_last from coffre.push_outbox where user_id = u and collapse_key = v_key and status = 'sent';
    if v_last is not null then v_after := greatest(v_after, v_last + make_interval(secs => v_gap)); end if;
  end if;
  insert into coffre.push_outbox (user_id, category, urgent, essential, sensitive, collapse_key, dedupe_key,
      title_full, body_full, title_masked, body_masked, url, target_type, target_id, notification_id, campaign_id,
      variant, send_after, expires_at)
  values (u, v_cat, coalesce((p->>'urgent')::boolean, false), coalesce((p->>'essential')::boolean, false),
      coalesce((p->>'sensitive')::boolean, false), v_key, p->>'dedupe',
      left(p->>'title', 80), left(p->>'body', 160),
      left(coalesce(p->>'maskedTitle', p->>'title'), 80), left(coalesce(p->>'maskedBody', p->>'body'), 160),
      coalesce(p->>'url', '/notifications'), p->>'targetType', (p->>'targetId')::uuid, (p->>'notificationId')::uuid,
      (p->>'campaignId')::uuid, coalesce(p->>'variant', 'a'), v_after,
      v_after + make_interval(secs => coalesce((p->>'ttlSeconds')::int, 86400)))
  -- un push est déjà en attente pour le même sujet : on le met à jour au lieu d'en ajouter un
  on conflict (user_id, collapse_key) where status = 'pending' do update set
      events = coffre.push_outbox.events + 1,
      title_full = excluded.title_full,
      body_full = coalesce(p->>'grouped', excluded.body_full),
      title_masked = excluded.title_masked,
      body_masked = coalesce(p->>'grouped', excluded.body_masked),
      target_type = excluded.target_type, target_id = excluded.target_id,
      notification_id = excluded.notification_id, url = excluded.url,
      sensitive = coffre.push_outbox.sensitive or excluded.sensitive,
      expires_at = excluded.expires_at
  returning id into v_id;
  -- dû tout de suite : on n'attend pas la tâche planifiée
  if exists (select 1 from coffre.push_outbox where id = v_id and send_after <= now()) then
    perform coffre.dispatch_one(v_id);
  end if;
  return v_id;
exception when others then
  raise warning 'notification non mise en file : %', sqlerrm;
  return null;
end $$;

-- ───────────── Envoi : toutes les règles sont revérifiées au moment de partir ─────────────

create or replace function coffre.push_ready() returns boolean language plpgsql stable as $$
begin
  return to_regnamespace('net') is not null
    and coalesce((select value from coffre.push_settings where key = 'url'), '') <> ''
    and coalesce((select value from coffre.push_settings where key = 'secret'), '') <> '';
end $$;

-- Le contenu existe-t-il encore, et a-t-il encore besoin d'être signalé ? Renvoie '' si oui, sinon la raison.
create or replace function coffre.stale_reason(o coffre.push_outbox) returns text
language plpgsql as $$
begin
  if o.expires_at < now() then return 'expired'; end if;
  if o.notification_id is not null and not exists
       (select 1 from coffre.notifications where id = o.notification_id and not read) then return 'already_read'; end if;
  if o.target_type = 'post' and not exists (select 1 from public.posts where id = o.target_id and status = 'visible') then
    return 'content_removed';
  end if;
  if o.target_type = 'tribunal' and not exists (select 1 from public.tribunals where id = o.target_id and status <> 'removed') then
    return 'content_removed';
  end if;
  if o.target_type = 'box_message' and not exists
       (select 1 from coffre.box_messages where id = o.target_id and state <> 'deleted' and moderation <> 'removed') then
    return 'content_removed';
  end if;
  if o.target_type = 'message' then
    if not exists (select 1 from public.messages m where m.id = o.target_id and not m.deleted) then return 'content_removed'; end if;
    if exists (select 1 from public.messages m where m.id = o.target_id
                 and m.created_date <= coffre.read_mark(m.conversation_id, o.user_id)) then return 'already_read'; end if;
    if exists (select 1 from public.messages m
                 join coffre.conversation_members cm on cm.conversation_id = m.conversation_id
                 join public.conversations c on c.id = m.conversation_id
                where m.id = o.target_id and c.kind = 'direct' and cm.status = 'blocked') then return 'blocked'; end if;
    if exists (select 1 from public.messages m join coffre.conv_reads r on r.conversation_id = m.conversation_id
                where m.id = o.target_id and r.user_id = o.user_id and r.muted) then return 'muted'; end if;
    if exists (select 1 from public.messages m join public.groups g on g.conversation_id = m.conversation_id
                where m.id = o.target_id and not exists (select 1 from coffre.group_members gm
                  where gm.group_id = g.id and gm.user_id = o.user_id and gm.status = 'active')) then return 'not_member'; end if;
  end if;
  return '';
end $$;

create or replace function coffre.dispatch_one(oid_ uuid) returns text
language plpgsql as $$
declare
  o coffre.push_outbox; p coffre.notif_prefs; why text := ''; v_quiet timestamptz; sent_today int;
  v_title text; v_body text; v_url text; items jsonb; day_start timestamptz;
begin
  select * into o from coffre.push_outbox where id = oid_ and status = 'pending' for update skip locked;
  if not found then return 'none'; end if;
  p := coffre.prefs_of(o.user_id);

  why := coffre.stale_reason(o);
  if why = '' and not o.essential then
    if coffre.control('paused', 'false') = 'true' then why := 'emergency_stop';
    elsif not coffre.category_on(p, o.category) then why := 'category_off';
    elsif p.delivery = 'digest' and not o.urgent and o.category <> 'digest' then why := 'digest_mode';
    elsif exists (select 1 from coffre.presence where user_id = o.user_id and last_seen > now() - interval '90 seconds') then
      why := 'active_in_app';
    -- catégorie que la personne n'ouvre jamais : on arrête d'insister
    elsif not o.urgent and o.category in ('reactions','groups','discover','news') and (
        select count(*) >= 8 and count(clicked_at) = 0 from coffre.push_outbox
         where user_id = o.user_id and category = o.category and status = 'sent' and sent_at > now() - interval '30 days') then
      why := 'low_interest';
    end if;
  end if;
  if why <> '' then
    update coffre.push_outbox set status = 'skipped', reason = why where id = o.id;
    return why;
  end if;

  if not o.essential then
    v_quiet := coffre.quiet_until(p, now());
    if v_quiet > now() then
      update coffre.push_outbox set send_after = v_quiet, expires_at = greatest(expires_at, v_quiet + interval '6 hours')
       where id = o.id;
      return 'deferred';
    end if;
  end if;

  if not o.urgent and not o.essential then
    day_start := date_trunc('day', now() at time zone p.tz) at time zone p.tz;
    select count(*) into sent_today from coffre.push_outbox
     where user_id = o.user_id and status = 'sent' and not urgent and not essential and sent_at >= day_start;
    if sent_today >= coffre.daily_cap() then
      update coffre.push_outbox set status = 'skipped', reason = 'daily_cap' where id = o.id;
      return 'daily_cap';
    end if;
  end if;

  if not coffre.push_ready() then
    update coffre.push_outbox set status = 'failed', reason = 'not_configured' where id = o.id;
    return 'not_configured';
  end if;

  -- aperçu sur l'écran verrouillé
  if o.sensitive and p.preview <> 'full' then v_title := 'LE BOIS'; v_body := o.body_masked; v_url := o.url;
  else v_title := o.title_masked; v_body := o.body_masked; v_url := o.url; end if;
  if p.preview = 'full' then v_title := o.title_full; v_body := o.body_full; end if;
  if p.preview = 'generic' then v_title := 'LE BOIS'; v_body := 'Nouvelle notification'; v_url := '/notifications'; end if;
  v_url := v_url || case when position('?' in v_url) > 0 then '&' else '?' end || 'nt=' || o.click_token;

  select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth,
           'payload', jsonb_build_object('title', v_title, 'body', v_body, 'url', v_url, 'tag', o.collapse_key))), '[]')
    into items from coffre.push_subscriptions s where s.user_id = o.user_id;
  if jsonb_array_length(items) = 0 then
    update coffre.push_outbox set status = 'skipped', reason = 'no_device' where id = o.id;
    return 'no_device';
  end if;
  update coffre.push_outbox set status = 'sent', sent_at = now(), attempts = attempts + 1, reason = '' where id = o.id;
  perform coffre.push_send(items);
  return 'sent';
end $$;

-- Tâche planifiée (chaque minute).
create or replace function coffre.dispatch_push(lim int default 200) returns int
language plpgsql as $$
declare r record; n int := 0;
begin
  for r in select id from coffre.push_outbox where status = 'pending' and send_after <= now()
            order by urgent desc, send_after limit lim loop
    if coffre.dispatch_one(r.id) = 'sent' then n := n + 1; end if;
  end loop;
  return n;
end $$;

-- Retour de la fonction d'envoi (clé de service uniquement) : {delivered:[id], retry:[id], dead:[endpoint]}
create or replace function public.push_result_service(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
begin
  delete from coffre.push_subscriptions
   where endpoint = any (array(select jsonb_array_elements_text(coalesce(p->'dead', '[]'::jsonb))));
  -- échec temporaire de TOUS les appareils : nouvel essai, trois au maximum
  update coffre.push_outbox o set
      status = case when o.attempts >= 3 or exists (select 1 from coffre.push_outbox x
                 where x.user_id = o.user_id and x.collapse_key = o.collapse_key and x.status = 'pending')
               then 'failed' else 'pending' end,
      reason = 'push_service_error', sent_at = null,
      send_after = now() + make_interval(mins => o.attempts * 2)
   where o.status = 'sent'
     and o.id in (select x::uuid from jsonb_array_elements_text(coalesce(p->'retry', '[]'::jsonb)) x);
  return jsonb_build_object('ok', true);
end $$;

-- ───────────── Centre de notifications : un seul point d'entrée ─────────────

create or replace function coffre.notif_category(ntype text) returns text language sql immutable as $$
  select case
    when ntype in ('dm','dm_accepted') then 'dm'
    when ntype in ('comment','reply','mention','mention_msg','box_reply','box_comment','box_owner_reply') then 'replies'
    when ntype in ('reaction','box_reaction') then 'reactions'
    when ntype in ('box_message','box_invite') then 'boxes'
    when ntype in ('join_request','join_accepted','join_rejected','group_removed','tribunal') then 'groups'
    when ntype in ('discover') then 'discover'
    when ntype in ('return') then 'return'
    when ntype in ('news') then 'news'
    else 'system' end $$;

-- Remplace l'ancienne fonction : mêmes paramètres, donc aucune fonctionnalité à réécrire.
create or replace function coffre.notify(u uuid, persona text, ntype text, ntext text, nlink text)
returns void language plpgsql as $$
declare
  v_persona text := coalesce(persona, 'system'); v_cat text := coffre.notif_category(ntype);
  v_link text := coalesce(nlink, ''); prev coffre.notifications; v_text text := ntext; v_count int := 1;
  v_id uuid; v_post uuid; v_real int; v_milestone boolean := false; v_push boolean := true; pl jsonb; v_key text;
begin
  if u is null then return; end if;
  if v_link ~ '^/p/[0-9a-f-]{36}$' then v_post := substr(v_link, 4)::uuid; end if;

  -- réactions : on compte les réactions réelles (retirer puis remettre la sienne ne crée rien de nouveau)
  if ntype = 'reaction' and v_post is not null then
    select count(*) into v_real from coffre.reactions r where r.target_type = 'post' and r.target_id = v_post
       and r.user_id <> u;
    v_count := greatest(v_real, 1);
  end if;

  -- regroupement des événements répétitifs sur le même sujet
  if ntype in ('reaction','comment','box_message','box_comment','box_reaction','tribunal') then
    select * into prev from coffre.notifications
     where user_id = u and type = ntype and link = v_link and persona_kind = v_persona
       and created_date > now() - interval '24 hours'
       and (not read or (ntype = 'reaction' and created_date > now() - interval '6 hours'))
     order by created_date desc limit 1;
  end if;
  if prev.id is not null then
    if ntype <> 'reaction' then v_count := prev.count + 1; end if;
    if ntype = 'reaction' and v_count <= prev.count then return; end if;
  end if;
  if v_count > 1 then
    v_text := case ntype
      when 'reaction' then v_count || ' réactions sur ta publication. Ça prend !'
      when 'comment' then v_count || ' nouveaux commentaires sur ta publication.'
      when 'box_message' then v_count || ' nouveaux messages dans ta Boîte à Bois.'
      when 'box_comment' then v_count || ' nouveaux commentaires dans ta Boîte à Bois.'
      else ntext end;
  end if;
  -- étapes de progression : 10, 25, 50, 100 réactions réelles
  if ntype = 'reaction' then
    v_milestone := exists (select 1 from unnest(array[10,25,50,100]) m where v_count >= m and coalesce(prev.count, 0) < m);
    if v_milestone then v_text := 'Cap franchi : ' || v_count || ' réactions sur ta publication 🔥'; end if;
  end if;

  if prev.id is not null then
    v_push := not prev.read;
    update coffre.notifications set text = v_text, count = v_count, created_date = now(), read = false
     where id = prev.id;
    v_id := prev.id;
  else
    insert into coffre.notifications (user_id, persona_kind, type, text, link, category, count)
    values (u, v_persona, ntype, v_text, v_link, v_cat, v_count) returning id into v_id;
  end if;
  if not v_push then return; end if;

  v_key := case when ntype in ('reaction','box_reaction') then 'react:' || v_link
                when ntype in ('comment','box_message','box_comment','tribunal') then ntype || ':' || v_link
                else ntype || ':' || v_id end;
  pl := jsonb_build_object(
    'category', v_cat, 'collapse', v_key, 'notificationId', v_id,
    'title', case ntype
       when 'reply' then 'On t’a répondu 👀' when 'comment' then 'Ta publication fait réagir !'
       when 'reaction' then 'Ta publication fait réagir !' when 'mention' then 'On parle de toi'
       when 'tribunal' then 'Le débat continue au Tribunal' else 'LE BOIS' end,
    'body', v_text,
    'url', case when v_link like '/%' then v_link else '/notifications' end,
    'urgent', v_cat = 'dm' or ntype in ('reply','mention','mention_msg','box_owner_reply'),
    'essential', ntype in ('sanction','box_moderation'),
    'sensitive', v_cat in ('boxes') or ntype like 'box\_%' or v_persona = 'mesquin' or ntype = 'sanction',
    'delaySeconds', case when v_cat = 'reactions' then 900 else 0 end,
    'minGapSeconds', case when v_cat = 'reactions' then 7200 when ntype in ('comment','box_message','box_comment') then 900
                          when ntype = 'tribunal' then 21600 else 0 end);
  if v_post is not null then pl := pl || jsonb_build_object('targetType', 'post', 'targetId', v_post); end if;
  if ntype = 'tribunal' then
    pl := pl || jsonb_build_object('targetType', 'tribunal', 'targetId', split_part(v_link, '/', 3));
  end if;

  if v_cat = 'boxes' or ntype like 'box\_%' then
    pl := pl || jsonb_build_object('maskedTitle', 'LE BOIS', 'maskedBody', case ntype
      when 'box_message' then '👀 Une nouvelle chose vient d’arriver dans ta Boîte à Bois.'
      else 'Il se passe quelque chose dans une Boîte à Bois.' end);
  end if;
  -- Mesquin et sanctions : l'écran verrouillé n'affiche jamais le détail, quel que soit le réglage.
  if v_persona = 'mesquin' or ntype = 'sanction' then
    pl := pl || jsonb_build_object('title', 'LE BOIS', 'body', 'Nouvelle notification',
      'maskedTitle', 'LE BOIS', 'maskedBody', 'Nouvelle notification', 'url', '/notifications');
  end if;
  perform coffre.enqueue(u, pl);
exception when others then
  raise warning 'notification ignorée : %', sqlerrm; -- une notification manquée ne bloque jamais l'action
end $$;

-- L'ancien envoi automatique à chaque ligne insérée est remplacé par la file d'attente.
drop trigger if exists push_notification on coffre.notifications;

-- Les demandes d'accès à un coin sont insérées directement (0005) : on les envoie aussi en file.
create or replace function coffre.trg_push_direct_insert() returns trigger language plpgsql as $$
begin
  if new.type = 'join_request' then
    perform coffre.enqueue(new.user_id, jsonb_build_object('category', 'groups', 'collapse', 'join:' || new.link,
      'notificationId', new.id, 'title', 'LE BOIS', 'body', new.text,
      'url', case when new.persona_kind = 'mesquin' then '/notifications' else new.link end,
      'maskedBody', case when new.persona_kind = 'mesquin' then 'Nouvelle notification' else new.text end));
  end if;
  return new;
end $$;
drop trigger if exists push_join_request on coffre.notifications;
create trigger push_join_request after insert on coffre.notifications
  for each row execute function coffre.trg_push_direct_insert();

-- ───────────── Messages : regroupés par conversation ─────────────

create or replace function coffre.push_message(mid uuid, author uuid) returns void
language plpgsql as $$
declare
  ms public.messages; c public.conversations; g public.groups; r record; pre text; who text; ment text[];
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
      perform coffre.enqueue(r.user_id, jsonb_build_object(
        'category', 'groups', 'collapse', 'conv:' || c.id, 'targetType', 'message', 'targetId', ms.id,
        'minGapSeconds', 7200, 'ttlSeconds', 43200,
        'title', case when r.persona_kind = 'mesquin' then 'LE BOIS' else left(g.name, 60) end,
        'body', case when r.persona_kind = 'mesquin' then 'Nouveau message' else who || ' : ' || pre end,
        'maskedTitle', case when r.persona_kind = 'mesquin' then 'LE BOIS' else 'Ça chauffe dans ton Coin ! 🔥' end,
        'maskedBody', case when r.persona_kind = 'mesquin' then 'Nouveau message' else left(g.name, 60) end,
        'grouped', case when r.persona_kind = 'mesquin' then 'Nouveaux messages' else 'La discussion continue.' end,
        'sensitive', r.persona_kind = 'mesquin',
        'url', case when r.persona_kind = 'mesquin' then '/notifications' else '/coins/' || g.id end));
    end loop;
  else
    for r in
      select cm.user_id from coffre.conversation_members cm
        left join coffre.conv_reads cr on cr.conversation_id = c.id and cr.user_id = cm.user_id
       where cm.conversation_id = c.id and cm.status = 'active' and cm.user_id <> author and coalesce(cr.muted, false) = false
    loop
      perform coffre.enqueue(r.user_id, jsonb_build_object(
        'category', 'dm', 'urgent', true, 'collapse', 'conv:' || c.id, 'targetType', 'message', 'targetId', ms.id,
        'minGapSeconds', 300,
        'title', who, 'body', pre,
        'maskedTitle', 'Nouveau message', 'maskedBody', who || ' t’a écrit.',
        'url', '/coins/messages/' || c.id));
    end loop;
  end if;
exception when others then
  raise warning 'push message ignoré : %', sqlerrm;
end $$;

-- ───────────── RPC utilisateur ─────────────

create or replace function public.bois_ping(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid(); pr coffre.presence; v_tz text := p->>'tz'; v_day date; acted boolean;
begin
  if v_tz is null or not exists (select 1 from pg_timezone_names where name = v_tz) then v_tz := null; end if;
  insert into coffre.presence (user_id) values (u)
  on conflict (user_id) do update set
    opens = coffre.presence.opens + case when coffre.presence.last_seen < now() - interval '30 minutes' then 1 else 0 end,
    last_seen = now()
  returning * into pr;
  -- retour dans les 24 h suivant un envoi (mesure de l'effet réel des notifications)
  update coffre.push_outbox set returned_at = now()
   where user_id = u and status = 'sent' and returned_at is null and sent_at > now() - interval '24 hours';
  if v_tz is not null then
    insert into coffre.notif_prefs (user_id, tz) values (u, v_tz)
    on conflict (user_id) do update set tz = excluded.tz where coffre.notif_prefs.tz <> excluded.tz;
  end if;
  v_day := (now() at time zone coalesce(v_tz, 'Africa/Douala'))::date;
  insert into coffre.activity_days (user_id, day) values (u, v_day) on conflict do nothing;
  -- la proposition d'activation n'apparaît qu'après un vrai usage, et jamais pendant le délai « plus tard »
  acted := exists (select 1 from coffre.record_owners where user_id = u)
        or exists (select 1 from coffre.boxes where owner_id = u);
  return jsonb_build_object('canPrompt',
    (pr.prompt_after is null or pr.prompt_after < now()) and pr.prompt_refusals < 3 and (acted or pr.opens >= 3)
    and not exists (select 1 from coffre.push_subscriptions where user_id = u));
end $$;

create or replace function public.bois_notif_prompt(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid(); act text := p->>'action';
begin
  if act not in ('shown','later','accepted','denied') then perform coffre.fail('Action inconnue.'); end if;
  insert into coffre.presence (user_id) values (u) on conflict do nothing;
  if act = 'later' then
    update coffre.presence set prompt_refusals = prompt_refusals + 1,
      prompt_after = now() + case when prompt_refusals = 0 then interval '7 days' else interval '30 days' end
     where user_id = u;
  elsif act = 'denied' then
    update coffre.presence set prompt_after = now() + interval '90 days', prompt_refusals = 3 where user_id = u;
  elsif act = 'shown' then
    update coffre.presence set prompt_after = now() + interval '1 day' where user_id = u;
  end if;
  insert into coffre.notif_consent_log (user_id, action) values (u, 'prompt_' || act);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.bois_notif_settings()
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid();
begin
  return jsonb_build_object('prefs', to_jsonb(coffre.prefs_of(u)) - 'user_id' - 'updated_date',
    'devices', (select count(*) from coffre.push_subscriptions where user_id = u),
    'dailyCap', coffre.daily_cap());
end $$;

create or replace function public.bois_notif_save(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid(); cur coffre.notif_prefs; nxt coffre.notif_prefs; patch jsonb := coalesce(p, '{}');
begin
  cur := coffre.prefs_of(u);
  -- seules les clés connues sont prises en compte
  select coalesce(jsonb_object_agg(key, value), '{}') into patch from jsonb_each(patch)
   where key in ('push_dm','push_replies','push_reactions','push_boxes','push_groups','push_discover','push_return',
                 'push_news','push_digest','delivery','quiet_on','quiet_start','quiet_end','preview');
  nxt := jsonb_populate_record(cur, patch);
  nxt.user_id := u; nxt.updated_date := now();
  insert into coffre.notif_prefs select (nxt).*
  on conflict (user_id) do update set
    push_dm = excluded.push_dm, push_replies = excluded.push_replies, push_reactions = excluded.push_reactions,
    push_boxes = excluded.push_boxes, push_groups = excluded.push_groups, push_discover = excluded.push_discover,
    push_return = excluded.push_return, push_news = excluded.push_news, push_digest = excluded.push_digest,
    delivery = excluded.delivery, quiet_on = excluded.quiet_on, quiet_start = excluded.quiet_start,
    quiet_end = excluded.quiet_end, preview = excluded.preview, updated_date = excluded.updated_date;
  insert into coffre.notif_consent_log (user_id, action, detail) values (u, 'prefs', patch);
  return public.bois_notif_settings();
end $$;

create or replace function public.bois_push_clicked(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid(); t text := coalesce(p->>'token', '');
begin
  if t ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    update coffre.push_outbox set clicked_at = now() where click_token = t::uuid and user_id = u and clicked_at is null;
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.bois_notif_delete(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid();
begin
  delete from coffre.notifications where user_id = u and id = (p->>'id')::uuid;
  return jsonb_build_object('ok', true);
end $$;

-- « other » : nombre de non lues sous l'autre identité (un nombre seulement, visible du seul titulaire du compte).
create or replace function public.bois_list_notifications()
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid(); m text := coffre.notif_mode(u);
begin
  return jsonb_build_object('items', coalesce((select jsonb_agg(to_jsonb(n) - 'user_id' order by n.created_date desc)
    from (select * from coffre.notifications where user_id = u and persona_kind in ('system', m)
           order by created_date desc limit 60) n), '[]'),
    'mode', m,
    'other', (select count(*) from coffre.notifications
               where user_id = u and not read and persona_kind not in ('system', m)));
end $$;

-- ───────────── Droits d'exécution (uniquement les fonctions de cette migration) ─────────────
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname in ('bois_ping','bois_notif_prompt','bois_notif_settings',
              'bois_notif_save','bois_push_clicked','bois_notif_delete','bois_list_notifications','push_result_service')
  loop
    execute format('revoke all on function %s from public', f.sig);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on function %s from anon', f.sig);
      execute format('revoke all on function %s from authenticated', f.sig);
      if f.proname <> 'push_result_service' then
        execute format('grant execute on function %s to authenticated', f.sig);
      end if;
    end if;
    if f.proname = 'push_result_service' and exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function %s to service_role', f.sig);
    end if;
  end loop;
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'coffre'
  loop
    execute format('revoke all on function %s from public', f.sig);
  end loop;
end $$;

-- ───────────── Tâches planifiées (pg_cron) ─────────────
do $cron$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('bois-dispatch-push', '* * * * *', $q$select coffre.dispatch_push()$q$);
    perform cron.schedule('bois-purge-outbox', '53 3 * * *', $q$
      delete from coffre.push_outbox where created_date < now() - interval '90 days';
      delete from coffre.activity_days where day < current_date - 120$q$);
  end if;
exception when others then
  raise notice 'pg_cron non configuré (%).', sqlerrm;
end $cron$;

notify pgrst, 'reload schema';
