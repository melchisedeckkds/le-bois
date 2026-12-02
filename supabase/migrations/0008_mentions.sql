-- LE BOIS — 0008 : tags @ (« Bûcheron » = celui qui tague, « Bûche » = la personne taguée)
-- Règles de confidentialité :
--  * seules les identités Chill peuvent être taguées (jamais un masque Mesquin) ;
--  * l'auteur peut être Chill OU Mesquin : le tag ne stocke que le pseudo Chill de la personne taguée (public par nature) ;
--  * on ne peut pas se taguer soi-même (cela relierait publiquement un masque à son Chill) ;
--  * la personne taguée est prévenue par une notification générique, visible seulement en mode Chill ;
--  * aucun réglage du type « seulement mes abonnements » : il réduirait l'anonymat des auteurs Mesquin.

alter table public.profiles add column if not exists tag_policy text not null default 'everyone';
alter table public.profiles drop constraint if exists profiles_tag_policy_check;
alter table public.profiles add constraint profiles_tag_policy_check check (tag_policy in ('everyone','nobody'));
alter table public.posts add column if not exists mentions text[] not null default '{}';
create index if not exists posts_mentions_idx on public.posts using gin (mentions);

-- Autocomplétion : identités Chill uniquement, préfixe d'au moins 2 caractères, 8 résultats, débit limité.
create or replace function public.bois_search_chill(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.uid();
  q text := lower(regexp_replace(btrim(coalesce(p->>'q','')), '^@+', ''));
  ql text;
begin
  if char_length(q) < 2 then return jsonb_build_object('items', '[]'::jsonb); end if;
  q := left(q, 30);
  ql := replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_');
  perform coffre.hit(u, 'user_search', 120, interval '1 hour', 'Trop de recherches. Réessaie dans un moment.');
  return jsonb_build_object('items', coalesce((
    select jsonb_agg(jsonb_build_object('handle', x.chill_handle,
                                        'name', coalesce(nullif(x.display_name, ''), x.chill_handle),
                                        'avatar', x.avatar_url) order by x.pref desc, x.chill_handle)
      from (select pr.*, (pr.chill_handle like ql || '%') as pref
              from public.profiles pr
             where pr.status = 'active' and pr.user_id <> u and pr.tag_policy = 'everyone'
               and (pr.chill_handle like ql || '%' or lower(pr.display_name) like ql || '%')
             order by (pr.chill_handle like ql || '%') desc, pr.chill_handle limit 8) x), '[]'));
end $$;

-- La personne taguée peut se retirer d'un bois (le texte du bois reste, le lien et le badge disparaissent).
create or replace function public.bois_untag_me(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid(); hdl text;
begin
  select chill_handle into hdl from public.profiles where user_id = u;
  if hdl is null then perform coffre.fail('Profil introuvable', 'NO_PROFILE'); end if;
  update public.posts set mentions = array_remove(mentions, hdl) where id = (p->>'postId')::uuid and hdl = any(mentions);
  return jsonb_build_object('ok', true);
end $$;

-- Droit de réponse : les bois où je suis tagué (je ne vois que mon propre pseudo Chill).
create or replace function public.bois_list_tagged_me(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid(); hdl text; items jsonb; ids uuid[];
begin
  select chill_handle into hdl from public.profiles where user_id = u;
  if hdl is null then return jsonb_build_object('items', '[]'::jsonb); end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_date desc), '[]') into items
    from (select * from public.posts where status = 'visible' and hdl = any(mentions)
           order by created_date desc limit 50) x;
  ids := array(select (e->>'id')::uuid from jsonb_array_elements(items) e);
  return jsonb_build_object('items', items) || coffre.my_maps(u, ids);
end $$;

create or replace function public.bois_create_post(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.uid(); pr public.profiles; who jsonb; po public.posts;
  k text := p->>'kind';
  v_body text; opts jsonb := '[]'; uris text[] := '{}'; bytes int := 0; n int; o text;
  men text[] := '{}'; h text; t public.profiles;
begin
  if k not in ('discussion','confession','ragot','poll','question','media','express','share') or k = 'share' then
    perform coffre.fail('Format de publication inconnu.');
  end if;
  pr := coffre.writable(u);
  v_body := coffre.cap(p->>'body', case when k = 'express' then 280 else 2000 end);

  if p ? 'mediaUris' and jsonb_typeof(p->'mediaUris') = 'array' then
    select coalesce(array_agg(x), '{}') into uris from jsonb_array_elements_text(p->'mediaUris') x;
  end if;
  if coalesce(array_length(uris, 1), 0) > 4 then perform coffre.fail('4 images au maximum.'); end if;
  foreach o in array uris loop
    if o !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$' then
      perform coffre.fail('Image invalide.');
    end if;
  end loop;
  bytes := least(greatest(coalesce((p->>'mediaBytes')::int, 0), 0), 20000000);

  if k <> 'poll' and v_body = '' and coalesce(array_length(uris, 1), 0) = 0 then
    perform coffre.fail('Écris quelque chose avant de publier.', 'EMPTY');
  end if;
  if k = 'poll' then
    select coalesce(jsonb_agg(jsonb_build_object('label', l, 'count', 0)), '[]'), count(*)
      into opts, n
      from (select coffre.cap(x, 80) as l from jsonb_array_elements_text(coalesce(p->'pollOptions','[]')) x) q
     where l <> '';
    if n < 2 then perform coffre.fail('Un sondage a besoin d’au moins deux options.', 'POLL_OPTIONS'); end if;
    if n > 6 then perform coffre.fail('6 options au maximum.', 'POLL_OPTIONS'); end if;
    perform coffre.assert_clean((select string_agg(e->>'label', ' ') from jsonb_array_elements(opts) e));
  end if;
  perform coffre.assert_clean(v_body);

  -- Tags @ : uniquement des identités Chill existantes (jamais un masque Mesquin), 3 au maximum.
  if p ? 'mentions' and jsonb_typeof(p->'mentions') = 'array' then
    select coalesce(array_agg(distinct hh), '{}') into men
      from (select lower(regexp_replace(btrim(x), '^@+', '')) as hh from jsonb_array_elements_text(p->'mentions') x) q
     where hh <> '';
  end if;
  if cardinality(men) > 3 then perform coffre.fail('3 personnes taguées au maximum.', 'TOO_MANY_MENTIONS'); end if;
  if cardinality(men) > 0 then
    perform coffre.hit(u, 'post_mention', 10, interval '1 day', 'Tu as déjà tagué beaucoup de monde aujourd’hui. Réessaie demain.');
    foreach h in array men loop
      select * into t from public.profiles where chill_handle = h and status = 'active';
      -- même message si le compte n'existe pas ou refuse les tags : aucune information supplémentaire
      if not found or t.tag_policy = 'nobody' then
        perform coffre.fail('@' || h || ' ne peut pas être taguée. Tu peux écrire son nom sans la taguer.', 'NOT_TAGGABLE');
      end if;
      -- jamais soi-même : taguer son propre Chill relierait publiquement un masque à ce compte
      if t.user_id = u then perform coffre.fail('Tu ne peux pas te taguer toi-même.', 'SELF_MENTION'); end if;
      perform coffre.hit(u, 'mention:' || h, 3, interval '7 days', 'Tu as déjà tagué cette personne plusieurs fois cette semaine.');
    end loop;
  end if;
  perform coffre.hit(u, 'post', 8, interval '1 hour', 'Tu publies très vite. Attends un peu avant le prochain post.');

  who := coffre.persona(pr, coalesce(p->>'identity', pr.identity_mode));
  insert into public.posts (kind, body, author_kind, author_handle, author_name, author_avatar, community,
                            media_uris, media_bytes, media_expires_at, poll_options, poll_multiple, poll_closes_at, mentions)
  values (k, v_body, who->>'kind', who->>'handle', who->>'name', who->>'avatar', coffre.cap(p->>'community', 80),
          uris, bytes, case when coalesce(array_length(uris,1),0) > 0 then now() + interval '30 days' end,
          opts, false, case when k = 'poll' then now() + interval '7 days' end, men)
  returning * into po;
  insert into coffre.record_owners (user_id, target_type, target_id) values (u, 'post', po.id);
  -- notification générique : ne révèle rien sur l'auteur (le bois lui-même affiche son pseudo public)
  foreach h in array men loop
    select user_id into t.user_id from public.profiles where chill_handle = h;
    perform coffre.notify(t.user_id, 'chill', 'mention', 'Un bois parle de toi. Tu peux répondre, te retirer ou signaler.', '/p/' || po.id);
  end loop;
  return to_jsonb(po);
end $$;

create or replace function public.bois_report(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.uid(); tt text := p->>'targetType'; tid uuid := (p->>'targetId')::uuid; rs text := p->>'reason';
  lbl text; hdl text; prio int; rid uuid; cnt int; threshold int; tagged boolean := false; w int := 1;
begin
  if tt not in ('post','comment','message') then perform coffre.fail('Cible inconnue.'); end if;
  if rs not in ('harcelement','doxxing','menaces','usurpation','contenu_intime','arnaque','spam','illegal','mineur','autre') then
    perform coffre.fail('Motif inconnu.');
  end if;
  if tt = 'post' then select left(body, 200), author_handle into lbl, hdl from public.posts where id = tid;
  elsif tt = 'comment' then select left(body, 200), author_handle into lbl, hdl from public.comments where id = tid;
  else select left(body, 200), author_handle into lbl, hdl from public.messages where id = tid and not deleted; end if;
  if hdl is null then perform coffre.fail('Contenu introuvable.', 'NOT_FOUND'); end if;
  -- un compte ne signale qu'une fois la même cible
  begin
    insert into coffre.report_dedup (user_id, target_type, target_id) values (u, tt, tid);
  exception when unique_violation then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end;
  -- une personne taguée qui signale le bois qui la vise compte double et passe en priorité haute
  if tt = 'post' then
    tagged := exists (select 1 from public.posts po join public.profiles pr on pr.user_id = u
                       where po.id = tid and pr.chill_handle = any(po.mentions));
    if tagged then w := 2; end if;
  end if;
  perform coffre.hit(u, 'report', 30, interval '1 day', 'Trop de signalements aujourd’hui.');
  prio := case when rs in ('menaces','mineur','contenu_intime','doxxing') then 3 when tagged then 2 else 1 end;
  insert into public.reports (target_type, target_id, target_label, target_handle, reason, details, priority)
  values (tt, tid, coalesce(lbl, ''), hdl, rs, coffre.cap(p->>'details', 500), prio)
  returning id into rid;
  insert into coffre.report_reporters (report_id, user_id) values (rid, u);
  -- masquage automatique : 3 signalements distincts (1 seul pour mineur / contenu intime)
  threshold := case when rs in ('mineur','contenu_intime') then 1 else 3 end;
  if tt = 'post' then
    update public.posts set report_count = report_count + w where id = tid returning report_count into cnt;
    if cnt >= threshold then update public.posts set status = 'auto_hidden' where id = tid and status = 'visible'; end if;
  elsif tt = 'comment' then
    update public.comments set report_count = report_count + 1 where id = tid returning report_count into cnt;
    if cnt >= threshold then update public.comments set status = 'auto_hidden' where id = tid and status = 'visible'; end if;
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.bois_set_preferences(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid();
begin
  if not exists (select 1 from public.profiles where user_id = u) then
    perform coffre.fail('Profil introuvable', 'NO_PROFILE');
  end if;
  if p ? 'theme' then
    if p->>'theme' not in ('dark','light') then perform coffre.fail('Thème inconnu.'); end if;
    update public.profiles set theme = p->>'theme' where user_id = u;
  end if;
  if p ? 'dataSaver' then
    update public.profiles set data_saver = (p->>'dataSaver')::boolean where user_id = u;
  end if;
  if p ? 'tagPolicy' then
    if p->>'tagPolicy' not in ('everyone','nobody') then perform coffre.fail('Réglage inconnu.'); end if;
    update public.profiles set tag_policy = p->>'tagPolicy' where user_id = u;
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.bois_delete_account()
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid(); g record; nxt uuid; hdl text;
begin
  select chill_handle into hdl from public.profiles where user_id = u;
  update public.posts set mentions = array_remove(mentions, hdl) where hdl = any(mentions);
  -- publications : supprimées
  delete from public.posts where id in
    (select target_id from coffre.record_owners where user_id = u and target_type = 'post');
  -- commentaires : anonymisés (les réponses des autres restent lisibles)
  update public.comments
     set body = '[supprimé]', author_handle = 'supprimé', author_name = 'supprimé', author_avatar = '', author_kind = 'chill'
   where id in (select target_id from coffre.record_owners where user_id = u and target_type = 'comment');
  delete from public.tribunal_arguments where id in
    (select target_id from coffre.record_owners where user_id = u and target_type = 'argument');
  update public.messages set body = '', deleted = true, author_handle = 'supprimé', author_avatar = ''
   where id in (select target_id from coffre.record_owners where user_id = u and target_type = 'message');
  update public.tribunals set creator_handle = 'supprimé'
   where id in (select target_id from coffre.record_owners where user_id = u and target_type = 'tribunal');

  -- coins : on passe la main ou on ferme
  for g in select group_id, role from coffre.group_members where user_id = u and status = 'active' loop
    update public.groups set member_count = greatest(0, member_count - 1) where id = g.group_id;
    if g.role = 'admin' and not exists
       (select 1 from coffre.group_members where group_id = g.group_id and user_id <> u and role = 'admin' and status = 'active') then
      select user_id into nxt from coffre.group_members
       where group_id = g.group_id and user_id <> u and status = 'active' order by joined_at limit 1;
      if nxt is null then
        update public.groups set status = 'removed' where id = g.group_id;
      else
        update coffre.group_members set role = 'admin' where group_id = g.group_id and user_id = nxt;
      end if;
    end if;
  end loop;

  -- le compte lui-même : toutes les tables du coffre et le profil partent en cascade
  delete from auth.users where id = u;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.bois_counts()
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid();
begin
  return jsonb_build_object(
    'favorites', (select count(*) from coffre.favorites where user_id = u),
    'follows', (select count(*) from coffre.follows where user_id = u),
    'tagged', (select count(*) from public.posts po join public.profiles pr on pr.user_id = u
                where po.status = 'visible' and pr.chill_handle = any(po.mentions)));
end $$;

-- Droits d'exécution des nouvelles fonctions (même règle que 0007)
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname like 'bois\_%'
  loop
    execute format('revoke all on function %s from public', f.sig);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on function %s from anon', f.sig);
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;
