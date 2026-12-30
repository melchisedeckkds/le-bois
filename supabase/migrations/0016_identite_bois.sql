-- ============================================================================
-- LE BOIS — 0016 : Identité Bois (pseudo + mot de passe, sans e-mail obligatoire)
--
-- Migration ADDITIVE et rejouable : aucune table, colonne ou donnée existante n'est modifiée ou supprimée.
--   * trois identifiants distincts : pseudo public Chill (profiles.chill_handle), identifiant de connexion
--     (coffre.login_ids.login_id, privé) et UUID interne (auth.users.id, inchangé) ;
--   * secrets de récupération : seules des empreintes HMAC (calculées par la fonction bois-auth) sont stockées ;
--   * public.authsvc_* : réservées à la fonction serveur (service_role). Ne JAMAIS les renommer en bois_* ;
--   * public.bois_*    : appelables par la personne connectée, sur son seul compte (auth.uid()).
-- ============================================================================

-- ───────────── Tables (schéma privé) ─────────────

create table if not exists coffre.login_ids (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  login_id     text not null unique check (login_id ~ '^[a-z0-9_]{3,20}$'),
  -- 'bois' : compte créé sans e-mail ; 'migre' : ancien compte (e-mail ou Google) qui a activé son identifiant
  origin       text not null check (origin in ('bois','migre')),
  created_date timestamptz not null default now(),
  changed_at   timestamptz
);

create table if not exists coffre.recovery_keys (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  key_hash     text not null,
  created_date timestamptz not null default now(),
  confirmed_at timestamptz            -- la personne a confirmé l'avoir sauvegardée
);

create table if not exists coffre.backup_codes (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  code_hash    text not null,
  used_at      timestamptz,
  created_date timestamptz not null default now()
);
create index if not exists backup_codes_user_idx on coffre.backup_codes (user_id, code_hash);

create table if not exists coffre.recovery_emails (
  user_id        uuid primary key references auth.users(id) on delete cascade,
  email          text,                 -- adresse VÉRIFIÉE (jamais publique, jamais dans auth.users)
  verified_at    timestamptz,
  pending_email  text,
  pending_hash   text,
  pending_expires timestamptz,
  pending_tries  int not null default 0,
  reset_hash     text,
  reset_expires  timestamptz,
  reset_tries    int not null default 0
);

create table if not exists coffre.security_events (
  id           bigint generated always as identity primary key,
  user_id      uuid not null references auth.users(id) on delete cascade,
  type         text not null,
  device       text not null default '',
  at           timestamptz not null default now()
);
create index if not exists security_events_user_idx on coffre.security_events (user_id, at desc);

create table if not exists coffre.known_devices (
  user_id      uuid not null references auth.users(id) on delete cascade,
  device_hash  text not null,
  first_seen   timestamptz not null default now(),
  primary key (user_id, device_hash)
);

-- limitation des tentatives AVANT connexion (clés déjà hachées : aucune adresse IP ni identifiant en clair)
create table if not exists coffre.auth_attempts (
  k  text not null,
  at timestamptz not null default now()
);
create index if not exists auth_attempts_idx on coffre.auth_attempts (k, at desc);

create table if not exists coffre.captcha_seen (
  token_hash text primary key,
  at         timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['login_ids','recovery_keys','backup_codes','recovery_emails','security_events',
                           'known_devices','auth_attempts','captcha_seen'] loop
    execute format('alter table coffre.%I enable row level security', t);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on coffre.%I from anon, authenticated', t);
    end if;
  end loop;
end $$;

-- ───────────── Protection des pseudos et identifiants ─────────────

-- forme « repliée » : deux pseudos qui se ressemblent à l'œil ont la même forme (a_lice, a1ice…)
create or replace function coffre.fold_id(h text) returns text language sql immutable as $$
  select translate(replace(lower(coalesce(h, '')), '_', ''), '013457i', 'oleastl')
$$;
create index if not exists profiles_fold_idx on public.profiles (coffre.fold_id(chill_handle));

create or replace function coffre.reserved_id(h text) returns boolean language sql immutable as $$
  select coffre.fold_id(h) = any (select coffre.fold_id(x) from unnest(array[
           'admin','administrateur','administration','moderateur','moderation','modo','support','officiel',
           'equipe','systeme','system','root','securite','aide','staff','lebois','le_bois','leboisofficiel',
           'lebois_officiel','mesquin','chill','supprime','anonyme']) x)
      or lower(h) ~ '^bois_[a-z0-9]{5}$'          -- imiterait un masque Mesquin
$$;

-- Indisponible pour un AUTRE compte que « me » : réservé, pseudo existant ou ressemblant, identifiant pris.
create or replace function coffre.id_taken(h text, me uuid) returns boolean language sql stable as $$
  select (coffre.reserved_id(h)
          and not exists (select 1 from public.profiles where user_id = me and chill_handle = h))
      or exists (select 1 from coffre.login_ids where login_id = h and user_id is distinct from me)
      or exists (select 1 from public.profiles where chill_handle = h and user_id is distinct from me)
      or exists (select 1 from public.profiles
                  where coffre.fold_id(chill_handle) = coffre.fold_id(h) and user_id is distinct from me
                    and not exists (select 1 from public.profiles mine where mine.user_id = me and mine.chill_handle = h))
$$;

-- S'applique aux NOUVEAUX profils seulement (les pseudos existants restent tels quels). bois_onboarding
-- n'est pas modifié : il reste le seul chemin de création d'un profil.
create or replace function coffre.trg_handle_guard() returns trigger
language plpgsql security definer set search_path = public, coffre, pg_temp as $$
begin
  if auth.uid() is null then return new; end if;   -- opérations d'administration (SQL Editor)
  perform pg_advisory_xact_lock(hashtext('bois-id:' || coffre.fold_id(new.chill_handle)));
  if coffre.id_taken(new.chill_handle, new.user_id) then
    perform coffre.fail('Ce nom d’utilisateur est déjà pris.', 'HANDLE_TAKEN');
  end if;
  return new;
end $$;
drop trigger if exists bois_handle_guard on public.profiles;
create trigger bois_handle_guard before insert on public.profiles
  for each row execute function coffre.trg_handle_guard();

-- ───────────── Sessions révoquées = accès coupé tout de suite ─────────────
-- Supabase supprime les sessions d'un compte quand son mot de passe change, mais le jeton déjà émis reste
-- valable jusqu'à son expiration (1 h par défaut). On vérifie donc que la session du jeton existe encore.
create or replace function coffre.session_alive(u uuid) returns boolean language plpgsql stable as $$
declare sid text; alive boolean;
begin
  if to_regclass('auth.sessions') is null or to_regprocedure('auth.jwt()') is null then return true; end if;
  execute 'select auth.jwt() ->> ''session_id''' into sid;
  if sid is null or sid = '' then return true; end if;
  execute 'select exists (select 1 from auth.sessions where id = $1::uuid and user_id = $2)' into alive using sid, u;
  return alive;
exception when insufficient_privilege or undefined_table or undefined_column then
  return true;                      -- base sans accès à auth.sessions : comportement d'avant
end $$;

-- Même fonction qu'en 0002 (contrôle TOTP aal2 conservé à l'identique) + contrôle de la session.
create or replace function coffre.uid() returns uuid
language plpgsql stable as $$
declare u uuid := auth.uid(); needs_mfa boolean := false; aal text;
begin
  if u is null then perform coffre.fail('Connexion requise.', 'UNAUTHORIZED'); end if;
  if not coffre.session_alive(u) then perform coffre.fail('Ta session a expiré. Reconnecte-toi.', 'UNAUTHORIZED'); end if;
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

-- ───────────── Journal de sécurité et alertes ─────────────

create or replace function coffre.security_event(u uuid, etype text, dev text default '') returns void
language plpgsql as $$
declare txt text;
begin
  insert into coffre.security_events (user_id, type, device) values (u, etype, left(coalesce(dev, ''), 60));
  txt := case etype
    when 'new_device'       then 'Nouvelle connexion à ton compte. Ce n’était pas toi ? Change ton mot de passe.'
    when 'password_changed' then 'Ton mot de passe a été modifié.'
    when 'login_id_changed' then 'Ton identifiant de connexion a été modifié.'
    when 'key_renewed'      then 'Ta clé de récupération a été renouvelée.'
    when 'codes_renewed'    then 'De nouveaux codes de secours ont été créés.'
    when 'email_changed'    then 'Ton adresse de secours a été modifiée.'
    when 'recovered'        then 'Ton compte a été récupéré et ton mot de passe changé.'
    when 'mfa_reset'        then 'La double authentification a été retirée avec un code de secours.'
    when 'sessions_revoked' then 'Des sessions de ton compte ont été fermées.'
    else null end;
  if txt is not null and exists (select 1 from public.profiles where user_id = u) then
    perform coffre.notify(u, 'system', 'security', txt, '/moi/securite');
  end if;
end $$;

create or replace function coffre.trg_password_changed() returns trigger
language plpgsql security definer set search_path = public, coffre, pg_temp as $$
begin
  if coalesce(old.encrypted_password, '') <> '' and new.encrypted_password is distinct from old.encrypted_password then
    perform coffre.security_event(new.id, 'password_changed');
  end if;
  return new;
exception when others then
  return new;                       -- un journal en panne ne doit JAMAIS bloquer l'authentification
end $$;

do $$
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'auth' and table_name = 'users' and column_name = 'encrypted_password') then
    execute 'drop trigger if exists bois_password_changed on auth.users';
    execute 'create trigger bois_password_changed after update of encrypted_password on auth.users
             for each row execute function coffre.trg_password_changed()';
  end if;
exception when others then
  raise notice 'Alerte « mot de passe modifié » non installée (%).', sqlerrm;
end $$;

-- ═════════════ Fonctions réservées à la fonction serveur bois-auth (service_role) ═════════════

-- Enregistre une tentative sur chaque clé et renvoie le nombre de tentatives dans la fenêtre (celle-ci comprise).
create or replace function public.authsvc_hit(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare r jsonb; out jsonb := '{}'; k_ text; n int;
begin
  for r in select value from jsonb_array_elements(p->'rules') order by value->>'k' loop
    k_ := r->>'k';
    perform pg_advisory_xact_lock(hashtext('bois-att:' || k_));
    insert into coffre.auth_attempts (k) values (k_);
    select count(*) into n from coffre.auth_attempts where k = k_ and at > now() - make_interval(secs => (r->>'win')::int);
    out := out || jsonb_build_object(k_, n);
  end loop;
  return out;
end $$;

create or replace function public.authsvc_forget(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
begin
  delete from coffre.auth_attempts where k in (select jsonb_array_elements_text(coalesce(p->'clear', '[]')));
  delete from coffre.auth_attempts where ctid in (
    select distinct on (k) ctid from coffre.auth_attempts
     where k in (select jsonb_array_elements_text(coalesce(p->'undo', '[]'))) order by k, at desc);
  return '{}';
end $$;

create or replace function public.authsvc_captcha_claim(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare n int;
begin
  insert into coffre.captcha_seen (token_hash) values (p->>'hash') on conflict do nothing;
  get diagnostics n = row_count;
  return jsonb_build_object('fresh', n = 1);
end $$;

create or replace function public.authsvc_lookup(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
begin
  return jsonb_build_object('userId', (select user_id from coffre.login_ids where login_id = p->>'loginId'));
end $$;

create or replace function public.authsvc_available(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
begin
  return jsonb_build_object('available', (p->>'loginId') ~ '^[a-z0-9_]{3,20}$'
    and not coffre.id_taken(p->>'loginId', nullif(p->>'userId', '')::uuid));
end $$;

-- Crée ou change l'identifiant de connexion, et (si fournie) remplace la clé de récupération.
-- Tout dans la même transaction : un échec laisse le compte exactement dans son état précédent.
create or replace function public.authsvc_set_login(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := (p->>'userId')::uuid; h text := p->>'loginId'; old text;
begin
  perform pg_advisory_xact_lock(hashtext('bois-id:' || coffre.fold_id(h)));
  select login_id into old from coffre.login_ids where user_id = u;
  if old is distinct from h then
    if coffre.id_taken(h, u) then perform coffre.fail('Cet identifiant n’est pas disponible.', 'HANDLE_TAKEN'); end if;
    begin
      insert into coffre.login_ids (user_id, login_id, origin) values (u, h, coalesce(p->>'origin', 'migre'))
      on conflict (user_id) do update set login_id = excluded.login_id, changed_at = now();
    exception when unique_violation then
      perform coffre.fail('Cet identifiant n’est pas disponible.', 'HANDLE_TAKEN');
    end;
    if old is not null then perform coffre.security_event(u, 'login_id_changed'); end if;
  end if;
  if coalesce(p->>'keyHash', '') <> '' then
    insert into coffre.recovery_keys (user_id, key_hash) values (u, p->>'keyHash')
    on conflict (user_id) do update set key_hash = excluded.key_hash, created_date = now(), confirmed_at = null;
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.authsvc_set_key(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := (p->>'userId')::uuid; had boolean;
begin
  had := exists (select 1 from coffre.recovery_keys where user_id = u);
  insert into coffre.recovery_keys (user_id, key_hash) values (u, p->>'keyHash')
  on conflict (user_id) do update set key_hash = excluded.key_hash, created_date = now(), confirmed_at = null;
  if had and coalesce((p->>'silent')::boolean, false) = false then perform coffre.security_event(u, 'key_renewed'); end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.authsvc_set_codes(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := (p->>'userId')::uuid;
begin
  delete from coffre.backup_codes where user_id = u;   -- les anciens codes meurent avec le renouvellement
  insert into coffre.backup_codes (user_id, code_hash) select u, jsonb_array_elements_text(p->'hashes');
  perform coffre.security_event(u, 'codes_renewed');
  return jsonb_build_object('ok', true);
end $$;

-- Consomme un secret à usage unique (clé ou code). Atomique : deux requêtes simultanées n'en tirent qu'un succès.
create or replace function public.authsvc_consume(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := (p->>'userId')::uuid; h text := p->>'hash'; v uuid; conf timestamptz; made timestamptz; mfa boolean := false;
begin
  -- Compte protégé par TOTP : un code de secours ne change PAS le mot de passe (sinon deux codes d'une même
  -- feuille suffiraient à prendre le compte). Il ne sert alors qu'à retirer le TOTP (codesOnly).
  if not coalesce((p->>'codesOnly')::boolean, false) and to_regclass('auth.mfa_factors') is not null then
    execute 'select exists (select 1 from auth.mfa_factors where user_id = $1 and status = ''verified'')' into mfa using u;
  end if;
  if not mfa then
  update coffre.backup_codes set used_at = now()
   where id = (select id from coffre.backup_codes where user_id = u and code_hash = h and used_at is null limit 1
                 for update skip locked)
     and used_at is null returning id into v;
  end if;
  if v is not null then return jsonb_build_object('kind', 'code', 'id', v); end if;
  if coalesce((p->>'codesOnly')::boolean, false) then return jsonb_build_object('kind', null); end if;
  delete from coffre.recovery_keys where user_id = u and key_hash = h returning confirmed_at, created_date into conf, made;
  if found then return jsonb_build_object('kind', 'key', 'confirmedAt', conf, 'createdAt', made); end if;
  return jsonb_build_object('kind', null);
end $$;

-- Annule une consommation si le changement de mot de passe a échoué ensuite.
create or replace function public.authsvc_release(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := (p->>'userId')::uuid;
begin
  if p->>'kind' = 'code' then
    update coffre.backup_codes set used_at = null where id = (p->>'id')::uuid and user_id = u;
  elsif p->>'kind' = 'key' then
    insert into coffre.recovery_keys (user_id, key_hash, created_date, confirmed_at)
    values (u, p->>'hash', coalesce((p->>'createdAt')::timestamptz, now()), (p->>'confirmedAt')::timestamptz)
    on conflict (user_id) do nothing;
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.authsvc_state(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := (p->>'userId')::uuid; e coffre.recovery_emails;
begin
  select * into e from coffre.recovery_emails where user_id = u;
  return jsonb_build_object(
    'loginId', (select login_id from coffre.login_ids where user_id = u),
    'email', e.email, 'pendingEmail', e.pending_email,
    'sessionOk', case when coalesce(p->>'sessionId', '') = '' or to_regclass('auth.sessions') is null then true
                      else coffre.sid_exists(u, (p->>'sessionId')::uuid) end);
end $$;

create or replace function coffre.sid_exists(u uuid, sid uuid) returns boolean language plpgsql stable as $$
declare ok boolean;
begin
  execute 'select exists (select 1 from auth.sessions where id = $1 and user_id = $2)' into ok using sid, u;
  return ok;
exception when insufficient_privilege or undefined_table then return true;
end $$;

create or replace function public.authsvc_event(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
begin
  perform coffre.security_event((p->>'userId')::uuid, p->>'type', p->>'device');
  return jsonb_build_object('ok', true);
end $$;

-- adresse de secours : « start » (code de vérification), « verify », « remove »
create or replace function public.authsvc_email(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := (p->>'userId')::uuid; e coffre.recovery_emails;
begin
  if p->>'op' = 'start' then
    insert into coffre.recovery_emails (user_id, pending_email, pending_hash, pending_expires, pending_tries)
    values (u, p->>'email', p->>'hash', now() + interval '15 minutes', 0)
    on conflict (user_id) do update set pending_email = excluded.pending_email, pending_hash = excluded.pending_hash,
      pending_expires = excluded.pending_expires, pending_tries = 0;
    return jsonb_build_object('ok', true);
  elsif p->>'op' = 'verify' then
    select * into e from coffre.recovery_emails where user_id = u for update;
    if not found or e.pending_hash is null or e.pending_expires < now() or e.pending_tries >= 5 then
      return jsonb_build_object('ok', false);
    end if;
    if e.pending_hash <> p->>'hash' then
      update coffre.recovery_emails set pending_tries = pending_tries + 1 where user_id = u;
      return jsonb_build_object('ok', false);
    end if;
    update coffre.recovery_emails set email = pending_email, verified_at = now(), pending_email = null,
      pending_hash = null, pending_expires = null, reset_hash = null where user_id = u;
    perform coffre.security_event(u, 'email_changed');
    return jsonb_build_object('ok', true, 'previous', e.email);
  elsif p->>'op' = 'remove' then
    delete from coffre.recovery_emails where user_id = u returning * into e;
    if e.email is not null then perform coffre.security_event(u, 'email_changed'); end if;
    return jsonb_build_object('ok', true, 'previous', e.email);
  elsif p->>'op' = 'reset_start' then
    update coffre.recovery_emails set reset_hash = p->>'hash', reset_expires = now() + interval '15 minutes',
      reset_tries = 0 where user_id = u and email is not null returning * into e;
    return jsonb_build_object('email', e.email);
  elsif p->>'op' = 'reset_verify' then
    select * into e from coffre.recovery_emails where user_id = u for update;
    if not found or e.reset_hash is null or e.reset_expires < now() or e.reset_tries >= 5 then
      return jsonb_build_object('ok', false);
    end if;
    if e.reset_hash <> p->>'hash' then
      update coffre.recovery_emails set reset_tries = reset_tries + 1 where user_id = u;
      return jsonb_build_object('ok', false);
    end if;
    update coffre.recovery_emails set reset_hash = null where user_id = u;
    return jsonb_build_object('ok', true);
  end if;
  return jsonb_build_object('ok', false);
end $$;

-- ═════════════ Fonctions de la personne connectée ═════════════

create or replace function public.bois_account_status()
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.uid(); l coffre.login_ids; k coffre.recovery_keys; e coffre.recovery_emails;
  sess jsonb := null; current_sid text := ''; pwd boolean := null; changed timestamptz;
begin
  select * into l from coffre.login_ids where user_id = u;
  select * into k from coffre.recovery_keys where user_id = u;
  select * into e from coffre.recovery_emails where user_id = u;
  select at into changed from coffre.security_events where user_id = u and type = 'password_changed' order by at desc limit 1;
  begin
    execute 'select coalesce(encrypted_password, '''') <> '''' from auth.users where id = $1' into pwd using u;
  exception when insufficient_privilege or undefined_column then pwd := null; end;
  begin
    if to_regclass('auth.sessions') is not null then
      if to_regprocedure('auth.jwt()') is not null then execute 'select auth.jwt() ->> ''session_id''' into current_sid; end if;
      execute 'select coalesce(jsonb_agg(x order by x.seen desc), ''[]'') from (
                 select id::text = $2 as current, coalesce(user_agent, '''') as agent,
                        created_at as since, coalesce(updated_at, created_at) as seen
                   from auth.sessions where user_id = $1 order by coalesce(updated_at, created_at) desc limit 15) x'
        into sess using u, coalesce(current_sid, '');
    end if;
  exception when insufficient_privilege or undefined_column then sess := null; end;
  return jsonb_build_object(
    'loginId', l.login_id, 'origin', l.origin,
    'migration', case when l.user_id is null then 'ancien'
                      when l.origin = 'bois' then 'bois'
                      when k.confirmed_at is null then 'en_cours' else 'migre' end,
    'hasPassword', pwd, 'passwordChangedAt', changed,
    'hasKey', k.user_id is not null, 'keyCreatedAt', k.created_date, 'keyConfirmed', k.confirmed_at is not null,
    'codesLeft', (select count(*) from coffre.backup_codes where user_id = u and used_at is null),
    'email', e.email, 'emailVerified', e.verified_at is not null, 'pendingEmail', e.pending_email,
    'sessions', sess,
    'events', coalesce((select jsonb_agg(jsonb_build_object('type', type, 'device', device, 'at', at) order by at desc)
                from (select * from coffre.security_events where user_id = u order by at desc limit 12) s), '[]'));
end $$;

create or replace function public.bois_confirm_recovery_key()
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid();
begin
  update coffre.recovery_keys set confirmed_at = now() where user_id = u;
  return jsonb_build_object('ok', found);
end $$;

-- Appelée une fois par ouverture : repère un appareil jamais vu et prévient.
create or replace function public.bois_security_ping(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid(); d text := left(coalesce(p->>'device', ''), 60); h text; n int; fresh int;
begin
  if coalesce(p->>'deviceId', '') !~ '^[A-Za-z0-9-]{16,64}$' then return jsonb_build_object('ok', false); end if;
  h := encode(sha256(convert_to(u::text || ':' || (p->>'deviceId'), 'UTF8')), 'hex');
  perform pg_advisory_xact_lock(hashtext('bois-dev:' || u::text));
  select count(*) into n from coffre.known_devices where user_id = u;
  if n >= 30 then return jsonb_build_object('ok', true); end if;
  insert into coffre.known_devices (user_id, device_hash) values (u, h) on conflict do nothing;
  get diagnostics fresh = row_count;
  if fresh = 1 and n > 0 then perform coffre.security_event(u, 'new_device', d); end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.bois_sessions_revoked()
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid();
begin
  perform coffre.hit(u, 'sec_revoke', 10, interval '1 hour', 'Trop de demandes. Réessaie plus tard.');
  perform coffre.security_event(u, 'sessions_revoked');
  return jsonb_build_object('ok', true);
end $$;

-- suivi de la migration : chiffres seulement, réservé aux administrateurs
create or replace function public.bois_identity_stats()
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid();
begin
  if not coffre.is_admin(u) then perform coffre.fail('Réservé à l’administration.', 'FORBIDDEN'); end if;
  return jsonb_build_object(
    'comptes', (select count(*) from public.profiles),
    'bois', (select count(*) from coffre.login_ids where origin = 'bois'),
    'migres', (select count(*) from coffre.login_ids where origin = 'migre'),
    'anciens', (select count(*) from public.profiles pr where not exists (select 1 from coffre.login_ids l where l.user_id = pr.user_id)),
    'cles_confirmees', (select count(*) from coffre.recovery_keys where confirmed_at is not null),
    'adresses_verifiees', (select count(*) from coffre.recovery_emails where verified_at is not null));
end $$;

-- ───────────── Droits d'exécution ─────────────
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and (p.proname like 'authsvc\_%' or p.proname in
                  ('bois_account_status','bois_confirm_recovery_key','bois_security_ping','bois_sessions_revoked','bois_identity_stats'))
  loop
    execute format('revoke all on function %s from public', f.sig);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on function %s from anon, authenticated', f.sig);
      if f.proname like 'bois\_%' then execute format('grant execute on function %s to authenticated', f.sig); end if;
    end if;
    if f.proname like 'authsvc\_%' and exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function %s to service_role', f.sig);
    end if;
  end loop;
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'coffre' and p.proname in ('reserved_id','id_taken','trg_handle_guard','session_alive',
                  'sid_exists','security_event','trg_password_changed')
  loop
    execute format('revoke all on function %s from public', f.sig);
  end loop;
end $$;

-- ───────────── Durées de conservation ─────────────
do $cron$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('bois-purge-auth', '11 3 * * *', $q$
      delete from coffre.auth_attempts where at < now() - interval '2 days';
      delete from coffre.captcha_seen where at < now() - interval '1 day';
      delete from coffre.security_events where at < now() - interval '180 days' and type <> 'password_changed';
    $q$);
  end if;
exception when others then
  raise notice 'pg_cron non configuré (%).', sqlerrm;
end $cron$;

notify pgrst, 'reload schema';
