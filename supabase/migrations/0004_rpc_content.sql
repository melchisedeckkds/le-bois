-- LE BOIS — 0004 : RPC publications, commentaires, réactions, sondages, signalements,
--                  recherche, favoris, abonnements, notifications

-- cartes « mes réactions / mes votes » pour une liste de posts
create or replace function coffre.my_maps(u uuid, ids uuid[])
returns jsonb language sql stable as $$
  select jsonb_build_object(
    'reactions', coalesce((select jsonb_object_agg(target_id, type) from coffre.reactions
                            where user_id = u and target_type = 'post' and target_id = any(ids)), '{}'),
    'votes', coalesce((select jsonb_object_agg(post_id, option_index) from coffre.poll_votes
                        where user_id = u and post_id = any(ids)), '{}'),
    'mine', coalesce((select jsonb_agg(target_id) from coffre.record_owners
                       where user_id = u and target_type = 'post' and target_id = any(ids)), '[]'));
$$;

create or replace function public.bois_list_feed(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.uid();
  flt text := coalesce(nullif(p->>'filter',''), 'pour-toi');
  lim int := least(greatest(coalesce((p->>'limit')::int, 20), 1), 40);
  off int := coalesce(nullif(p->>'cursor','')::int, 0);
  knd text := nullif(p->>'kind','');
  com text := nullif(p->>'community','');
  handles text[];
  rows jsonb; items jsonb; ids uuid[]; has_more boolean;
begin
  if flt not in ('pour-toi','abonnements','chaud') then flt := 'pour-toi'; end if;
  if flt = 'abonnements' then
    select array_agg(target_handle) into handles from coffre.follows where user_id = u;
    if handles is null then
      return jsonb_build_object('items','[]'::jsonb,'reactions','{}'::jsonb,'votes','{}'::jsonb,
                                'mine','[]'::jsonb,'nextCursor',null,'reason','no_follows');
    end if;
  end if;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.rn), '[]') into rows
  from (
    select po.*, row_number() over (order by
             case flt
               when 'chaud' then coffre.hot_score(po.reaction_total, po.comment_count, po.created_date)
               when 'abonnements' then 0
               else coffre.score(po.reaction_total, po.comment_count, po.share_count, po.created_date)
             end desc, po.created_date desc, po.id) as rn
      from public.posts po
     where po.status = 'visible'
       and (knd is null or po.kind = knd)
       and (com is null or po.community = com)
       and (flt <> 'abonnements' or po.author_handle = any(handles))
       and (flt <> 'chaud' or po.created_date > now() - interval '3 days')
     order by rn
     offset off limit lim + 1
  ) x;

  has_more := jsonb_array_length(rows) > lim;
  select coalesce(jsonb_agg(e - 'rn'), '[]') into items
    from (select e from jsonb_array_elements(rows) with ordinality t(e, n) where n <= lim order by n) q;
  ids := array(select (e->>'id')::uuid from jsonb_array_elements(items) e);
  return jsonb_build_object('items', items, 'nextCursor', case when has_more then (off + lim)::text end)
         || coffre.my_maps(u, ids);
end $$;

create or replace function public.bois_create_post(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.uid(); pr public.profiles; who jsonb; po public.posts;
  k text := p->>'kind';
  v_body text; opts jsonb := '[]'; uris text[] := '{}'; bytes int := 0; n int; o text;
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
  perform coffre.hit(u, 'post', 8, interval '1 hour', 'Tu publies très vite. Attends un peu avant le prochain post.');

  who := coffre.persona(pr, coalesce(p->>'identity', pr.identity_mode));
  insert into public.posts (kind, body, author_kind, author_handle, author_name, author_avatar, community,
                            media_uris, media_bytes, media_expires_at, poll_options, poll_multiple, poll_closes_at)
  values (k, v_body, who->>'kind', who->>'handle', who->>'name', who->>'avatar', coffre.cap(p->>'community', 80),
          uris, bytes, case when coalesce(array_length(uris,1),0) > 0 then now() + interval '30 days' end,
          opts, false, case when k = 'poll' then now() + interval '7 days' end)
  returning * into po;
  insert into coffre.record_owners (user_id, target_type, target_id) values (u, 'post', po.id);
  return to_jsonb(po);
end $$;

create or replace function public.bois_get_post(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid(); po public.posts; mine boolean; m jsonb;
begin
  select * into po from public.posts where id = (p->>'id')::uuid;
  if not found then perform coffre.fail('Publication introuvable.', 'NOT_FOUND'); end if;
  mine := exists (select 1 from coffre.record_owners where user_id = u and target_type = 'post' and target_id = po.id);
  if po.status <> 'visible' and not mine and not coffre.is_admin(u) then
    perform coffre.fail('Cette publication n’est plus disponible.', 'NOT_FOUND');
  end if;
  m := coffre.my_maps(u, array[po.id]);
  return jsonb_build_object('post', to_jsonb(po), 'mine', mine,
    'myVote', (m->'votes')->(po.id::text), 'myReaction', (m->'reactions')->(po.id::text));
end $$;

create or replace function public.bois_list_comments(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid(); pid uuid := (p->>'postId')::uuid;
begin
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(to_jsonb(c) order by c.created_date)
                         from (select * from public.comments where post_id = pid and status = 'visible'
                                order by created_date limit 300) c), '[]'),
    'reactions', coalesce((select jsonb_object_agg(r.target_id, r.type) from coffre.reactions r
                            where r.user_id = u and r.target_type = 'comment'
                              and r.target_id in (select id from public.comments where post_id = pid)), '{}'),
    'mine', coalesce((select jsonb_agg(o.target_id) from coffre.record_owners o
                       where o.user_id = u and o.target_type = 'comment'
                         and o.target_id in (select id from public.comments where post_id = pid)), '[]'));
end $$;

create or replace function public.bois_add_comment(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.uid(); pr public.profiles; who jsonb; po public.posts; par public.comments; c public.comments;
  v_body text := coffre.cap(p->>'body', 1000); d int := 0; pid uuid := (p->>'postId')::uuid;
  par_owner uuid; post_owner uuid;
begin
  pr := coffre.writable(u);
  if v_body = '' then perform coffre.fail('Écris un commentaire.', 'EMPTY'); end if;
  perform coffre.assert_clean(v_body);
  select * into po from public.posts where id = pid and status = 'visible';
  if not found then perform coffre.fail('Publication introuvable.', 'NOT_FOUND'); end if;
  if nullif(p->>'parentId','') is not null then
    select * into par from public.comments where id = (p->>'parentId')::uuid and post_id = pid and status = 'visible';
    if not found then perform coffre.fail('Commentaire parent introuvable.', 'NOT_FOUND'); end if;
    if par.depth >= 3 then perform coffre.fail('Profondeur maximale atteinte : réponds plus haut.', 'DEPTH_EXCEEDED'); end if;
    d := par.depth + 1;
  end if;
  perform coffre.hit(u, 'comment', 30, interval '1 hour', 'Tu commentes très vite. Respire un instant.');
  who := coffre.persona(pr, coalesce(p->>'identity', pr.identity_mode));
  insert into public.comments (post_id, parent_id, depth, body, author_kind, author_handle, author_name, author_avatar)
  values (pid, par.id, d, v_body, who->>'kind', who->>'handle', who->>'name', who->>'avatar')
  returning * into c;
  insert into coffre.record_owners (user_id, target_type, target_id) values (u, 'comment', c.id);
  update public.posts set comment_count = comment_count + 1 where id = pid;

  if par.id is not null then
    select user_id into par_owner from coffre.record_owners where target_type = 'comment' and target_id = par.id;
    if par_owner is not null and par_owner <> u then
      perform coffre.notify(par_owner, par.author_kind, 'reply', 'Quelqu’un a répondu à ton commentaire.', '/p/' || pid);
    end if;
  end if;
  select user_id into post_owner from coffre.record_owners where target_type = 'post' and target_id = pid;
  if post_owner is not null and post_owner <> u and post_owner is distinct from par_owner then
    perform coffre.notify(post_owner, po.author_kind, 'comment', 'Nouveau commentaire sur ta publication.', '/p/' || pid);
  end if;
  return to_jsonb(c);
end $$;

create or replace function public.bois_react(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.uid(); tt text := p->>'targetType'; tid uuid := (p->>'targetId')::uuid; ty text := p->>'type';
  ex coffre.reactions; mine text := null; total int; owner uuid; akind text;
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
    insert into coffre.reactions (user_id, target_type, target_id, type) values (u, tt, tid, ty);
    mine := ty;
    if tt = 'post' then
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

create or replace function public.bois_vote_poll(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid(); po public.posts; idx int := (p->>'optionIndex')::int; opts jsonb;
begin
  perform coffre.writable(u);
  select * into po from public.posts where id = (p->>'postId')::uuid and status = 'visible' for update;
  if not found then perform coffre.fail('Publication introuvable.', 'NOT_FOUND'); end if;
  if po.kind <> 'poll' then perform coffre.fail('Ce n’est pas un sondage.', 'NOT_POLL'); end if;
  if po.poll_closes_at is not null and po.poll_closes_at < now() then
    perform coffre.fail('Ce sondage est terminé.', 'CLOSED');
  end if;
  if idx is null or idx < 0 or idx >= jsonb_array_length(po.poll_options) then
    perform coffre.fail('Option inconnue.');
  end if;
  begin
    insert into coffre.poll_votes (user_id, post_id, option_index) values (u, po.id, idx);
  exception when unique_violation then
    perform coffre.fail('Tu as déjà voté à ce sondage.', 'ALREADY_VOTED');
  end;
  select jsonb_agg(case when t.i - 1 = idx
                        then jsonb_set(t.e, '{count}', to_jsonb(coalesce((t.e->>'count')::int, 0) + 1))
                        else t.e end order by t.i)
    into opts from jsonb_array_elements(po.poll_options) with ordinality t(e, i);
  update public.posts set poll_options = opts where id = po.id;
  return jsonb_build_object('options', opts);
end $$;

create or replace function public.bois_share_post(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.uid(); pr public.profiles; who jsonb; src public.posts; np public.posts;
  cm text := coffre.cap(p->>'comment', 400);
begin
  pr := coffre.writable(u);
  select * into src from public.posts where id = (p->>'postId')::uuid;
  if not found or src.status <> 'visible' then
    perform coffre.fail('Cette publication n’est plus disponible.', 'NOT_SHAREABLE');
  end if;
  perform coffre.assert_clean(cm);
  perform coffre.hit(u, 'post', 8, interval '1 hour', 'Tu publies très vite. Attends un peu avant le prochain post.');
  who := coffre.persona(pr, coalesce(p->>'identity', pr.identity_mode));
  insert into public.posts (kind, body, author_kind, author_handle, author_name, author_avatar, community, shared_from)
  values ('share', cm, who->>'kind', who->>'handle', who->>'name', who->>'avatar', src.community,
          jsonb_build_object('id', src.id, 'kind', src.kind, 'body', left(src.body, 600),
                             'author_handle', src.author_handle, 'author_kind', src.author_kind,
                             'author_avatar', src.author_avatar, 'media_uris', to_jsonb(src.media_uris)))
  returning * into np;
  insert into coffre.record_owners (user_id, target_type, target_id) values (u, 'post', np.id);
  update public.posts set share_count = share_count + 1 where id = src.id;
  return to_jsonb(np);
end $$;

create or replace function public.bois_delete_post(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid(); pid uuid := (p->>'postId')::uuid;
begin
  if not exists (select 1 from coffre.record_owners where user_id = u and target_type = 'post' and target_id = pid) then
    perform coffre.fail('Tu ne peux supprimer que tes propres publications.', 'FORBIDDEN');
  end if;
  delete from public.posts where id = pid;
  delete from coffre.record_owners where target_type = 'post' and target_id = pid;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.bois_report(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.uid(); tt text := p->>'targetType'; tid uuid := (p->>'targetId')::uuid; rs text := p->>'reason';
  lbl text; hdl text; prio int; rid uuid; cnt int; threshold int;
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
  perform coffre.hit(u, 'report', 30, interval '1 day', 'Trop de signalements aujourd’hui.');
  prio := case when rs in ('menaces','mineur','contenu_intime','doxxing') then 3 else 1 end;
  insert into public.reports (target_type, target_id, target_label, target_handle, reason, details, priority)
  values (tt, tid, coalesce(lbl, ''), hdl, rs, coffre.cap(p->>'details', 500), prio)
  returning id into rid;
  insert into coffre.report_reporters (report_id, user_id) values (rid, u);
  -- masquage automatique : 3 signalements distincts (1 seul pour mineur / contenu intime)
  threshold := case when rs in ('mineur','contenu_intime') then 1 else 3 end;
  if tt = 'post' then
    update public.posts set report_count = report_count + 1 where id = tid returning report_count into cnt;
    if cnt >= threshold then update public.posts set status = 'auto_hidden' where id = tid and status = 'visible'; end if;
  elsif tt = 'comment' then
    update public.comments set report_count = report_count + 1 where id = tid returning report_count into cnt;
    if cnt >= threshold then update public.comments set status = 'auto_hidden' where id = tid and status = 'visible'; end if;
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.bois_search(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.uid();
  q text := coffre.cap(p->>'q', 80);
  pat text;
begin
  if char_length(q) < 2 then return jsonb_build_object('posts','[]'::jsonb,'groups','[]'::jsonb); end if;
  pat := '%' || replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return jsonb_build_object(
    'posts', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_date desc) from (
        select * from public.posts where status = 'visible'
           and (body ilike pat or author_handle ilike pat or community ilike pat)
         order by created_date desc limit 30) x), '[]'),
    'groups', coalesce((select jsonb_agg(to_jsonb(g) || jsonb_build_object('membership', m.status)
                                         order by g.member_count desc) from (
        select * from public.groups where status = 'active' and name ilike pat
         order by member_count desc limit 20) g
        left join coffre.group_members m on m.group_id = g.id and m.user_id = u
        where g.access <> 'private' or m.status = 'active'), '[]'));
end $$;

create or replace function public.bois_list_mine()
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid(); items jsonb; ids uuid[];
begin
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_date desc), '[]') into items from (
    select po.* from public.posts po join coffre.record_owners o
      on o.target_type = 'post' and o.target_id = po.id and o.user_id = u
     where po.status <> 'removed' order by po.created_date desc limit 100) x;
  ids := array(select (e->>'id')::uuid from jsonb_array_elements(items) e);
  return jsonb_build_object('items', items) || coffre.my_maps(u, ids);
end $$;

-- ───────────── favoris / abonnements ─────────────

create or replace function public.bois_toggle_favorite(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.uid(); tt text := coalesce(p->>'targetType', 'post'); tid uuid := (p->>'targetId')::uuid;
  lbl text; sub text; kd text;
begin
  if tt not in ('post','comment') then perform coffre.fail('Cible inconnue.'); end if;
  if exists (select 1 from coffre.favorites where user_id = u and target_type = tt and target_id = tid) then
    delete from coffre.favorites where user_id = u and target_type = tt and target_id = tid;
    return jsonb_build_object('favorite', false);
  end if;
  if tt = 'post' then
    select coalesce(nullif(left(body, 140), ''), '(média)'), author_handle, kind into lbl, sub, kd
      from public.posts where id = tid and status = 'visible';
  else
    select left(body, 140), author_handle, 'comment' into lbl, sub, kd
      from public.comments where id = tid and status = 'visible';
  end if;
  if sub is null then perform coffre.fail('Contenu introuvable.', 'NOT_FOUND'); end if;
  insert into coffre.favorites (user_id, target_type, target_id, label, sublabel, kind, author_handle)
  values (u, tt, tid, lbl, sub, kd, sub);
  return jsonb_build_object('favorite', true);
end $$;

create or replace function public.bois_list_favorites()
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid();
begin
  return jsonb_build_object('items', coalesce((select jsonb_agg(jsonb_build_object(
      'id', f.id, 'target_type', f.target_type, 'target_id', f.target_id, 'label', f.label,
      'sublabel', f.sublabel, 'kind', f.kind, 'created_date', f.created_date) order by f.created_date desc)
    from coffre.favorites f where f.user_id = u), '[]'));
end $$;

create or replace function public.bois_toggle_follow(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid(); h text := lower(regexp_replace(btrim(coalesce(p->>'handle','')), '^@+', ''));
        t public.profiles;
begin
  select * into t from public.profiles where chill_handle = h and status <> 'deleted';
  if not found then perform coffre.fail('Seules les identités Chill peuvent être suivies.', 'NOT_FOUND'); end if;
  if t.user_id = u then perform coffre.fail('Tu ne peux pas te suivre toi-même.', 'SELF'); end if;
  if exists (select 1 from coffre.follows where user_id = u and target_handle = h) then
    delete from coffre.follows where user_id = u and target_handle = h;
    return jsonb_build_object('following', false);
  end if;
  perform coffre.hit(u, 'follow', 100, interval '1 day', 'Trop d’abonnements aujourd’hui.');
  insert into coffre.follows (user_id, target_handle, target_name, target_avatar)
  values (u, h, coalesce(nullif(t.display_name, ''), h), t.avatar_url);
  return jsonb_build_object('following', true);
end $$;

create or replace function public.bois_list_follows()
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid();
begin
  return jsonb_build_object('items', coalesce((select jsonb_agg(jsonb_build_object(
      'handle', target_handle, 'name', target_name, 'avatar', target_avatar) order by created_date desc)
    from coffre.follows where user_id = u), '[]'));
end $$;

create or replace function public.bois_counts()
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid();
begin
  return jsonb_build_object(
    'favorites', (select count(*) from coffre.favorites where user_id = u),
    'follows', (select count(*) from coffre.follows where user_id = u));
end $$;

-- ───────────── notifications (filtrées par identité active) ─────────────

create or replace function coffre.notif_mode(u uuid) returns text
language sql stable as $$ select coalesce((select identity_mode from public.profiles where user_id = u), 'chill') $$;

create or replace function public.bois_list_notifications()
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid(); m text := coffre.notif_mode(u);
begin
  return jsonb_build_object('items', coalesce((select jsonb_agg(to_jsonb(n) - 'user_id' order by n.created_date desc)
    from (select * from coffre.notifications where user_id = u and persona_kind in ('system', m)
           order by created_date desc limit 60) n), '[]'));
end $$;

create or replace function public.bois_unread_count()
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid(); m text := coffre.notif_mode(u);
begin
  return jsonb_build_object('count', (select count(*) from coffre.notifications
    where user_id = u and not read and persona_kind in ('system', m)));
end $$;

create or replace function public.bois_mark_read(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid(); m text := coffre.notif_mode(u);
begin
  if nullif(p->>'id', '') is not null then
    update coffre.notifications set read = true where user_id = u and id = (p->>'id')::uuid;
  else
    update coffre.notifications set read = true where user_id = u and not read and persona_kind in ('system', m);
  end if;
  return jsonb_build_object('ok', true);
end $$;
