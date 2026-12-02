-- LE BOIS — 0005 : RPC coins (groupes) et messagerie

create or replace function coffre.is_group_mod(gid uuid, u uuid) returns boolean
language sql stable as $$
  select exists (select 1 from coffre.group_members
                  where group_id = gid and user_id = u and status = 'active' and role in ('admin','moderator'))
$$;

create or replace function public.bois_create_group(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.uid(); pr public.profiles; who jsonb; g public.groups; c public.conversations;
  v_name text := coffre.cap(p->>'name', 50); v_desc text := coffre.cap(p->>'description', 400);
  v_rules text := coffre.cap(p->>'rules', 600); acc text := p->>'access';
begin
  pr := coffre.writable(u);
  if char_length(v_name) < 3 then perform coffre.fail('Le nom du coin doit faire au moins 3 caractères.'); end if;
  if acc not in ('public','private','restricted') then perform coffre.fail('Type d’accès inconnu.'); end if;
  perform coffre.assert_clean(v_name || ' ' || v_desc || ' ' || v_rules);
  perform coffre.hit(u, 'group', 5, interval '1 day', 'Tu as déjà ouvert 5 coins aujourd’hui.');
  who := coffre.persona(pr, coalesce(p->>'identity', pr.identity_mode));
  insert into public.groups (name, description, category, access, rules, creator_handle)
  values (v_name, v_desc, coalesce(nullif(coffre.cap(p->>'category', 40), ''), 'Campus'), acc, v_rules, who->>'handle')
  returning * into g;
  insert into public.conversations (kind, group_id, title, last_preview)
  values ('group', g.id, g.name, 'Le coin vient d’être ouvert.') returning * into c;
  update public.groups set conversation_id = c.id where id = g.id;
  insert into coffre.group_members (group_id, user_id, role, status, handle, persona_kind, avatar)
  values (g.id, u, 'admin', 'active', who->>'handle', who->>'kind', who->>'avatar');
  insert into coffre.group_secrets (group_id, invite_code) values (g.id, substr(md5(random()::text || clock_timestamp()::text), 1, 10));
  insert into coffre.record_owners (user_id, target_type, target_id) values (u, 'group', g.id);
  return jsonb_build_object('groupId', g.id, 'conversationId', c.id);
end $$;

create or replace function public.bois_join_group(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.uid(); pr public.profiles; who jsonb; g public.groups; m coffre.group_members;
  st text; code text := nullif(btrim(coalesce(p->>'code', '')), '');
begin
  pr := coffre.writable(u);
  select * into g from public.groups where id = (p->>'groupId')::uuid and status = 'active';
  if not found then perform coffre.fail('Ce coin n’existe plus.', 'NOT_FOUND'); end if;
  select * into m from coffre.group_members where group_id = g.id and user_id = u;
  if found and m.status = 'banned' then perform coffre.fail('Tu ne peux pas rejoindre ce coin.', 'FORBIDDEN'); end if;
  if found and m.status in ('active','pending') then return jsonb_build_object('status', m.status); end if;

  if g.access = 'public' then st := 'active';
  elsif g.access = 'restricted' then st := 'pending';
  else
    if code is null or not exists (select 1 from coffre.group_secrets where group_id = g.id and invite_code = code) then
      perform coffre.fail('Ce coin est privé : il faut une invitation.', 'FORBIDDEN');
    end if;
    st := 'active';
  end if;
  -- une invitation valable ouvre aussi un coin « sur demande »
  if g.access = 'restricted' and code is not null
     and exists (select 1 from coffre.group_secrets where group_id = g.id and invite_code = code) then
    st := 'active';
  end if;

  perform coffre.hit(u, 'join', 30, interval '1 day', 'Trop de demandes aujourd’hui.');
  who := coffre.persona(pr, coalesce(p->>'identity', 'chill'));
  insert into coffre.group_members (group_id, user_id, role, status, handle, persona_kind, avatar, joined_at)
  values (g.id, u, 'member', st, who->>'handle', who->>'kind', who->>'avatar', now())
  on conflict (group_id, user_id) do update
    set status = excluded.status, role = 'member', handle = excluded.handle,
        persona_kind = excluded.persona_kind, avatar = excluded.avatar, joined_at = now();
  if st = 'active' then
    update public.groups set member_count = member_count + 1 where id = g.id;
  else
    -- prévenir les admins du coin
    insert into coffre.notifications (user_id, persona_kind, type, text, link)
    select user_id, persona_kind, 'join_request', 'Une demande d’accès attend ta réponse dans « ' || g.name || ' ».', '/coins/' || g.id
      from coffre.group_members where group_id = g.id and role = 'admin' and status = 'active';
  end if;
  return jsonb_build_object('status', st);
end $$;

create or replace function public.bois_leave_group(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid(); gid uuid := (p->>'groupId')::uuid; m coffre.group_members; nxt uuid;
begin
  select * into m from coffre.group_members where group_id = gid and user_id = u;
  if not found then return jsonb_build_object('ok', true); end if;
  if m.status = 'banned' then return jsonb_build_object('ok', true); end if;
  delete from coffre.group_members where group_id = gid and user_id = u;
  if m.status = 'active' then
    update public.groups set member_count = greatest(0, member_count - 1) where id = gid;
    if m.role = 'admin' and not exists
       (select 1 from coffre.group_members where group_id = gid and role = 'admin' and status = 'active') then
      select user_id into nxt from coffre.group_members
       where group_id = gid and status = 'active' order by (role = 'moderator') desc, joined_at limit 1;
      if nxt is null then update public.groups set status = 'removed' where id = gid;
      else update coffre.group_members set role = 'admin' where group_id = gid and user_id = nxt; end if;
    end if;
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.bois_group_room(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.uid(); g public.groups; m coffre.group_members; adm boolean := coffre.is_admin(u);
  members jsonb; msgs jsonb; pend jsonb := '[]'; code text; mod boolean; is_m boolean;
begin
  select * into g from public.groups where id = (p->>'groupId')::uuid;
  if not found or (g.status <> 'active' and not adm) then
    perform coffre.fail('Ce coin n’existe pas.', 'NOT_FOUND');
  end if;
  select * into m from coffre.group_members where group_id = g.id and user_id = u;
  is_m := found;
  if g.access = 'private' and (not is_m or m.status <> 'active') and not adm then
    -- coin privé : on ne révèle que l'existence (pour saisir un code d'invitation)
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
  if is_m and m.status = 'active' then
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

create or replace function public.bois_list_coins()
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid(); mine jsonb; disc jsonb; dms jsonb;
begin
  select coalesce(jsonb_agg(to_jsonb(g) || jsonb_build_object('membership', m.status, 'role', m.role)
                            order by g.created_date desc), '[]')
    into mine from public.groups g join coffre.group_members m on m.group_id = g.id and m.user_id = u
   where m.status in ('active','pending') and g.status = 'active';
  select coalesce(jsonb_agg(to_jsonb(g) order by g.member_count desc), '[]') into disc from (
    select * from public.groups g where g.status = 'active' and g.access in ('public','restricted')
       and not exists (select 1 from coffre.group_members m where m.group_id = g.id and m.user_id = u
                          and m.status in ('active','pending','banned'))
     order by member_count desc limit 40) g;
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'kind', 'direct', 'title', o.handle, 'last_preview', c.last_preview, 'last_at', c.last_at,
      'status', me.status, 'incoming', (me.status = 'pending')) order by c.last_at desc), '[]')
    into dms
    from coffre.conversation_members me
    join public.conversations c on c.id = me.conversation_id and c.kind = 'direct'
    join coffre.conversation_members o on o.conversation_id = c.id and o.user_id <> me.user_id
   where me.user_id = u and me.status in ('active','pending');
  return jsonb_build_object('myGroups', mine, 'discover', disc, 'conversations', dms);
end $$;

create or replace function public.bois_group_moderate(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.uid(); gid uuid := (p->>'groupId')::uuid; act text := p->>'action';
  me coffre.group_members; t coffre.group_members; g public.groups;
begin
  select * into me from coffre.group_members where group_id = gid and user_id = u and status = 'active';
  if not found or me.role not in ('admin','moderator') then
    perform coffre.fail('Réservé aux responsables du coin.', 'FORBIDDEN');
  end if;
  select * into g from public.groups where id = gid;
  select * into t from coffre.group_members where group_id = gid and handle = coalesce(p->>'handle','')
    and status in ('pending','active') limit 1;
  if not found then perform coffre.fail('Membre introuvable.', 'NOT_FOUND'); end if;
  if t.user_id = u then perform coffre.fail('Action impossible sur toi-même.'); end if;
  if act in ('promote','demote') and me.role <> 'admin' then perform coffre.fail('Réservé à l’admin du coin.', 'FORBIDDEN'); end if;
  if t.role = 'admin' or (t.role = 'moderator' and me.role <> 'admin') then
    perform coffre.fail('Tu ne peux pas agir sur ce responsable.', 'FORBIDDEN');
  end if;

  if act = 'approve' then
    if t.status <> 'pending' then perform coffre.fail('Cette demande est déjà traitée.'); end if;
    update coffre.group_members set status = 'active', joined_at = now() where group_id = gid and user_id = t.user_id;
    update public.groups set member_count = member_count + 1 where id = gid;
    perform coffre.notify(t.user_id, t.persona_kind, 'join_accepted', 'Ta demande pour « ' || g.name || ' » a été acceptée.', '/coins/' || gid);
  elsif act = 'reject' then
    delete from coffre.group_members where group_id = gid and user_id = t.user_id and status = 'pending';
    perform coffre.notify(t.user_id, t.persona_kind, 'join_rejected', 'Ta demande pour « ' || g.name || ' » n’a pas été retenue.', '/coins');
  elsif act in ('kick','ban') then
    if t.status = 'active' then update public.groups set member_count = greatest(0, member_count - 1) where id = gid; end if;
    if act = 'ban' then
      update coffre.group_members set status = 'banned', role = 'member' where group_id = gid and user_id = t.user_id;
    else
      delete from coffre.group_members where group_id = gid and user_id = t.user_id;
    end if;
    perform coffre.notify(t.user_id, t.persona_kind, 'group_removed', 'Tu ne fais plus partie de « ' || g.name || ' ».', '/coins');
  elsif act = 'promote' then
    update coffre.group_members set role = 'moderator' where group_id = gid and user_id = t.user_id and status = 'active';
  elsif act = 'demote' then
    update coffre.group_members set role = 'member' where group_id = gid and user_id = t.user_id and status = 'active';
  else
    perform coffre.fail('Action inconnue.');
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.bois_group_update(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.uid(); gid uuid := (p->>'groupId')::uuid;
  v_desc text := coffre.cap(p->>'description', 400); v_rules text := coffre.cap(p->>'rules', 600);
  pol text := coalesce(p->>'archivePolicy', 'full');
begin
  if not exists (select 1 from coffre.group_members where group_id = gid and user_id = u and status = 'active' and role = 'admin') then
    perform coffre.fail('Réservé à l’admin du coin.', 'FORBIDDEN');
  end if;
  if pol not in ('full','since_join') then perform coffre.fail('Politique d’archive inconnue.'); end if;
  perform coffre.assert_clean(v_desc || ' ' || v_rules);
  update public.groups set description = v_desc, rules = v_rules, archive_policy = pol where id = gid;
  return jsonb_build_object('ok', true);
end $$;

-- ───────────── messages de coin ─────────────

create or replace function public.bois_send_group_message(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.uid(); pr public.profiles; who jsonb; g public.groups; ms public.messages;
  v_body text := coffre.cap(p->>'body', 1000);
begin
  pr := coffre.writable(u);
  select * into g from public.groups where id = (p->>'groupId')::uuid and status = 'active';
  if not found or not exists (select 1 from coffre.group_members where group_id = g.id and user_id = u and status = 'active') then
    perform coffre.fail('Tu n’es pas membre de ce coin.', 'NOT_MEMBER');
  end if;
  if v_body = '' then perform coffre.fail('Écris un message.', 'EMPTY'); end if;
  perform coffre.assert_clean(v_body);
  perform coffre.hit(u, 'msg', 40, interval '1 minute', 'Tu écris très vite. Respire un instant.');
  who := coffre.persona(pr, coalesce(p->>'identity', pr.identity_mode));
  insert into public.messages (conversation_id, body, author_kind, author_handle, author_avatar)
  values (g.conversation_id, v_body, who->>'kind', who->>'handle', who->>'avatar') returning * into ms;
  insert into coffre.record_owners (user_id, target_type, target_id) values (u, 'message', ms.id);
  update public.conversations set last_preview = left(v_body, 90), last_at = now() where id = g.conversation_id;
  return to_jsonb(ms) || jsonb_build_object('mine', true);
end $$;

-- ───────────── messages directs (Chill ↔ Chill, avec demande d'accès) ─────────────

create or replace function public.bois_start_direct(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.uid(); pr public.profiles; t public.profiles; c public.conversations; cid uuid;
  h text := lower(regexp_replace(btrim(coalesce(p->>'handle','')), '^@+', ''));
begin
  pr := coffre.writable(u);
  select * into t from public.profiles where chill_handle = h and status in ('active','suspended');
  if not found then perform coffre.fail('Aucune identité Chill ne porte ce nom.', 'NOT_FOUND'); end if;
  if t.user_id = u then perform coffre.fail('Tu ne peux pas t’écrire à toi-même.', 'SELF'); end if;
  select a.conversation_id into cid from coffre.conversation_members a
    join coffre.conversation_members b on b.conversation_id = a.conversation_id and b.user_id = t.user_id
    join public.conversations cv on cv.id = a.conversation_id and cv.kind = 'direct'
   where a.user_id = u limit 1;
  if cid is not null then
    if exists (select 1 from coffre.conversation_members where conversation_id = cid and user_id = t.user_id and status = 'blocked') then
      perform coffre.fail('Impossible d’écrire à cette personne.', 'FORBIDDEN');
    end if;
    update coffre.conversation_members set status = 'active' where conversation_id = cid and user_id = u and status = 'declined';
    return jsonb_build_object('conversationId', cid);
  end if;
  perform coffre.hit(u, 'dm_start', 10, interval '1 day', 'Tu as déjà lancé 10 conversations aujourd’hui.');
  insert into public.conversations (kind, title) values ('direct', '') returning * into c;
  insert into coffre.conversation_members (conversation_id, user_id, handle, persona_kind, status)
  values (c.id, u, pr.chill_handle, 'chill', 'active'), (c.id, t.user_id, t.chill_handle, 'chill', 'pending');
  return jsonb_build_object('conversationId', c.id);
end $$;

create or replace function public.bois_get_conversation(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.uid(); cid uuid := (p->>'conversationId')::uuid;
  me coffre.conversation_members; o coffre.conversation_members; msgs jsonb;
begin
  select * into me from coffre.conversation_members where conversation_id = cid and user_id = u;
  if not found then perform coffre.fail('Cette conversation ne t’appartient pas.', 'FORBIDDEN'); end if;
  select * into o from coffre.conversation_members where conversation_id = cid and user_id <> u limit 1;
  select coalesce(jsonb_agg(to_jsonb(y) order by y.created_date), '[]') into msgs from (
    select ms.id, ms.body, ms.kind, ms.author_kind, ms.author_handle, ms.author_avatar, ms.created_date,
           (ow.user_id is not null) as mine
      from public.messages ms
      left join coffre.record_owners ow on ow.target_type = 'message' and ow.target_id = ms.id and ow.user_id = u
     where ms.conversation_id = cid and not ms.deleted
     order by ms.created_date desc limit 100) y;
  return jsonb_build_object('conversation', jsonb_build_object('id', cid, 'title', o.handle),
    'myStatus', me.status,
    'otherStatus', case when o.status = 'blocked' then 'active' else o.status end,
    'messages', msgs);
end $$;

create or replace function public.bois_send_direct(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.uid(); pr public.profiles; cid uuid := (p->>'conversationId')::uuid;
  me coffre.conversation_members; o coffre.conversation_members; ms public.messages; mine_count int;
  v_body text := coffre.cap(p->>'body', 1000);
begin
  pr := coffre.writable(u);
  select * into me from coffre.conversation_members where conversation_id = cid and user_id = u;
  if not found then perform coffre.fail('Conversation introuvable.', 'FORBIDDEN'); end if;
  select * into o from coffre.conversation_members where conversation_id = cid and user_id <> u limit 1;
  if me.status = 'blocked' then perform coffre.fail('Tu as bloqué cette personne. Débloque-la pour écrire.', 'BLOCKED'); end if;
  if me.status = 'pending' then perform coffre.fail('Accepte d’abord la demande pour répondre.', 'PENDING'); end if;
  if o.status in ('blocked','declined') then perform coffre.fail('Impossible d’écrire à cette personne.', 'FORBIDDEN'); end if;
  if v_body = '' then perform coffre.fail('Écris un message.', 'EMPTY'); end if;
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
  insert into public.messages (conversation_id, body, author_kind, author_handle, author_avatar)
  values (cid, v_body, 'chill', pr.chill_handle, pr.avatar_url) returning * into ms;
  insert into coffre.record_owners (user_id, target_type, target_id) values (u, 'message', ms.id);
  update public.conversations set last_preview = left(v_body, 90), last_at = now() where id = cid;
  perform coffre.notify(o.user_id, 'chill', 'dm', 'Nouveau message de @' || pr.chill_handle || '.', '/coins/messages/' || cid);
  return to_jsonb(ms) || jsonb_build_object('mine', true);
end $$;

create or replace function public.bois_respond_direct(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.uid(); cid uuid := (p->>'conversationId')::uuid; act text := p->>'action';
  me coffre.conversation_members; o coffre.conversation_members;
begin
  select * into me from coffre.conversation_members where conversation_id = cid and user_id = u;
  if not found then perform coffre.fail('Conversation introuvable.', 'FORBIDDEN'); end if;
  select * into o from coffre.conversation_members where conversation_id = cid and user_id <> u limit 1;
  if act = 'accept' and me.status = 'pending' then
    update coffre.conversation_members set status = 'active' where conversation_id = cid and user_id = u;
    perform coffre.notify(o.user_id, 'chill', 'dm_accepted', '@' || me.handle || ' a accepté ta conversation.', '/coins/messages/' || cid);
  elsif act = 'decline' and me.status = 'pending' then
    update coffre.conversation_members set status = 'declined' where conversation_id = cid and user_id = u;
  elsif act = 'block' then
    update coffre.conversation_members set status = 'blocked' where conversation_id = cid and user_id = u;
  elsif act = 'unblock' and me.status = 'blocked' then
    update coffre.conversation_members set status = 'active' where conversation_id = cid and user_id = u;
  else
    perform coffre.fail('Action impossible.');
  end if;
  return jsonb_build_object('ok', true);
end $$;
