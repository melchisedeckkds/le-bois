-- LE BOIS — 0002 : fonctions internes (schéma coffre, jamais exposées par l'API)

-- Erreur applicative : message lisible côté client, code machine dans `hint`.
create or replace function coffre.fail(msg text, code text default 'BAD_REQUEST')
returns void language plpgsql as $$
begin
  raise exception using errcode = 'P0001', message = msg, hint = code;
end $$;

create or replace function coffre.uid() returns uuid
language plpgsql stable as $$
declare u uuid := auth.uid(); needs_mfa boolean := false; aal text;
begin
  if u is null then perform coffre.fail('Connexion requise.', 'UNAUTHORIZED'); end if;
  -- Double authentification : un compte qui a activé le TOTP ne peut rien faire tant que la session
  -- n'est pas montée au niveau aal2 (vérifié côté serveur, pas seulement dans l'interface).
  if to_regclass('auth.mfa_factors') is not null and to_regprocedure('auth.jwt()') is not null then
    execute 'select exists (select 1 from auth.mfa_factors where user_id = $1 and status = ''verified'')'
      into needs_mfa using u;
    if needs_mfa then
      execute 'select coalesce(auth.jwt() ->> ''aal'', ''aal1'')' into aal;
      if aal <> 'aal2' then perform coffre.fail('Double authentification requise.', 'MFA_REQUIRED'); end if;
    end if;
  end if;
  return u;
end $$;

create or replace function coffre.is_admin(u uuid) returns boolean
language sql stable as $$ select exists (select 1 from coffre.admins where user_id = u) $$;

create or replace function coffre.cap(v text, n int) returns text
language sql immutable as $$
  select left(btrim(coalesce(v, '')), n)
$$;

-- Détection de données personnelles (téléphone, e-mail, adresse précise).
create or replace function coffre.pii(v text) returns text
language plpgsql immutable as $$
begin
  if v is null or v = '' then return null; end if;
  if v ~ '[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}' then
    return 'Une adresse e-mail ne peut pas être publiée. Enlève-la et réessaie.';
  end if;
  -- numéros camerounais à 9 chiffres (6xx / 2xx), avec ou sans +237, séparateurs libres
  if v ~ '(\+?237[ .-]?)?\m[62][ .-]?[0-9]{2}([ .-]?[0-9]{2}){3}\M' then
    return 'Un numéro de téléphone est interdit dans une publication publique.';
  end if;
  if v ~* '\m[0-9]{1,3}\s*(rue|avenue|boulevard|carrefour)\M' then
    return 'Une adresse précise n’est pas autorisée. Reste vague sur les lieux.';
  end if;
  return null;
end $$;

create or replace function coffre.assert_clean(v text) returns void
language plpgsql immutable as $$
declare problem text := coffre.pii(v);
begin
  if problem is not null then perform coffre.fail(problem, 'PII_DETECTED'); end if;
end $$;

-- Limiteur de débit : lève RATE_LIMITED si `max` événements dans la fenêtre.
create or replace function coffre.hit(u uuid, k text, max_events int, win interval, msg text)
returns void language plpgsql as $$
declare n int;
begin
  select count(*) into n from coffre.rate_events where user_id = u and kind = k and at > now() - win;
  if n >= max_events then perform coffre.fail(msg, 'RATE_LIMITED'); end if;
  insert into coffre.rate_events (user_id, kind) values (u, k);
end $$;

create or replace function coffre.notify(u uuid, persona text, ntype text, ntext text, nlink text)
returns void language plpgsql as $$
begin
  if u is null then return; end if;
  insert into coffre.notifications (user_id, persona_kind, type, text, link)
  values (u, coalesce(persona, 'system'), ntype, ntext, coalesce(nlink, ''));
exception when others then null; -- une notification manquée ne bloque jamais l'action
end $$;

create or replace function coffre.random_alias() returns text
language plpgsql volatile as $$
declare
  alphabet constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  out text := '';
  i int;
begin
  for i in 1..5 loop
    out := out || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
  end loop;
  return 'Bois_' || out;
end $$;

create or replace function coffre.random_glyph() returns text
language sql volatile as $$
  select (array['🎭','🌒','🍃','🔥','🪵','🗝️','🐚','🪨'])[1 + floor(random() * 8)::int]
$$;

create or replace function coffre.profile_of(u uuid) returns public.profiles
language sql stable as $$ select * from public.profiles where user_id = u $$;

-- Profil existant et autorisé à écrire (ni banni, ni suspendu).
create or replace function coffre.writable(u uuid) returns public.profiles
language plpgsql as $$
declare p public.profiles;
begin
  select * into p from public.profiles where user_id = u;
  if not found then perform coffre.fail('Profil introuvable', 'NO_PROFILE'); end if;
  if p.status = 'banned' then perform coffre.fail('Ce compte est banni.', 'BANNED'); end if;
  if p.status = 'suspended' and (p.suspended_until is null or p.suspended_until > now()) then
    perform coffre.fail('Ton compte est suspendu.', 'SUSPENDED');
  end if;
  return p;
end $$;

-- Identité active (kind / handle / name / avatar) pour un mode donné.
create or replace function coffre.persona(p public.profiles, mode text)
returns jsonb language plpgsql as $$
declare a coffre.alias_state;
begin
  if mode = 'mesquin' then
    select * into a from coffre.alias_state where user_id = p.user_id;
    if not found then perform coffre.fail('Masque Mesquin indisponible.', 'NO_ALIAS'); end if;
    return jsonb_build_object('kind','mesquin','handle',a.alias,'name','Mesquin',
                              'avatar',coalesce(nullif(a.avatar,''),'🎭'));
  end if;
  return jsonb_build_object('kind','chill','handle',p.chill_handle,
                            'name',coalesce(nullif(p.display_name,''),p.chill_handle),'avatar',p.avatar_url);
end $$;

-- Crée (ou renouvelle) le masque du compte. Retourne (alias, avatar).
create or replace function coffre.new_alias(u uuid, marker text, bump boolean)
returns coffre.alias_state language plpgsql as $$
declare a coffre.alias_state; n text; g text; tries int := 0;
begin
  update coffre.aliases set retired = true, rotated_at = now() where user_id = u and not retired;
  loop
    n := coffre.random_alias();
    exit when not exists (select 1 from coffre.aliases where alias = n);
    tries := tries + 1;
    exit when tries > 20;
  end loop;
  g := coffre.random_glyph();
  insert into coffre.aliases (user_id, alias, avatar) values (u, n, g);
  insert into coffre.alias_state (user_id, alias, avatar, session_marker, rotations)
  values (u, n, g, coalesce(marker, ''), case when bump then 1 else 0 end)
  on conflict (user_id) do update
    set alias = excluded.alias, avatar = excluded.avatar,
        session_marker = coalesce(nullif(marker, ''), coffre.alias_state.session_marker),
        rotations = coffre.alias_state.rotations + case when bump then 1 else 0 end
  returning * into a;
  return a;
end $$;

-- Un nouvel onglet/session = un nouveau masque ; une même session garde le sien.
create or replace function coffre.ensure_alias(u uuid, marker text)
returns coffre.alias_state language plpgsql as $$
declare a coffre.alias_state;
begin
  select * into a from coffre.alias_state where user_id = u;
  if found and a.session_marker = marker then return a; end if;
  return coffre.new_alias(u, marker, false);
end $$;

create or replace function coffre.close_expired() returns void
language sql as $$
  update public.tribunals set status = 'closed'
  where status in ('open','voting') and closes_at <= now();
$$;

create or replace function coffre.score(reactions int, comments int, shares int, created timestamptz)
returns double precision language sql immutable as $$
  select (reactions + 2 * comments + 3 * shares + 1)::double precision
       / power(greatest(0.5, extract(epoch from (now() - created)) / 3600) + 2, 0.65)
$$;

create or replace function coffre.hot_score(reactions int, comments int, created timestamptz)
returns double precision language sql immutable as $$
  select (reactions + 3 * comments)::double precision
       / power(greatest(0.2, extract(epoch from (now() - created)) / 3600) + 1, 0.5)
$$;
