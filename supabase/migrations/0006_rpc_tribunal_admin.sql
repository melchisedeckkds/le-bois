-- LE BOIS — 0006 : RPC tribunaux et modération

create or replace function public.bois_list_tribunals()
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid();
begin
  perform coffre.close_expired();
  return jsonb_build_object(
    'open', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_date desc) from (
        select * from public.tribunals where status in ('open','voting') order by created_date desc limit 40) t), '[]'),
    'closed', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_date desc) from (
        select * from public.tribunals where status = 'closed' order by created_date desc limit 20) t), '[]'));
end $$;

create or replace function public.bois_create_tribunal(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.uid(); pr public.profiles; who jsonb; t public.tribunals;
  v_title text := coffre.cap(p->>'title', 140); v_q text := coffre.cap(p->>'question', 200);
  v_desc text := coffre.cap(p->>'description', 800);
  sa text := coffre.cap(p->>'sideA', 60); sb text := coffre.cap(p->>'sideB', 60);
begin
  pr := coffre.writable(u);
  if char_length(v_title) < 5 or char_length(v_q) < 5 then
    perform coffre.fail('Le titre et la question doivent faire au moins 5 caractères.');
  end if;
  if sa = '' or sb = '' then perform coffre.fail('Les deux camps sont obligatoires.'); end if;
  perform coffre.assert_clean(v_title || ' ' || v_q || ' ' || v_desc || ' ' || sa || ' ' || sb);
  perform coffre.hit(u, 'tribunal', 3, interval '1 day', 'Tu as déjà ouvert 3 tribunaux aujourd’hui.');
  who := coffre.persona(pr, coalesce(p->>'identity', pr.identity_mode));
  insert into public.tribunals (title, question, description, side_a, side_b, creator_kind, creator_handle)
  values (v_title, v_q, v_desc, sa, sb, who->>'kind', who->>'handle') returning * into t;
  insert into coffre.record_owners (user_id, target_type, target_id) values (u, 'tribunal', t.id);
  return to_jsonb(t);
end $$;

create or replace function public.bois_get_tribunal(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid(); t public.tribunals; mine text; args jsonb; res jsonb := null;
begin
  perform coffre.close_expired();
  select * into t from public.tribunals where id = (p->>'id')::uuid;
  if not found or (t.status = 'removed' and not coffre.is_admin(u)) then
    perform coffre.fail('Tribunal introuvable.', 'NOT_FOUND');
  end if;
  select coalesce(jsonb_agg(to_jsonb(a) order by a.created_date), '[]') into args from (
    select * from public.tribunal_arguments where tribunal_id = t.id and status = 'visible'
     order by created_date limit 200) a;
  select side into mine from coffre.tribunal_votes where user_id = u and tribunal_id = t.id;
  -- résultats masqués tant qu'on n'a pas voté (sauf tribunal clos)
  if mine is not null or t.status = 'closed' then
    res := jsonb_build_object('A', t.votes_a, 'B', t.votes_b, 'total', t.votes_a + t.votes_b);
  end if;
  return jsonb_build_object('tribunal', to_jsonb(t), 'arguments', args, 'myVote', mine, 'results', res);
end $$;

create or replace function public.bois_post_argument(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.uid(); pr public.profiles; who jsonb; t public.tribunals; a public.tribunal_arguments;
  v_body text := coffre.cap(p->>'body', 1500); sd text := p->>'side';
begin
  pr := coffre.writable(u);
  perform coffre.close_expired();
  select * into t from public.tribunals where id = (p->>'tribunalId')::uuid and status in ('open','voting','closed');
  if not found then perform coffre.fail('Tribunal introuvable.', 'NOT_FOUND'); end if;
  if t.status = 'closed' then perform coffre.fail('Ce tribunal est clos.', 'CLOSED'); end if;
  if sd not in ('A','B') then perform coffre.fail('Camp inconnu.'); end if;
  if char_length(v_body) < 3 then perform coffre.fail('Ton argument est trop court.'); end if;
  perform coffre.assert_clean(v_body);
  perform coffre.hit(u, 'argument', 20, interval '1 hour', 'Tu argumentes très vite. Laisse le débat respirer.');
  who := coffre.persona(pr, coalesce(p->>'identity', pr.identity_mode));
  insert into public.tribunal_arguments (tribunal_id, side, body, author_kind, author_handle, author_name, author_avatar)
  values (t.id, sd, v_body, who->>'kind', who->>'handle', who->>'name', who->>'avatar') returning * into a;
  insert into coffre.record_owners (user_id, target_type, target_id) values (u, 'argument', a.id);
  update public.tribunals set argument_count = argument_count + 1 where id = t.id;
  return to_jsonb(a);
end $$;

create or replace function public.bois_cast_vote(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid(); t public.tribunals; sd text := p->>'side';
begin
  perform coffre.writable(u);
  perform coffre.close_expired();
  select * into t from public.tribunals where id = (p->>'tribunalId')::uuid and status <> 'removed' for update;
  if not found then perform coffre.fail('Tribunal introuvable.', 'NOT_FOUND'); end if;
  if t.status = 'closed' then perform coffre.fail('Ce tribunal est clos.', 'CLOSED'); end if;
  if sd not in ('A','B') then perform coffre.fail('Camp inconnu.'); end if;
  begin
    insert into coffre.tribunal_votes (user_id, tribunal_id, side) values (u, t.id, sd);
  exception when unique_violation then
    perform coffre.fail('Tu as déjà voté à ce tribunal.', 'ALREADY_VOTED');
  end;
  update public.tribunals
     set votes_a = votes_a + (sd = 'A')::int, votes_b = votes_b + (sd = 'B')::int,
         vote_count = vote_count + 1
   where id = t.id returning * into t;
  return jsonb_build_object('side', sd,
    'results', jsonb_build_object('A', t.votes_a, 'B', t.votes_b, 'total', t.votes_a + t.votes_b));
end $$;

-- ───────────── modération ─────────────

create or replace function coffre.assert_admin(u uuid) returns void
language plpgsql stable as $$
begin
  if not coffre.is_admin(u) then perform coffre.fail('Accès réservé à la modération.', 'FORBIDDEN'); end if;
end $$;

create or replace function public.bois_admin_overview()
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid();
begin
  perform coffre.assert_admin(u);
  return jsonb_build_object(
    'reports', coalesce((select jsonb_agg(to_jsonb(r) order by r.priority desc, r.created_date desc) from (
        select * from public.reports where status in ('open','reviewing')
         order by priority desc, created_date desc limit 100) r), '[]'),
    'resolved', coalesce((select jsonb_agg(to_jsonb(r) order by r.created_date desc) from (
        select * from public.reports where status in ('actioned','dismissed')
         order by created_date desc limit 20) r), '[]'),
    'suspended', coalesce((select jsonb_agg(jsonb_build_object('handle', chill_handle, 'status', status,
          'until', suspended_until)) from public.profiles where status in ('suspended','banned')), '[]'),
    'stats', jsonb_build_object(
      'posts', (select count(*) from public.posts),
      'hidden', (select count(*) from public.posts where status = 'auto_hidden'),
      'groups', (select count(*) from public.groups),
      'tribunals', (select count(*) from public.tribunals),
      'profiles', (select count(*) from public.profiles),
      'suspended', (select count(*) from public.profiles where status <> 'active')));
end $$;

create or replace function public.bois_admin_resolve(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.uid(); r public.reports; act text := p->>'action'; note text := coffre.cap(p->>'note', 300);
  owner uuid; res text;
begin
  perform coffre.assert_admin(u);
  if act not in ('dismiss','remove','suspend','restore','ban') then perform coffre.fail('Action inconnue.'); end if;
  select * into r from public.reports where id = (p->>'reportId')::uuid;
  if not found then perform coffre.fail('Signalement introuvable.', 'NOT_FOUND'); end if;

  if act = 'dismiss' then
    -- un classement sans suite rend le contenu masqué automatiquement
    if r.target_type = 'post' then
      update public.posts set status = 'visible', report_count = 0 where id = r.target_id and status = 'auto_hidden';
    elsif r.target_type = 'comment' then
      update public.comments set status = 'visible', report_count = 0 where id = r.target_id and status = 'auto_hidden';
    end if;
    res := coalesce(nullif(note, ''), 'Classé sans suite');
  elsif act in ('remove','restore') then
    if r.target_type = 'post' then
      update public.posts set status = case when act = 'remove' then 'removed' else 'visible' end,
             report_count = case when act = 'restore' then 0 else report_count end where id = r.target_id;
    elsif r.target_type = 'comment' then
      update public.comments set status = case when act = 'remove' then 'removed' else 'visible' end,
             report_count = case when act = 'restore' then 0 else report_count end where id = r.target_id;
    elsif r.target_type = 'message' then
      update public.messages set deleted = (act = 'remove') where id = r.target_id;
    end if;
    res := coalesce(nullif(note, ''), act);
  else
    select user_id into owner from coffre.record_owners where target_type = r.target_type and target_id = r.target_id;
    if owner is not null then
      if act = 'suspend' then
        update public.profiles set status = 'suspended', suspended_until = now() + interval '7 days' where user_id = owner;
        perform coffre.notify(owner, 'system', 'sanction',
          'Ton compte est suspendu 7 jours après un signalement confirmé.', '/moi/confidentialite');
      else
        update public.profiles set status = 'banned' where user_id = owner;
      end if;
    end if;
    if r.target_type = 'post' then update public.posts set status = 'removed' where id = r.target_id;
    elsif r.target_type = 'comment' then update public.comments set status = 'removed' where id = r.target_id;
    elsif r.target_type = 'message' then update public.messages set deleted = true where id = r.target_id; end if;
    res := coalesce(nullif(note, ''), act);
  end if;

  -- tous les signalements ouverts sur la même cible sont clos ensemble
  update public.reports set status = case when act = 'dismiss' then 'dismissed' else 'actioned' end, resolution = res
   where target_type = r.target_type and target_id = r.target_id and status in ('open','reviewing');
  insert into coffre.audit_log (admin_id, action, detail)
  values (u, 'resolve_' || act, jsonb_build_object('report', r.id, 'target_type', r.target_type, 'target_id', r.target_id));
  return jsonb_build_object('ok', true);
end $$;

-- Levée du masque : réservée aux signalements graves, motivée, et TOUJOURS journalisée.
create or replace function public.bois_admin_trace(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid(); r public.reports; owner uuid; hdl text; why text := coffre.cap(p->>'reason', 300);
begin
  perform coffre.assert_admin(u);
  select * into r from public.reports where id = (p->>'reportId')::uuid;
  if not found then perform coffre.fail('Signalement introuvable.', 'NOT_FOUND'); end if;
  if r.priority < 3 then perform coffre.fail('La levée du masque est réservée aux signalements graves.', 'FORBIDDEN'); end if;
  if char_length(why) < 10 then perform coffre.fail('Motif obligatoire (10 caractères minimum).'); end if;
  select user_id into owner from coffre.record_owners where target_type = r.target_type and target_id = r.target_id;
  insert into coffre.audit_log (admin_id, action, detail)
  values (u, 'trace', jsonb_build_object('report', r.id, 'reason', why, 'found', owner is not null));
  if owner is null then return jsonb_build_object('found', false); end if;
  select chill_handle into hdl from public.profiles where user_id = owner;
  return jsonb_build_object('found', true, 'chill_handle', hdl);
end $$;

create or replace function public.bois_admin_profile_action(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid(); act text := p->>'action'; h text := lower(coalesce(p->>'handle',''));
begin
  perform coffre.assert_admin(u);
  if act = 'unsuspend' then
    update public.profiles set status = 'active', suspended_until = null where chill_handle = h;
  elsif act = 'ban' then
    update public.profiles set status = 'banned' where chill_handle = h;
  else perform coffre.fail('Action inconnue.'); end if;
  insert into coffre.audit_log (admin_id, action, detail) values (u, 'profile_' || act, jsonb_build_object('handle', h));
  return jsonb_build_object('ok', true);
end $$;
