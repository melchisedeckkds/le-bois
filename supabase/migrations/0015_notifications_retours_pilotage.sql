-- ============================================================================
-- LE BOIS — 0015 : Tribunaux, rappels de retour, découverte, récapitulatif, pilotage et campagnes
-- À exécuter après 0014. Migration additive et rejouable.
-- Aucune notification n'est créée sans activité réelle.
-- ============================================================================

-- ───────────── Tribunal : le débat reprend ─────────────
-- Déclencheur différé : l'auteur de l'intervention (coffre.record_owners) est connu à la fin de la transaction.
create or replace function coffre.trg_tribunal_argument() returns trigger language plpgsql as $$
declare author uuid; t public.tribunals; r record;
begin
  select user_id into author from coffre.record_owners where target_type = 'argument' and target_id = new.id;
  select * into t from public.tribunals where id = new.tribunal_id;
  if author is null or t.id is null or new.status <> 'visible' then return null; end if;
  for r in
    -- participants : ceux qui ont plaidé (sous l'identité utilisée), puis ceux qui ont voté
    select user_id, min(persona) as persona from (
      select o.user_id, a.author_kind as persona from public.tribunal_arguments a
        join coffre.record_owners o on o.target_type = 'argument' and o.target_id = a.id
       where a.tribunal_id = t.id
      union all
      select v.user_id, 'system' from coffre.tribunal_votes v where v.tribunal_id = t.id
    ) x where user_id <> author group by user_id limit 300
  loop
    perform coffre.notify(r.user_id, r.persona, 'tribunal',
      'Le débat reprend au Tribunal : « ' || left(t.title, 60) || ' ».', '/tribunaux/' || t.id);
  end loop;
  return null;
exception when others then return null;
end $$;
drop trigger if exists bois_tribunal_argument on public.tribunal_arguments;
create constraint trigger bois_tribunal_argument after insert on public.tribunal_arguments
  deferrable initially deferred for each row execute function coffre.trg_tribunal_argument();

-- ───────────── Rappels de retour, découverte, récapitulatif (tâches horaires) ─────────────

-- Rappel de retour : après 48 h d'absence, en fin de journée, seulement s'il y a du neuf.
-- Espacement : 48 h (7 jours après 14 jours d'absence). Trois rappels ignorés : on se tait.
create or replace function coffre.run_reengagement() returns int language plpgsql as $$
declare
  r record; p coffre.notif_prefs; h int; away interval; ignored int; last_ret timestamptz; n int := 0;
  unread int; groups_new int; debates int; fresh int; body text; url text; variant text; gap interval;
begin
  if coffre.control('paused', 'false') = 'true' then return 0; end if;
  gap := make_interval(hours => greatest(coffre.control('return_gap_hours', '48')::int, 48));
  for r in select pr.user_id, pr.last_seen from coffre.presence pr
            where pr.last_seen < now() - interval '48 hours' and pr.last_seen > now() - interval '45 days'
              and exists (select 1 from coffre.push_subscriptions s where s.user_id = pr.user_id)
              and exists (select 1 from public.profiles x where x.user_id = pr.user_id and x.status = 'active')
  loop
    p := coffre.prefs_of(r.user_id);
    if not p.push_return then continue; end if;
    h := extract(hour from now() at time zone p.tz);
    if h < 17 or h > 19 then continue; end if;
    away := now() - r.last_seen;
    select count(*), max(sent_at) into ignored, last_ret from coffre.push_outbox
     where user_id = r.user_id and category = 'return' and status = 'sent' and sent_at > r.last_seen;
    if ignored >= 3 then continue; end if;
    if last_ret is not null and last_ret > now() - (case when away > interval '14 days' then interval '7 days' else gap end) then
      continue;
    end if;

    select count(*) into unread from coffre.notifications
     where user_id = r.user_id and not read and persona_kind in ('system','chill');
    select count(distinct g.id) into groups_new from coffre.group_members m
      join public.groups g on g.id = m.group_id and g.status = 'active'
      join public.messages ms on ms.conversation_id = g.conversation_id and ms.created_date > r.last_seen and not ms.deleted
     where m.user_id = r.user_id and m.status = 'active' and m.persona_kind = 'chill';
    select count(*) into debates from public.tribunals where status = 'open' and created_date > r.last_seen;
    select count(*) into fresh from public.posts where status = 'visible' and created_date > r.last_seen;

    variant := case when abs(hashtext(r.user_id::text)) % 2 = 0 then 'a' else 'b' end;
    if unread > 0 then
      body := case variant when 'a' then 'Des activités te concernant t’attendent.' else 'On a bougé pendant ton absence 👀' end;
      url := '/notifications';
    elsif groups_new > 0 then
      body := case variant when 'a' then 'Ton Coin a continué à vivre. Viens voir !' else 'La discussion a repris dans ton Coin 🔥' end;
      url := '/messages';
    elsif debates > 0 then
      body := case variant when 'a' then 'De nouveaux débats au Tribunal depuis ton passage.' else 'Le Tribunal s’est animé. Tu tranches ?' end;
      url := '/tribunaux';
    elsif fresh >= 5 then
      body := case variant when 'a' then fresh || ' nouvelles publications depuis ton dernier passage.'
                           else 'Le bois a continué de brûler pendant ton absence. 🔥' end;
      url := '/bois';
    else
      continue;
    end if;
    if coffre.enqueue(r.user_id, jsonb_build_object('category', 'return', 'collapse', 'return',
         'dedupe', 'return:' || (now() at time zone p.tz)::date, 'variant', variant,
         'title', 'LE BOIS 🔥', 'body', body, 'url', url, 'ttlSeconds', 21600)) is not null then
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- Découverte : un nouveau débat, proposé seulement à ceux qui participent déjà aux Tribunaux. Une fois tous les 3 jours.
create or replace function coffre.run_discovery() returns int language plpgsql as $$
declare r record; t public.tribunals; p coffre.notif_prefs; h int; n int := 0;
begin
  if coffre.control('paused', 'false') = 'true' then return 0; end if;
  select * into t from public.tribunals where status = 'open' and created_date > now() - interval '24 hours'
   order by argument_count + vote_count desc, created_date desc limit 1;
  if not found or t.argument_count + t.vote_count < 2 then return 0; end if;
  for r in
    select distinct x.user_id from (
      select user_id from coffre.tribunal_votes
      union select user_id from coffre.record_owners where target_type = 'argument') x
     join coffre.presence pr on pr.user_id = x.user_id
    where pr.last_seen between now() - interval '30 days' and now() - interval '6 hours'
      and not exists (select 1 from coffre.tribunal_votes v where v.tribunal_id = t.id and v.user_id = x.user_id)
      and not exists (select 1 from coffre.record_owners o where o.user_id = x.user_id and o.target_type in ('tribunal','argument')
                        and (o.target_id = t.id or o.target_id in (select id from public.tribunal_arguments where tribunal_id = t.id)))
      and not exists (select 1 from coffre.push_outbox q where q.user_id = x.user_id and q.category = 'discover'
                        and q.created_date > now() - interval '3 days')
    limit 500
  loop
    p := coffre.prefs_of(r.user_id);
    h := extract(hour from now() at time zone p.tz);
    if not p.push_discover or h < 12 or h > 20 then continue; end if;
    if coffre.enqueue(r.user_id, jsonb_build_object('category', 'discover', 'collapse', 'discover',
         'dedupe', 'discover:' || t.id, 'targetType', 'tribunal', 'targetId', t.id, 'ttlSeconds', 21600,
         'title', 'Un débat vient de commencer', 'body', '« ' || left(t.title, 80) || ' » : tu tranches ?',
         'url', '/tribunaux/' || t.id)) is not null then
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- Récapitulatif quotidien à 19 h, pour celles et ceux qui l'ont demandé.
create or replace function coffre.run_digest() returns int language plpgsql as $$
declare r record; p coffre.notif_prefs; unread int; n int := 0;
begin
  for r in select user_id from coffre.notif_prefs where push_digest or delivery = 'digest' loop
    p := coffre.prefs_of(r.user_id);
    if extract(hour from now() at time zone p.tz) <> 19 then continue; end if;
    select coalesce(sum(count), 0) into unread from coffre.notifications
     where user_id = r.user_id and not read and persona_kind in ('system','chill') and created_date > now() - interval '24 hours';
    if unread = 0 then continue; end if;
    if coffre.enqueue(r.user_id, jsonb_build_object('category', 'digest', 'collapse', 'digest',
         'dedupe', 'digest:' || (now() at time zone p.tz)::date, 'title', 'Le Débrief du soir',
         'body', unread || case when unread > 1 then ' nouveautés t’attendent.' else ' nouveauté t’attend.' end,
         'url', '/notifications')) is not null then n := n + 1; end if;
  end loop;
  return n;
end $$;

-- ───────────── Campagnes (modération uniquement) ─────────────

create table if not exists coffre.campaigns (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 3 and 60),
  body text not null check (char_length(body) between 3 and 140),
  body_b text not null default '' check (char_length(body_b) <= 140),
  link text not null default '/bois' check (link ~ '^/[a-z0-9/_-]*$'),
  audience text not null check (audience in ('all','active_7d','inactive_7d','tribunal','boxes','coins')),
  scheduled_at timestamptz,
  status text not null default 'draft' check (status in ('draft','scheduled','sent','paused','cancelled')),
  recipients int not null default 0,
  note text not null default '',
  created_by uuid,
  created_date timestamptz not null default now(),
  sent_at timestamptz
);
alter table coffre.campaigns enable row level security;

create or replace function coffre.audience_users(a text) returns setof uuid language sql stable as $$
  select pr.user_id from public.profiles pr
   where pr.status = 'active'
     and exists (select 1 from coffre.push_subscriptions s where s.user_id = pr.user_id)
     and (coffre.prefs_of(pr.user_id)).push_news
     and case a
       when 'all' then true
       when 'active_7d' then exists (select 1 from coffre.presence x where x.user_id = pr.user_id and x.last_seen > now() - interval '7 days')
       when 'inactive_7d' then exists (select 1 from coffre.presence x where x.user_id = pr.user_id and x.last_seen <= now() - interval '7 days')
       when 'tribunal' then exists (select 1 from coffre.tribunal_votes v where v.user_id = pr.user_id)
       when 'boxes' then exists (select 1 from coffre.boxes b where b.owner_id = pr.user_id)
       when 'coins' then exists (select 1 from coffre.group_members m where m.user_id = pr.user_id and m.status = 'active')
       else false end
$$;

create or replace function coffre.run_campaigns() returns int language plpgsql as $$
declare c coffre.campaigns; u uuid; n int; v text;
begin
  if coffre.control('paused', 'false') = 'true' then return 0; end if;
  -- garde-fou automatique : trop de désactivations après une campagne → les suivantes sont suspendues
  for c in select * from coffre.campaigns where status = 'sent' and recipients >= 50 and sent_at > now() - interval '48 hours' loop
    if (select count(distinct l.user_id) from coffre.notif_consent_log l
          join coffre.push_outbox o on o.user_id = l.user_id and o.campaign_id = c.id and o.status = 'sent'
         where l.at > c.sent_at and l.action = 'prefs' and l.detail->>'push_news' = 'false') * 50 > c.recipients then
      update coffre.campaigns set status = 'paused', note = 'Suspendue : trop de désactivations après « ' || c.title || ' ».'
       where status = 'scheduled';
    end if;
  end loop;

  select * into c from coffre.campaigns where status = 'scheduled' and scheduled_at <= now()
   order by scheduled_at limit 1 for update skip locked;
  if not found then return 0; end if;
  n := 0;
  for u in select * from coffre.audience_users(c.audience) loop
    v := case when c.body_b <> '' and abs(hashtext(u::text || c.id::text)) % 2 = 1 then 'b' else 'a' end;
    perform coffre.notify_campaign(u, c, v);
    n := n + 1;
  end loop;
  update coffre.campaigns set status = 'sent', sent_at = now(), recipients = n where id = c.id;
  return n;
end $$;

create or replace function coffre.notify_campaign(u uuid, c coffre.campaigns, v text) returns void language plpgsql as $$
declare txt text := case when v = 'b' then c.body_b else c.body end; nid uuid;
begin
  insert into coffre.notifications (user_id, persona_kind, type, text, link, category)
  values (u, 'system', 'news', c.title || ' — ' || txt, c.link, 'news') returning id into nid;
  perform coffre.enqueue(u, jsonb_build_object('category', 'news', 'collapse', 'campaign:' || c.id,
    'dedupe', 'campaign:' || c.id, 'campaignId', c.id, 'variant', v, 'notificationId', nid,
    'title', c.title, 'body', txt, 'url', c.link));
end $$;

create or replace function public.bois_admin_campaigns(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid(); act text := coalesce(p->>'action', 'list'); c coffre.campaigns; v_at timestamptz; n int;
begin
  perform coffre.assert_admin(u);
  if act = 'preview' then
    return jsonb_build_object('count', (select count(*) from coffre.audience_users(p->>'audience')));
  elsif act = 'create' then
    perform coffre.hit(u, 'campaign', 5, interval '1 day', 'Cinq campagnes par jour au maximum.');
    insert into coffre.campaigns (title, body, body_b, link, audience, created_by)
    values (btrim(coalesce(p->>'title', '')), btrim(coalesce(p->>'body', '')), btrim(coalesce(p->>'bodyB', '')),
            coalesce(nullif(p->>'link', ''), '/bois'), p->>'audience', u);
  elsif act in ('schedule','pause','cancel') then
    select * into c from coffre.campaigns where id = (p->>'id')::uuid for update;
    if not found or c.status in ('sent','cancelled') then perform coffre.fail('Campagne non modifiable.'); end if;
    if act = 'schedule' then
      v_at := coalesce((p->>'at')::timestamptz, now() + interval '15 minutes');
      -- toujours au moins 10 minutes pour se raviser
      if v_at < now() + interval '10 minutes' then v_at := now() + interval '10 minutes'; end if;
      if exists (select 1 from coffre.campaigns where id <> c.id and status in ('scheduled','sent')
                   and coalesce(sent_at, scheduled_at) between v_at - interval '24 hours' and v_at + interval '24 hours') then
        perform coffre.fail('Une seule campagne par période de 24 heures.');
      end if;
      select count(*) into n from coffre.audience_users(c.audience);
      if n <> coalesce((p->>'confirmCount')::int, -1) then
        perform coffre.fail('L’audience a changé : vérifie le nombre de destinataires puis confirme.', 'CONFIRM');
      end if;
      update coffre.campaigns set status = 'scheduled', scheduled_at = v_at, note = '' where id = c.id;
    else
      update coffre.campaigns set status = case act when 'pause' then 'paused' else 'cancelled' end where id = c.id;
    end if;
  elsif act <> 'list' then
    perform coffre.fail('Action inconnue.');
  end if;
  if act <> 'list' then
    insert into coffre.audit_log (admin_id, action, detail) values (u, 'campaign_' || act, p);
  end if;
  return jsonb_build_object('items', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_date desc) from (
    select c2.id, c2.title, c2.body, c2.body_b, c2.link, c2.audience, c2.status, c2.scheduled_at, c2.recipients, c2.note,
           c2.created_date,
           (select count(*) from coffre.push_outbox o where o.campaign_id = c2.id and o.status = 'sent') as sent,
           (select count(clicked_at) from coffre.push_outbox o where o.campaign_id = c2.id) as clicked,
           (select count(clicked_at) from coffre.push_outbox o where o.campaign_id = c2.id and o.variant = 'b') as clicked_b
      from coffre.campaigns c2 order by c2.created_date desc limit 30) x), '[]'));
end $$;

-- ───────────── Statistiques et contrôle global ─────────────

create or replace function coffre.retention(d int) returns jsonb language sql stable as $$
  with cohort as (
    select user_id, min(day) as first_day from coffre.activity_days group by user_id
    having min(day) <= current_date - d
  )
  select jsonb_build_object('cohort', count(*), 'returned', count(*) filter (where exists
    (select 1 from coffre.activity_days a where a.user_id = cohort.user_id and a.day = cohort.first_day + d)))
  from cohort
$$;

create or replace function public.bois_admin_notif(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid(); since timestamptz := now() - interval '30 days';
begin
  perform coffre.assert_admin(u);
  if p ? 'paused' then
    insert into coffre.notif_control values ('paused', case when (p->>'paused')::boolean then 'true' else 'false' end)
    on conflict (key) do update set value = excluded.value;
    insert into coffre.audit_log (admin_id, action, detail) values (u, 'notif_pause', p);
  end if;
  if p ? 'dailyCap' then
    insert into coffre.notif_control values ('daily_cap', least(greatest((p->>'dailyCap')::int, 0), 5)::text)
    on conflict (key) do update set value = excluded.value;
    insert into coffre.audit_log (admin_id, action, detail) values (u, 'notif_cap', p);
  end if;
  return jsonb_build_object(
    'paused', coffre.control('paused', 'false') = 'true',
    'dailyCap', coffre.daily_cap(),
    'ready', coffre.push_ready(),
    'users', (select count(*) from public.profiles),
    'subscribed', (select count(distinct user_id) from coffre.push_subscriptions),
    'devices', (select count(*) from coffre.push_subscriptions),
    'optOuts', (select count(distinct user_id) from coffre.notif_consent_log where at > since and action = 'prefs'
                  and detail::text like '%false%'),
    'promptLater', (select count(*) from coffre.notif_consent_log where at > since and action = 'prompt_later'),
    'generated', (select count(*) from coffre.notifications where created_date > since),
    'categories', coalesce((select jsonb_agg(to_jsonb(x) order by x.category) from (
        select category,
               count(*) as queued,
               count(*) filter (where status = 'sent') as sent,
               count(*) filter (where status = 'skipped') as skipped,
               count(*) filter (where status = 'failed') as failed,
               count(clicked_at) as opened,
               count(returned_at) as returned,
               round(avg(extract(epoch from returned_at - sent_at) / 60)) as minutes
          from coffre.push_outbox where created_date > since group by category) x), '[]'),
    'reasons', coalesce((select jsonb_object_agg(reason, c) from (
        select reason, count(*) c from coffre.push_outbox where created_date > since and reason <> '' group by reason) y), '{}'),
    'j7', coffre.retention(7), 'j30', coffre.retention(30));
end $$;

-- ───────────── Droits d'exécution ─────────────
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname in ('bois_admin_campaigns','bois_admin_notif')
  loop
    execute format('revoke all on function %s from public', f.sig);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on function %s from anon', f.sig);
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'coffre'
  loop
    execute format('revoke all on function %s from public', f.sig);
  end loop;
end $$;

do $cron$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('bois-reengagement', '7 * * * *', $q$select coffre.run_reengagement()$q$);
    perform cron.schedule('bois-discovery', '17 * * * *', $q$select coffre.run_discovery()$q$);
    perform cron.schedule('bois-digest', '2 * * * *', $q$select coffre.run_digest()$q$);
    perform cron.schedule('bois-campaigns', '*/5 * * * *', $q$select coffre.run_campaigns()$q$);
  end if;
exception when others then
  raise notice 'pg_cron non configuré (%).', sqlerrm;
end $cron$;

notify pgrst, 'reload schema';
