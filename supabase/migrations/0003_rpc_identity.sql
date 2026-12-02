-- LE BOIS — 0003 : RPC identité (profil Chill, masque Mesquin, préférences, RGPD)
-- Convention : toutes les fonctions publiques s'appellent public.bois_*(p jsonb) → jsonb,
-- sont SECURITY DEFINER, et ne se fient qu'à auth.uid() (jamais à un identifiant fourni).

create or replace function coffre.identity_payload(u uuid, pr public.profiles, a coffre.alias_state)
returns jsonb language plpgsql stable as $$
declare hist jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('id', h.id, 'alias', h.alias, 'avatar', h.avatar,
                                               'retired', h.retired, 'created_date', h.created_date)
                            order by h.created_date desc), '[]')
    into hist
    from (select * from coffre.aliases where user_id = u order by created_date desc limit 40) h;
  return jsonb_build_object(
    'profile', (to_jsonb(pr) - 'user_id')
               || jsonb_build_object('mesquin_alias', a.alias, 'mesquin_avatar', a.avatar, 'rotations', a.rotations),
    'history', hist,
    'isAdmin', coffre.is_admin(u));
end $$;

create or replace function public.bois_whoami()
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid();
begin
  return jsonb_build_object('id', u, 'role', case when coffre.is_admin(u) then 'admin' else 'user' end);
end $$;

create or replace function public.bois_bootstrap(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid(); pr public.profiles; a coffre.alias_state;
begin
  select * into pr from public.profiles where user_id = u;
  if not found then
    return jsonb_build_object('profile', null, 'history', '[]'::jsonb, 'isAdmin', coffre.is_admin(u));
  end if;
  a := coffre.ensure_alias(u, coalesce(p->>'marker', ''));
  return coffre.identity_payload(u, pr, a);
end $$;

create or replace function public.bois_onboarding(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.uid(); pr public.profiles; a coffre.alias_state;
  h text := lower(regexp_replace(btrim(coalesce(p->>'handle','')), '^@+', ''));
  dn text := coffre.cap(p->>'displayName', 40);
  byear int;
  bio text := coffre.cap(p->>'bio', 160);
  av text := coffre.cap(p->>'avatarUrl', 500);
begin
  select * into pr from public.profiles where user_id = u;
  if found then
    a := coffre.ensure_alias(u, coalesce(p->>'marker',''));
    return coffre.identity_payload(u, pr, a);
  end if;
  if h !~ '^[a-z0-9_]{3,20}$' then
    perform coffre.fail('Identifiant invalide : 3 à 20 lettres, chiffres ou tirets bas.');
  end if;
  if char_length(dn) < 2 then perform coffre.fail('Le nom affiché doit faire au moins 2 caractères.'); end if;
  begin byear := (p->>'birthYear')::int; exception when others then byear := null; end;
  if byear is null or byear < 1900 or byear > extract(year from now())::int then
    perform coffre.fail('Année de naissance invalide.');
  end if;
  if extract(year from now())::int - byear < 18 then
    perform coffre.fail('Il faut avoir 18 ans ou plus pour entrer dans le bois.', 'MINOR');
  end if;
  if av <> '' and av !~* '^https://' then perform coffre.fail('La photo doit être une adresse https://'); end if;
  perform coffre.assert_clean(dn || ' ' || bio);
  if exists (select 1 from public.profiles where chill_handle = h) then
    perform coffre.fail('Ce nom d’utilisateur est déjà pris.', 'HANDLE_TAKEN');
  end if;
  begin
    insert into public.profiles (user_id, chill_handle, display_name, bio, avatar_url, birth_year,
                                 adult_confirmed, consent_version, community, city)
    values (u, h, dn, bio, av, byear, true, 'v1', coffre.cap(p->>'community', 80),
            coalesce(nullif(coffre.cap(p->>'city', 60), ''), 'Yaoundé'))
    returning * into pr;
  exception when unique_violation then
    perform coffre.fail('Ce nom d’utilisateur est déjà pris.', 'HANDLE_TAKEN');
  end;
  a := coffre.ensure_alias(u, coalesce(p->>'marker', ''));
  perform coffre.notify(u, 'chill', 'welcome',
    'Bienvenue dans le bois. Ton pseudo Mesquin a été créé pour cette session.', '/moi/mesquin');
  return coffre.identity_payload(u, pr, a);
end $$;

create or replace function public.bois_switch_identity(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid(); m text := p->>'mode';
begin
  if m not in ('chill','mesquin') then perform coffre.fail('Identité inconnue.'); end if;
  perform coffre.writable(u);
  update public.profiles set identity_mode = m where user_id = u;
  return jsonb_build_object('mode', m);
end $$;

create or replace function public.bois_rotate_alias()
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid(); a coffre.alias_state;
begin
  perform coffre.writable(u);
  -- 5 renouvellements MANUELS par 24 h (les changements de session ne comptent pas)
  perform coffre.hit(u, 'rotate', 5, interval '24 hours',
                     'Tu as déjà renouvelé 5 fois aujourd’hui. Réessaie demain.');
  a := coffre.new_alias(u, null, true);
  return jsonb_build_object('alias', a.alias, 'avatar', a.avatar);
end $$;

create or replace function public.bois_update_chill(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.uid();
  dn text := coffre.cap(p->>'displayName', 40);
  v_bio text := coffre.cap(p->>'bio', 180);
  av text := coffre.cap(p->>'avatarUrl', 500);
begin
  perform coffre.writable(u);
  if char_length(dn) < 1 then perform coffre.fail('Le nom affiché est obligatoire.'); end if;
  if av <> '' and av !~* '^https://' then perform coffre.fail('La photo doit être une adresse https://'); end if;
  perform coffre.assert_clean(dn || ' ' || v_bio);
  update public.profiles
     set display_name = dn, bio = v_bio, avatar_url = av,
         community = coffre.cap(p->>'community', 80), city = coffre.cap(p->>'city', 60)
   where user_id = u;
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
  return jsonb_build_object('ok', true);
end $$;

-- ───────────── RGPD : export et suppression ─────────────

create or replace function public.bois_export()
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid(); pr public.profiles; out jsonb;
begin
  select * into pr from public.profiles where user_id = u;
  select jsonb_build_object(
    'exported_at', now(),
    'profil', case when pr.id is null then null else jsonb_build_object(
        'chill_handle', pr.chill_handle, 'display_name', pr.display_name, 'bio', pr.bio,
        'community', pr.community, 'city', pr.city, 'birth_year', pr.birth_year,
        'consent_version', pr.consent_version) end,
    'publications', coalesce((select jsonb_agg(jsonb_build_object('kind', x.kind, 'body', x.body,
        'identite', x.author_kind, 'pseudo', x.author_handle, 'date', x.created_date) order by x.created_date)
        from public.posts x join coffre.record_owners o on o.target_type = 'post' and o.target_id = x.id
        where o.user_id = u), '[]'),
    'commentaires', coalesce((select jsonb_agg(jsonb_build_object('body', x.body, 'identite', x.author_kind,
        'pseudo', x.author_handle, 'date', x.created_date) order by x.created_date)
        from public.comments x join coffre.record_owners o on o.target_type = 'comment' and o.target_id = x.id
        where o.user_id = u), '[]'),
    'arguments_tribunaux', coalesce((select jsonb_agg(jsonb_build_object('body', x.body, 'camp', x.side,
        'pseudo', x.author_handle, 'date', x.created_date) order by x.created_date)
        from public.tribunal_arguments x join coffre.record_owners o on o.target_type = 'argument' and o.target_id = x.id
        where o.user_id = u), '[]'),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('body', x.body, 'pseudo', x.author_handle,
        'date', x.created_date) order by x.created_date)
        from public.messages x join coffre.record_owners o on o.target_type = 'message' and o.target_id = x.id
        where o.user_id = u and not x.deleted), '[]'),
    'alias', coalesce((select jsonb_agg(jsonb_build_object('alias', alias, 'date', created_date, 'actif', not retired)
        order by created_date) from coffre.aliases where user_id = u), '[]'),
    'favoris', coalesce((select jsonb_agg(label order by created_date) from coffre.favorites where user_id = u), '[]'),
    'abonnements', coalesce((select jsonb_agg(target_handle) from coffre.follows where user_id = u), '[]'),
    'coins', coalesce((select jsonb_agg(jsonb_build_object('coin', g.name, 'statut', m.status, 'role', m.role))
        from coffre.group_members m join public.groups g on g.id = m.group_id where m.user_id = u), '[]'),
    'note', 'Les bulletins de vote (sondages, tribunaux) ne sont volontairement reliés à aucun contenu publié et ne figurent pas ici.'
  ) into out;
  return out;
end $$;

create or replace function public.bois_delete_account()
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid(); g record; nxt uuid;
begin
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
