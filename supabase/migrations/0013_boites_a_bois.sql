-- ============================================================================
-- LE BOIS — 0013 : « Boîtes à bois » (messages anonymes, publication, discussion)
--
-- À exécuter APRÈS 0001 → 0011 (et 0012 si les notifications téléphone sont configurées).
-- Rejouable sans danger. Retour arrière : supabase/rollback/0013_rollback.sql
--
-- Règles structurantes
--   * Toutes les tables sont dans le schéma `coffre` (jamais exposé) : un message privé
--     n'est lisible que par les fonctions ci-dessous.
--   * Administrer une boîte exige un compte dont l'identité ACTIVE (côté serveur) est Chill.
--   * Le propriétaire ne reçoit jamais : compte, profil Chill, pseudo Mesquin de session,
--     identifiant d'invité ou empreinte réseau de l'expéditeur.
--   * Dans une discussion, chaque participant anonyme porte un masque propre à CETTE
--     discussion (il ne se recoupe pas avec son pseudo du fil).
--   * « LE CONCERNÉ » est décidé par le serveur (auth.uid() = propriétaire).
--   * Invités (sans compte) : ce n'est PAS un compte. Un jeton aléatoire, limité aux boîtes.
--     Seules les fonctions listées en fin de fichier sont appelables sans connexion.
-- ============================================================================

-- ───────────── Extensions des contraintes existantes (additives) ─────────────
alter table public.posts drop constraint if exists posts_kind_check;
alter table public.posts add constraint posts_kind_check
  check (kind in ('discussion','confession','ragot','poll','question','media','express','share','boite'));

alter table public.reports drop constraint if exists reports_target_type_check;
alter table public.reports add constraint reports_target_type_check
  check (target_type in ('post','comment','group','message','box','box_message','box_comment'));

alter table coffre.record_owners drop constraint if exists record_owners_target_type_check;
alter table coffre.record_owners add constraint record_owners_target_type_check
  check (target_type in ('post','comment','group','tribunal','argument','message','box_message','box_comment'));

-- ───────────── Tables ─────────────
create table if not exists coffre.boxes (
  id             uuid primary key default gen_random_uuid(),
  owner_id       uuid not null references auth.users(id) on delete cascade,
  slug           text not null unique,
  title          text not null check (char_length(title) between 3 and 60),
  description    text not null default '',
  welcome        text not null default '',
  category       text not null,
  categories     text[] not null default '{}',
  suggestions    text[] not null default '{}',
  cover_url      text not null default '',
  visibility     text not null default 'link' check (visibility in ('public','link','private')),
  read_policy    text not null default 'all' check (read_policy in ('all','accounts')),
  accepting      boolean not null default true,
  allow_guests   boolean not null default true,
  allow_comments boolean not null default true,
  allow_reactions boolean not null default true,
  allow_sharing  boolean not null default true,
  notify_messages boolean not null default true,
  notify_activity boolean not null default true,
  blocked_words  text[] not null default '{}',
  status         text not null default 'active' check (status in ('active','suspended','closed','deleted')),
  moderated      boolean not null default false,   -- suspendue par la modération : le propriétaire ne peut pas lever
  view_count     int not null default 0,
  message_count  int not null default 0,
  deleted_at     timestamptz,
  created_date   timestamptz not null default now()
);
create index if not exists boxes_owner_idx on coffre.boxes (owner_id, created_date desc);
create index if not exists boxes_public_idx on coffre.boxes (visibility, status, created_date desc);

create table if not exists coffre.box_guests (
  id           uuid primary key default gen_random_uuid(),
  token_hash   text not null unique,
  ip_hash      text not null default '',
  banned       boolean not null default false,
  created_date timestamptz not null default now(),
  last_seen    timestamptz not null default now()
);

create table if not exists coffre.box_messages (
  id             uuid primary key default gen_random_uuid(),
  box_id         uuid not null references coffre.boxes(id) on delete cascade,
  category       text not null,
  body           text not null,
  author_type    text not null check (author_type in ('mesquin','guest')),
  state          text not null default 'inbox' check (state in ('inbox','archived','deleted')),
  moderation     text not null default 'ok' check (moderation in ('ok','held','auto_hidden','removed')),
  published      boolean not null default false,
  published_at   timestamptz,
  pinned         boolean not null default false,
  read_at        timestamptz,
  feed_post_id   uuid references public.posts(id) on delete set null,
  reaction_total int not null default 0,
  comment_count  int not null default 0,
  report_count   int not null default 0,
  sender_key     text not null,          -- 'u:<uuid>' ou 'g:<uuid>' : JAMAIS renvoyé au client
  client_nonce   text not null,
  deleted_at     timestamptz,
  created_date   timestamptz not null default now(),
  unique (sender_key, client_nonce)
);
create index if not exists box_messages_box_idx on coffre.box_messages (box_id, created_date desc);
create index if not exists box_messages_sender_idx on coffre.box_messages (sender_key, created_date desc);

create table if not exists coffre.box_comments (
  id             uuid primary key default gen_random_uuid(),
  message_id     uuid not null references coffre.box_messages(id) on delete cascade,
  parent_id      uuid references coffre.box_comments(id) on delete cascade,
  depth          int not null default 0 check (depth between 0 and 2),
  body           text not null,
  author_type    text not null check (author_type in ('owner','mesquin','guest')),
  author_handle  text not null,
  author_name    text not null default '',
  author_avatar  text not null default '',
  status         text not null default 'visible' check (status in ('visible','auto_hidden','removed')),
  reaction_total int not null default 0,
  report_count   int not null default 0,
  actor_key      text not null,          -- jamais renvoyé
  created_date   timestamptz not null default now()
);
create index if not exists box_comments_msg_idx on coffre.box_comments (message_id, created_date);

create table if not exists coffre.box_masks (
  message_id uuid not null references coffre.box_messages(id) on delete cascade,
  actor_key  text not null,
  alias      text not null,
  avatar     text not null,
  primary key (message_id, actor_key)
);

create table if not exists coffre.box_reactions (
  target_type text not null check (target_type in ('message','comment')),
  target_id   uuid not null,
  actor_key   text not null,
  type        text not null check (type in ('like','approve','laugh','hot','surprised','think')),
  created_date timestamptz not null default now(),
  primary key (target_type, target_id, actor_key)
);

create table if not exists coffre.box_access (
  box_id  uuid not null references coffre.boxes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_date timestamptz not null default now(),
  primary key (box_id, user_id)
);

create table if not exists coffre.box_invites (
  box_id uuid primary key references coffre.boxes(id) on delete cascade,
  code   text not null
);

create table if not exists coffre.box_blocks (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null references auth.users(id) on delete cascade,
  actor_key  text not null,
  ip_hash    text not null default '',
  note       text not null default '',
  created_date timestamptz not null default now(),
  unique (owner_id, actor_key)
);

create table if not exists coffre.box_views (
  box_id  uuid not null references coffre.boxes(id) on delete cascade,
  day     date not null default current_date,
  visitor text not null,
  primary key (box_id, day, visitor)
);

create table if not exists coffre.box_report_dedup (
  actor_key   text not null,
  target_type text not null,
  target_id   uuid not null,
  primary key (actor_key, target_type, target_id)
);

create table if not exists coffre.box_events (        -- limiteur de débit (invités, réseau)
  key text not null,
  kind text not null,
  at timestamptz not null default now()
);
create index if not exists box_events_idx on coffre.box_events (key, kind, at desc);

create table if not exists coffre.box_challenges (    -- preuve de travail anti-robot (usage unique)
  id uuid primary key default gen_random_uuid(),
  guest_id uuid not null references coffre.box_guests(id) on delete cascade,
  created_date timestamptz not null default now()
);

create table if not exists coffre.box_config (key text primary key, value text not null);
insert into coffre.box_config (key, value) values
  ('salt', gen_random_uuid()::text || gen_random_uuid()::text),
  ('pow_hex_zeros', '4')                              -- difficulté : 4 = ~65 000 essais (≈ 1 s sur téléphone)
on conflict (key) do nothing;

-- Mots que la modération veut retenir (la modération peut en ajouter depuis le SQL Editor).
create table if not exists coffre.box_words (word text primary key);
insert into coffre.box_words (word) values ('salope'), ('pute'), ('connard'), ('connasse'), ('encule'), ('batard')
on conflict do nothing;

do $$
declare t text;
begin
  foreach t in array array['boxes','box_guests','box_messages','box_comments','box_masks','box_reactions','box_access',
    'box_invites','box_blocks','box_views','box_report_dedup','box_events','box_challenges','box_config','box_words']
  loop
    execute format('alter table coffre.%I enable row level security', t);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on coffre.%I from public, anon, authenticated', t);
    end if;
  end loop;
end $$;

-- ───────────── Fonctions internes ─────────────

create or replace function coffre.box_categories() returns text[]
language sql immutable as $$
  select array['confession','secret','question','compliment','impression','verite','conseil','taquine','debat','libre']
$$;

create or replace function coffre.fold(v text) returns text
language sql immutable as $$
  select translate(lower(coalesce(v, '')), 'àâäáãéèêëíìîïóòôöõúùûüçñ’', 'aaaaaeeeeiiiiooooouuuucn''')
$$;

-- 'reject' : menace ou incitation manifeste ; 'held' : à vérifier avant tout ; 'ok'.
create or replace function coffre.box_screen(v text, extra text[]) returns text
language plpgsql stable as $$
declare t text := coffre.fold(v); w text;
begin
  if t ~ '\m(suicide[ -]?toi|tue[ -]toi|pends[ -]toi|va (te )?(pendre|crever|suicider|mourir))\M'
     or t ~ '\mje (vais|va) te (tuer|buter|violer|egorger|decouper|bruler|poignarder)\M' then
    return 'reject';
  end if;
  if t ~ '\mje (sais|connais) ou tu (habites|dors|vis)\M' or t ~ '\mtu vas (le )?(regretter|payer)\M' then
    return 'held';
  end if;
  for w in select coffre.fold(word) from coffre.box_words
           union select coffre.fold(x) from unnest(coalesce(extra, '{}')) x loop
    if w <> '' and position(' ' || w || ' ' in ' ' || regexp_replace(t, '[^a-z0-9]+', ' ', 'g') || ' ') > 0 then
      return 'held';
    end if;
  end loop;
  return 'ok';
end $$;

create or replace function coffre.box_text(v text, n int, what text) returns text
language plpgsql stable as $$
declare t text := btrim(regexp_replace(coalesce(v, ''), '[\x01-\x08\x0B-\x1F\x7F]', '', 'g'));
begin
  if char_length(t) < 2 then perform coffre.fail(what || ' est trop court.', 'EMPTY'); end if;
  if char_length(t) > n then perform coffre.fail(what || ' dépasse ' || n || ' caractères.', 'TOO_LONG'); end if;
  if (select count(*) from regexp_matches(t, '(https?://|www\.)', 'gi')) > 1 or t ~ '(.)\1{29,}' then
    perform coffre.fail('Ce texte ressemble à du spam.', 'SPAM');
  end if;
  perform coffre.assert_clean(t);   -- e-mails, téléphones, adresses précises (anti-doxxing)
  return t;
end $$;

create or replace function coffre.box_ip_hash() returns text
language plpgsql stable as $$
declare h json; ip text; salt text;
begin
  begin h := nullif(current_setting('request.headers', true), '')::json; exception when others then h := null; end;
  if h is null then return ''; end if;
  -- cf-connecting-ip est posé par Cloudflare (devant l'API Supabase) et ne peut pas être imposé par le client
  ip := coalesce(nullif(h->>'cf-connecting-ip', ''), nullif(btrim(regexp_replace(coalesce(h->>'x-forwarded-for',''), '^.*,', '')), ''));
  if ip is null then return ''; end if;
  select value into salt from coffre.box_config where key = 'salt';
  return encode(sha256(convert_to(salt || ip, 'UTF8')), 'hex');
end $$;

create or replace function coffre.box_hit(k text, kd text, max_events int, win interval, msg text)
returns void language plpgsql as $$
begin
  if (select count(*) from coffre.box_events where key = k and kind = kd and at > now() - win) >= max_events then
    perform coffre.fail(msg, 'RATE_LIMITED');
  end if;
  insert into coffre.box_events (key, kind) values (k, kd);
end $$;

create or replace function coffre.box_guest_id(token text) returns uuid
language sql stable as $$
  select id from coffre.box_guests
   where token_hash = encode(sha256(convert_to(coalesce(token, ''), 'UTF8')), 'hex')
$$;

-- Qui appelle ? compte (avec MFA vérifiée) sinon invité connu sinon anonyme complet.
create or replace function coffre.box_actor(p jsonb) returns jsonb
language plpgsql as $$
declare u uuid; g uuid;
begin
  g := coffre.box_guest_id(p->>'guest');
  if auth.uid() is not null then
    u := coffre.uid();
    return jsonb_build_object('uid', u, 'gid', g, 'key', 'u:' || u);
  end if;
  return jsonb_build_object('uid', null, 'gid', g, 'key', case when g is not null then 'g:' || g end);
end $$;

-- Acteur autorisé à ÉCRIRE (compte en règle, ou invité non banni).
create or replace function coffre.box_writer(p jsonb, b coffre.boxes) returns jsonb
language plpgsql as $$
declare a jsonb := coffre.box_actor(p);
begin
  if a->>'uid' is not null then
    perform coffre.writable((a->>'uid')::uuid);
  else
    if a->>'gid' is null then perform coffre.fail('Session invitée absente. Recharge la page.', 'NO_GUEST'); end if;
    if exists (select 1 from coffre.box_guests where id = (a->>'gid')::uuid and banned) then
      perform coffre.fail('Action impossible.', 'FORBIDDEN');
    end if;
    if not b.allow_guests then perform coffre.fail('Cette boîte est réservée aux membres de LE BOIS.', 'ACCOUNT_REQUIRED'); end if;
  end if;
  return a;
end $$;

create or replace function coffre.box_blocked(b coffre.boxes, a jsonb) returns boolean
language sql stable as $$
  select exists (select 1 from coffre.box_blocks k where k.owner_id = b.owner_id
     and (k.actor_key = a->>'key'
          or (a->>'uid' is null and k.ip_hash <> '' and k.ip_hash = coffre.box_ip_hash())))
$$;

create or replace function coffre.box_owner_ok(b coffre.boxes) returns boolean
language sql stable as $$
  select exists (select 1 from public.profiles pr where pr.user_id = b.owner_id
    and (pr.status = 'active' or (pr.status = 'suspended' and pr.suspended_until < now())))
$$;

-- Droit d'OUVRIR la boîte (distinct du droit d'envoyer et de la visibilité des messages).
create or replace function coffre.box_can_open(b coffre.boxes, a jsonb, code text) returns boolean
language plpgsql stable as $$
declare u uuid := (a->>'uid')::uuid;
begin
  if b.id is null or b.status = 'deleted' then return false; end if;
  if u is not null and u = b.owner_id then return true; end if;
  if b.status = 'suspended' or not coffre.box_owner_ok(b) then return false; end if;
  if b.visibility <> 'private' then return true; end if;
  if u is not null and exists (select 1 from coffre.box_access where box_id = b.id and user_id = u) then return true; end if;
  return coalesce(code, '') <> '' and exists (select 1 from coffre.box_invites where box_id = b.id and coffre.box_invites.code = box_can_open.code);
end $$;

create or replace function coffre.box_load(p jsonb, a jsonb) returns coffre.boxes
language plpgsql as $$
declare b coffre.boxes;
begin
  select * into b from coffre.boxes where slug = lower(coalesce(p->>'slug', ''));
  if not coffre.box_can_open(b, a, p->>'code') then
    perform coffre.fail('Cette boîte est introuvable ou tu n’y as pas accès.', 'NOT_FOUND');
  end if;
  return b;
end $$;

-- Charge un message et vérifie que l'appelant peut en voir la discussion.
create or replace function coffre.box_thread_load(p jsonb, a jsonb, out b coffre.boxes, out m coffre.box_messages,
                                                  out is_owner boolean, out is_sender boolean)
language plpgsql as $$
begin
  begin
    select * into m from coffre.box_messages where id = (p->>'messageId')::uuid;
  exception when invalid_text_representation then m := null; end;
  if m.id is not null then select * into b from coffre.boxes where id = m.box_id; end if;
  is_owner := coalesce((a->>'uid')::uuid = b.owner_id, false);
  is_sender := coalesce(m.sender_key = a->>'key' or m.sender_key = 'g:' || (a->>'gid'), false);
  if m.id is null or m.state = 'deleted' or b.status = 'deleted' then
    perform coffre.fail('Ce message n’est plus disponible.', 'NOT_FOUND');
  end if;
  if is_owner then return; end if;
  if m.moderation in ('removed','auto_hidden') then perform coffre.fail('Ce message n’est plus disponible.', 'NOT_FOUND'); end if;
  if is_sender and b.status <> 'suspended' then return; end if;
  if not m.published or not coffre.box_can_open(b, a, p->>'code') then
    perform coffre.fail('Ce message n’est plus disponible.', 'NOT_FOUND');
  end if;
  if b.read_policy = 'accounts' and a->>'uid' is null then
    perform coffre.fail('Connecte-toi pour lire les discussions de cette boîte.', 'ACCOUNT_REQUIRED');
  end if;
end $$;

create or replace function coffre.box_owner_card(b coffre.boxes) returns jsonb
language sql stable as $$
  select jsonb_build_object('handle', chill_handle, 'name', coalesce(nullif(display_name, ''), chill_handle), 'avatar', avatar_url)
    from public.profiles where user_id = b.owner_id
$$;

-- Représentation PUBLIQUE d'une boîte (aucun réglage interne, aucun identifiant de compte).
create or replace function coffre.box_public(b coffre.boxes) returns jsonb
language sql stable as $$
  select jsonb_build_object('id', b.id, 'slug', b.slug, 'title', b.title, 'description', b.description,
    'welcome', b.welcome, 'category', b.category, 'categories', to_jsonb(b.categories),
    'suggestions', to_jsonb(b.suggestions), 'cover_url', b.cover_url, 'visibility', b.visibility,
    'status', b.status, 'accepting', b.accepting and b.status = 'active', 'allow_guests', b.allow_guests,
    'allow_comments', b.allow_comments, 'allow_reactions', b.allow_reactions, 'allow_sharing', b.allow_sharing,
    'read_policy', b.read_policy, 'created_date', b.created_date, 'owner', coffre.box_owner_card(b))
$$;

-- Représentation d'un message : ne contient JAMAIS sender_key ni client_nonce.
create or replace function coffre.box_msg(m coffre.box_messages, actor text) returns jsonb
language sql stable as $$
  select jsonb_build_object('id', m.id, 'box_id', m.box_id, 'category', m.category, 'body', m.body,
    'author_type', m.author_type, 'published', m.published, 'published_at', m.published_at, 'pinned', m.pinned,
    'reaction_total', m.reaction_total, 'comment_count', m.comment_count, 'created_date', m.created_date,
    'myReaction', (select type from coffre.box_reactions r where r.target_type = 'message' and r.target_id = m.id and r.actor_key = actor),
    'ownerReply', (select c.body from coffre.box_comments c where c.message_id = m.id and c.author_type = 'owner'
                      and c.status = 'visible' order by c.created_date limit 1))
$$;

-- Retrait du fil (dépublication, suppression, changement de visibilité, suspension…)
create or replace function coffre.box_unfeed(bid uuid, mid uuid default null) returns void
language plpgsql as $$
declare ids uuid[];
begin
  select coalesce(array_agg(feed_post_id), '{}') into ids from coffre.box_messages
   where box_id = bid and (mid is null or id = mid) and feed_post_id is not null;
  delete from public.posts where id = any(ids);
  delete from coffre.record_owners where target_type = 'post' and target_id = any(ids);
end $$;

-- Une publication « boîte » du fil n'est qu'une porte vers la discussion : pas de second fil de discussion parallèle.
create or replace function coffre.trg_box_post_guard() returns trigger language plpgsql as $$
declare k text;
begin
  if tg_table_name = 'posts' then
    if new.kind = 'share' and new.shared_from->>'kind' = 'boite' then
      perform coffre.fail('Partage ce message depuis sa boîte.', 'FORBIDDEN');
    end if;
    return new;
  end if;
  if tg_table_name = 'comments' then select kind into k from public.posts where id = new.post_id;
  elsif new.target_type = 'post' then select kind into k from public.posts where id = new.target_id;
  end if;
  if k = 'boite' then perform coffre.fail('Participe directement dans la boîte.', 'FORBIDDEN'); end if;
  return new;
end $$;
drop trigger if exists box_post_guard on public.posts;
create trigger box_post_guard before insert on public.posts for each row execute function coffre.trg_box_post_guard();
drop trigger if exists box_comment_guard on public.comments;
create trigger box_comment_guard before insert on public.comments for each row execute function coffre.trg_box_post_guard();
drop trigger if exists box_reaction_guard on coffre.reactions;
create trigger box_reaction_guard before insert on coffre.reactions for each row execute function coffre.trg_box_post_guard();
drop trigger if exists box_favorite_guard on coffre.favorites;
create trigger box_favorite_guard before insert on coffre.favorites for each row execute function coffre.trg_box_post_guard();

-- Administration : compte en règle ET identité active Chill (vérifié ici, pas dans l'interface).
create or replace function coffre.box_admin_uid() returns uuid
language plpgsql as $$
declare u uuid := coffre.uid(); pr public.profiles;
begin
  pr := coffre.writable(u);
  if pr.identity_mode <> 'chill' then
    perform coffre.fail('Les boîtes se gèrent avec ton profil Chill. Passe en Chill pour continuer.', 'CHILL_ONLY');
  end if;
  return u;
end $$;

create or replace function coffre.box_mine(bid text, u uuid) returns coffre.boxes
language plpgsql as $$
declare b coffre.boxes;
begin
  begin
    select * into b from coffre.boxes where id = bid::uuid and owner_id = u and status <> 'deleted';
  exception when invalid_text_representation then b := null; end;
  if b.id is null then perform coffre.fail('Boîte introuvable.', 'NOT_FOUND'); end if;
  return b;
end $$;

-- Preuve de travail (invités) : un défi à usage unique, résolu par le navigateur.
create or replace function coffre.box_pow(p jsonb, gid uuid) returns void
language plpgsql as $$
declare ch coffre.box_challenges; zeros int := (select value::int from coffre.box_config where key = 'pow_hex_zeros');
begin
  delete from coffre.box_challenges c where c.id::text = p->>'challenge' and c.guest_id = gid
     and c.created_date > now() - interval '30 minutes' returning * into ch;
  if ch.id is null or left(encode(sha256(convert_to(ch.id::text || ':' || coalesce(p->>'solution', ''), 'UTF8')), 'hex'), zeros)
                      <> repeat('0', zeros) then
    perform coffre.fail('Vérification anti-robot échouée. Réessaie.', 'CHALLENGE');
  end if;
end $$;

-- ───────────── Propriétaire : créer / modifier ─────────────
create or replace function public.bois_box_save(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.box_admin_uid(); b coffre.boxes; bid text := nullif(p->>'id', '');
  v_title text := coffre.cap(p->>'title', 60); v_desc text := coffre.cap(p->>'description', 300);
  v_welcome text := coffre.cap(p->>'welcome', 200); v_cat text := p->>'category';
  cats text[] := '{}'; sugg text[] := '{}'; words text[] := '{}';
  cover text := coffre.cap(p->>'coverUrl', 500); vis text := coalesce(p->>'visibility', 'link');
  rp text := coalesce(p->>'readPolicy', 'all');
begin
  if bid is not null then b := coffre.box_mine(bid, u); end if;
  if b.status = 'closed' then perform coffre.fail('Cette boîte est fermée définitivement.', 'CLOSED'); end if;
  if char_length(v_title) < 3 then perform coffre.fail('Le nom de la boîte doit faire au moins 3 caractères.'); end if;
  if v_cat is null or not (v_cat = any(coffre.box_categories())) then perform coffre.fail('Choisis une catégorie principale.'); end if;
  if vis not in ('public','link','private') then perform coffre.fail('Visibilité inconnue.'); end if;
  if rp not in ('all','accounts') then perform coffre.fail('Réglage de lecture inconnu.'); end if;
  if jsonb_typeof(p->'categories') = 'array' then
    select coalesce(array_agg(distinct x), '{}') into cats from jsonb_array_elements_text(p->'categories') x
     where x = any(coffre.box_categories()) and x <> v_cat;
  end if;
  if jsonb_typeof(p->'suggestions') = 'array' then
    select coalesce(array_agg(s), '{}') into sugg from (
      select coffre.cap(x, 100) as s from jsonb_array_elements_text(p->'suggestions') x limit 6) q where s <> '';
  end if;
  if jsonb_typeof(p->'blockedWords') = 'array' then
    select coalesce(array_agg(s), '{}') into words from (
      select coffre.cap(x, 30) as s from jsonb_array_elements_text(p->'blockedWords') x limit 50) q where s <> '';
  end if;
  perform coffre.assert_clean(v_title || ' ' || v_desc || ' ' || v_welcome || ' ' || array_to_string(sugg, ' '));
  if coffre.box_screen(v_title || ' ' || v_desc || ' ' || v_welcome, '{}') = 'reject' then
    perform coffre.fail('Ce texte enfreint les règles de la communauté.', 'ABUSE');
  end if;
  -- couverture : uniquement une image envoyée dans le bucket public « avatars » (aucune adresse externe)
  if cover <> '' and cover is distinct from b.cover_url
     and cover !~* '^https://[a-z0-9.-]+/storage/v1/object/public/avatars/[0-9a-f-]{36}\.jpg$' then
    perform coffre.fail('L’image de couverture doit être envoyée depuis ta galerie.');
  end if;

  if b.id is null then
    perform pg_advisory_xact_lock(hashtext('box:' || u));
    if (select count(*) from coffre.boxes where owner_id = u and status <> 'deleted') >= 10 then
      perform coffre.fail('10 boîtes au maximum. Supprime-en une pour en créer une autre.', 'LIMIT');
    end if;
    perform coffre.hit(u, 'box_create', 5, interval '1 day', 'Tu as déjà créé 5 boîtes aujourd’hui.');
    insert into coffre.boxes (owner_id, slug, title, category)
    values (u, substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), v_title, v_cat) returning * into b;
    insert into coffre.box_invites (box_id, code) values (b.id, replace(gen_random_uuid()::text, '-', ''));
  end if;

  update coffre.boxes set
    title = v_title, description = v_desc, welcome = v_welcome, category = v_cat, categories = cats,
    suggestions = sugg, blocked_words = words, cover_url = cover, visibility = vis, read_policy = rp,
    accepting = coalesce((p->>'accepting')::boolean, accepting),
    allow_guests = coalesce((p->>'allowGuests')::boolean, allow_guests),
    allow_comments = coalesce((p->>'allowComments')::boolean, allow_comments),
    allow_reactions = coalesce((p->>'allowReactions')::boolean, allow_reactions),
    allow_sharing = coalesce((p->>'allowSharing')::boolean, allow_sharing),
    notify_messages = coalesce((p->>'notifyMessages')::boolean, notify_messages),
    notify_activity = coalesce((p->>'notifyActivity')::boolean, notify_activity)
  where id = b.id returning * into b;
  if b.visibility <> 'public' or b.read_policy <> 'all' then perform coffre.box_unfeed(b.id); end if;
  return jsonb_build_object('id', b.id, 'slug', b.slug);
end $$;

create or replace function public.bois_box_mine()
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.box_admin_uid();
begin
  return jsonb_build_object('items', coalesce((
    select jsonb_agg(coffre.box_public(b) || jsonb_build_object(
        'accepting', b.accepting, 'moderated', b.moderated, 'view_count', b.view_count, 'message_count', b.message_count,
        'notify_messages', b.notify_messages, 'notify_activity', b.notify_activity,
        'blocked_words', to_jsonb(b.blocked_words),
        'invite_code', (select code from coffre.box_invites where box_id = b.id),
        'unread', (select count(*) from coffre.box_messages m where m.box_id = b.id and m.state = 'inbox'
                     and m.read_at is null and m.moderation <> 'removed'),
        'published_count', (select count(*) from coffre.box_messages m where m.box_id = b.id and m.published and m.state <> 'deleted'))
      order by b.created_date desc)
    from coffre.boxes b where b.owner_id = u and b.status <> 'deleted'), '[]'));
end $$;

create or replace function public.bois_box_state(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.box_admin_uid(); b coffre.boxes := coffre.box_mine(p->>'id', u); act text := p->>'action';
begin
  if act in ('pause','resume') then
    if b.status <> 'active' then perform coffre.fail('La boîte n’est pas active.'); end if;
    update coffre.boxes set accepting = (act = 'resume') where id = b.id;
  elsif act = 'suspend' and b.status = 'active' then
    update coffre.boxes set status = 'suspended' where id = b.id;
    perform coffre.box_unfeed(b.id);
  elsif act = 'reactivate' and b.status = 'suspended' then
    if b.moderated then perform coffre.fail('Boîte suspendue par la modération : tu ne peux pas la réactiver.', 'FORBIDDEN'); end if;
    update coffre.boxes set status = 'active' where id = b.id;
  elsif act = 'close' and b.status <> 'closed' then
    if b.moderated then perform coffre.fail('Boîte suspendue par la modération.', 'FORBIDDEN'); end if;
    update coffre.boxes set status = 'closed', accepting = false where id = b.id;
    perform coffre.box_unfeed(b.id);
  elsif act = 'delete' then
    perform coffre.box_unfeed(b.id);
    update coffre.boxes set status = 'deleted', deleted_at = now() where id = b.id;
  else
    perform coffre.fail('Action impossible.');
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.bois_box_inbox(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.box_admin_uid(); b coffre.boxes := coffre.box_mine(p->>'id', u);
  tab text := coalesce(p->>'tab', 'all'); off int := greatest(coalesce((p->>'cursor')::int, 0), 0);
  items jsonb; n int;
begin
  select coalesce(jsonb_agg(coffre.box_msg(row(m.*)::coffre.box_messages, 'u:' || u) || jsonb_build_object(
            'state', m.state, 'read', m.read_at is not null, 'moderation', m.moderation, 'in_feed', m.feed_post_id is not null,
            'blocked', exists (select 1 from coffre.box_blocks k where k.owner_id = u and k.actor_key = m.sender_key))
          order by m.pinned desc, m.created_date desc), '[]'), count(*)
    into items, n
    from (select * from coffre.box_messages x
           where x.box_id = b.id and x.state <> 'deleted' and x.moderation <> 'removed'
             and case tab
                   when 'unread' then x.read_at is null and x.state = 'inbox'
                   when 'published' then x.published
                   when 'archived' then x.state = 'archived'
                   when 'flagged' then x.moderation in ('held','auto_hidden') or x.report_count > 0
                   when 'one' then x.id::text = p->>'messageId'
                   else x.state = 'inbox' end
           order by x.pinned desc, x.created_date desc offset off limit 31) m;
  if n > 30 then items := items - 30; end if;
  return jsonb_build_object('items', items, 'nextCursor', case when n > 30 then off + 30 end,
    'counts', (select jsonb_build_object(
        'all', count(*) filter (where state = 'inbox'),
        'unread', count(*) filter (where state = 'inbox' and read_at is null),
        'published', count(*) filter (where published),
        'archived', count(*) filter (where state = 'archived'),
        'flagged', count(*) filter (where moderation in ('held','auto_hidden') or report_count > 0))
      from coffre.box_messages where box_id = b.id and state <> 'deleted' and moderation <> 'removed'));
end $$;

create or replace function public.bois_box_message_action(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.box_admin_uid(); m coffre.box_messages; b coffre.boxes; act text := p->>'action';
  po public.posts; pr public.profiles; who jsonb;
begin
  begin select * into m from coffre.box_messages where id = (p->>'messageId')::uuid;
  exception when invalid_text_representation then m := null; end;
  if m.id is null or m.state = 'deleted' or m.moderation = 'removed' then perform coffre.fail('Message introuvable.', 'NOT_FOUND'); end if;
  b := coffre.box_mine(m.box_id::text, u);   -- isole les boîtes entre propriétaires

  if act = 'read' then
    update coffre.box_messages set read_at = coalesce(read_at, now()) where id = m.id;
  elsif act = 'publish' then
    if b.status <> 'active' then perform coffre.fail('La boîte n’est pas active.'); end if;
    if m.moderation = 'auto_hidden' then perform coffre.fail('Ce message a été signalé : il attend la modération.', 'FORBIDDEN'); end if;
    if m.moderation = 'held' then perform coffre.fail('Vérifie d’abord ce message (« C’est acceptable ») avant de le publier.', 'HELD'); end if;
    update coffre.box_messages set published = true, published_at = coalesce(published_at, now()), state = 'inbox',
           read_at = coalesce(read_at, now()) where id = m.id;
    if coalesce((p->>'toFeed')::boolean, false) and m.feed_post_id is null then
      if b.visibility <> 'public' or b.read_policy <> 'all' then
        perform coffre.fail('Seule une boîte publique, lisible par tous, peut alimenter le fil.', 'FORBIDDEN');
      end if;
      perform coffre.hit(u, 'post', 8, interval '1 hour', 'Tu publies très vite. Attends un peu.');
      select * into pr from public.profiles where user_id = u;
      who := coffre.persona(pr, 'chill');
      insert into public.posts (kind, body, author_kind, author_handle, author_name, author_avatar, community, shared_from)
      values ('boite', '', 'chill', who->>'handle', who->>'name', who->>'avatar', pr.community,
        jsonb_build_object('kind', 'boite', 'slug', b.slug, 'box_title', b.title, 'message_id', m.id,
                           'category', m.category, 'excerpt', left(m.body, 400), 'author_type', m.author_type))
      returning * into po;
      insert into coffre.record_owners (user_id, target_type, target_id) values (u, 'post', po.id);
      update coffre.box_messages set feed_post_id = po.id where id = m.id;
    end if;
  elsif act = 'unpublish' then
    perform coffre.box_unfeed(b.id, m.id);
    update coffre.box_messages set published = false, pinned = false where id = m.id;
  elsif act = 'archive' then
    perform coffre.box_unfeed(b.id, m.id);
    update coffre.box_messages set state = 'archived', published = false, pinned = false where id = m.id;
  elsif act = 'unarchive' then
    update coffre.box_messages set state = 'inbox' where id = m.id;
  elsif act = 'delete' then
    perform coffre.box_unfeed(b.id, m.id);
    update coffre.box_messages set state = 'deleted', published = false, pinned = false, deleted_at = now() where id = m.id;
  elsif act = 'approve' then
    update coffre.box_messages set moderation = 'ok' where id = m.id and moderation = 'held';
  elsif act = 'pin' then
    if not m.published then perform coffre.fail('Publie d’abord ce message.'); end if;
    if (select count(*) from coffre.box_messages where box_id = b.id and pinned) >= 3 then
      perform coffre.fail('3 publications épinglées au maximum.', 'LIMIT');
    end if;
    update coffre.box_messages set pinned = true where id = m.id;
  elsif act = 'unpin' then
    update coffre.box_messages set pinned = false where id = m.id;
  elsif act = 'block' then
    insert into coffre.box_blocks (owner_id, actor_key, ip_hash, note)
    values (u, m.sender_key,
      coalesce((select ip_hash from coffre.box_guests where 'g:' || id = m.sender_key), ''), left(m.body, 60))
    on conflict (owner_id, actor_key) do nothing;
  else
    perform coffre.fail('Action inconnue.');
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- Bloquer l'auteur anonyme d'un commentaire (sans jamais savoir qui c'est) ; lister ; débloquer.
create or replace function public.bois_box_blocks(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.box_admin_uid(); act text := coalesce(p->>'action', 'list'); c coffre.box_comments;
begin
  if act = 'block_comment' then
    select cm.* into c from coffre.box_comments cm
      join coffre.box_messages m on m.id = cm.message_id
      join coffre.boxes b on b.id = m.box_id and b.owner_id = u
     where cm.id = (p->>'commentId')::uuid;
    if c.id is null or c.author_type = 'owner' then perform coffre.fail('Commentaire introuvable.', 'NOT_FOUND'); end if;
    insert into coffre.box_blocks (owner_id, actor_key, ip_hash, note)
    values (u, c.actor_key, coalesce((select ip_hash from coffre.box_guests where 'g:' || id = c.actor_key), ''), left(c.body, 60))
    on conflict (owner_id, actor_key) do nothing;
    update coffre.box_comments set status = 'removed' where id = c.id;
    update coffre.box_messages set comment_count = (select count(*) from coffre.box_comments x
       where x.message_id = c.message_id and x.status = 'visible') where id = c.message_id;
  elsif act = 'remove_comment' then
    select cm.* into c from coffre.box_comments cm
      join coffre.box_messages m on m.id = cm.message_id
      join coffre.boxes b on b.id = m.box_id and b.owner_id = u
     where cm.id = (p->>'commentId')::uuid;
    if c.id is null then perform coffre.fail('Commentaire introuvable.', 'NOT_FOUND'); end if;
    update coffre.box_comments set status = 'removed' where id = c.id;
    update coffre.box_messages set comment_count = (select count(*) from coffre.box_comments x
       where x.message_id = c.message_id and x.status = 'visible') where id = c.message_id;
  elsif act = 'unblock' then
    delete from coffre.box_blocks where id = (p->>'id')::uuid and owner_id = u;
  end if;
  return jsonb_build_object('items', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'note', note,
      'created_date', created_date) order by created_date desc) from coffre.box_blocks where owner_id = u), '[]'));
end $$;

-- Autorisations d'une boîte privée : invités par pseudo Chill, lien secret renouvelable.
create or replace function public.bois_box_access(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.box_admin_uid(); b coffre.boxes := coffre.box_mine(p->>'id', u); act text := coalesce(p->>'action', 'list');
  h text := lower(regexp_replace(btrim(coalesce(p->>'handle', '')), '^@+', '')); t uuid;
begin
  if act in ('add','remove') then
    select user_id into t from public.profiles where chill_handle = h and status = 'active';
    if t is null then perform coffre.fail('Aucun profil Chill ne porte ce nom.', 'NOT_FOUND'); end if;
    if act = 'add' then
      perform coffre.hit(u, 'box_invite', 100, interval '1 day', 'Trop d’invitations aujourd’hui.');
      insert into coffre.box_access (box_id, user_id) values (b.id, t) on conflict do nothing;
      if t <> u and b.visibility = 'private' then
        perform coffre.notify(t, 'chill', 'box_invite', 'Tu as été invité dans la boîte « ' || b.title || ' ».', '/b/' || b.slug);
      end if;
    else
      delete from coffre.box_access where box_id = b.id and user_id = t;
    end if;
  elsif act = 'rotate' then
    update coffre.box_invites set code = replace(gen_random_uuid()::text, '-', '') where box_id = b.id;
    if coalesce((p->>'revokeAll')::boolean, false) then delete from coffre.box_access where box_id = b.id; end if;
  end if;
  return jsonb_build_object('code', (select code from coffre.box_invites where box_id = b.id),
    'members', coalesce((select jsonb_agg(jsonb_build_object('handle', pr.chill_handle) order by a.created_date)
        from coffre.box_access a join public.profiles pr on pr.user_id = a.user_id where a.box_id = b.id), '[]'));
end $$;

create or replace function public.bois_box_explore(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid(); cat text := nullif(p->>'category', '');
begin
  return jsonb_build_object('items', coalesce((select jsonb_agg(coffre.box_public(row(b.*)::coffre.boxes) order by b.created_date desc) from (
      select * from coffre.boxes b where b.visibility = 'public' and b.status = 'active' and coffre.box_owner_ok(b)
        and (cat is null or b.category = cat or cat = any(b.categories))
      order by b.created_date desc limit 40) b), '[]'));
end $$;

-- ───────────── Public (avec ou sans compte) ─────────────

create or replace function public.bois_box_guest_start()
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare tok text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''); ip text := coffre.box_ip_hash();
begin
  if ip <> '' then
    perform coffre.box_hit('ip:' || ip, 'guest', 40, interval '1 day', 'Trop de sessions invitées depuis ce réseau aujourd’hui.');
  end if;
  perform coffre.box_hit('all', 'guest', 2000, interval '1 hour', 'Le bois est très sollicité. Réessaie dans un moment.');
  insert into coffre.box_guests (token_hash, ip_hash) values (encode(sha256(convert_to(tok, 'UTF8')), 'hex'), ip);
  return jsonb_build_object('token', tok);
end $$;

create or replace function public.bois_box_challenge(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare g uuid := coffre.box_guest_id(p->>'guest'); c uuid;
begin
  if g is null then perform coffre.fail('Session invitée absente. Recharge la page.', 'NO_GUEST'); end if;
  perform coffre.box_hit('g:' || g, 'challenge', 60, interval '1 hour', 'Trop de tentatives. Patiente un peu.');
  insert into coffre.box_challenges (guest_id) values (g) returning id into c;
  return jsonb_build_object('challenge', c, 'zeros', (select value::int from coffre.box_config where key = 'pow_hex_zeros'));
end $$;

create or replace function public.bois_box_view(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  a jsonb := coffre.box_actor(p); b coffre.boxes := coffre.box_load(p, a); u uuid := (a->>'uid')::uuid;
  owner boolean; visitor text; inserted int; msgs jsonb := '[]'; locked boolean; off int; n int;
begin
  owner := coalesce(u = b.owner_id, false);
  -- une invitation valable devient une autorisation durable pour un compte
  if u is not null and not owner and b.visibility = 'private'
     and exists (select 1 from coffre.box_invites where box_id = b.id and code = p->>'code') then
    insert into coffre.box_access (box_id, user_id) values (b.id, u) on conflict do nothing;
  end if;
  visitor := coalesce(a->>'key', nullif('ip:' || coffre.box_ip_hash(), 'ip:'));
  if not owner and visitor is not null then
    insert into coffre.box_views (box_id, visitor) values (b.id, visitor) on conflict do nothing;
    get diagnostics inserted = row_count;
    if inserted > 0 then update coffre.boxes set view_count = view_count + 1 where id = b.id; end if;
  end if;
  locked := b.read_policy = 'accounts' and u is null;
  off := greatest(coalesce((p->>'cursor')::int, 0), 0);
  if not locked then
    select coalesce(jsonb_agg(coffre.box_msg(row(m.*)::coffre.box_messages, a->>'key') order by m.pinned desc, m.published_at desc), '[]'), count(*)
      into msgs, n
      from (select * from coffre.box_messages x where x.box_id = b.id and x.published and x.state <> 'deleted'
              and x.moderation in ('ok','held')
             order by x.pinned desc, x.published_at desc offset off limit 21) m;
    if n > 20 then msgs := msgs - 20; end if;
  end if;
  return jsonb_build_object('box', coffre.box_public(b), 'messages', msgs, 'locked', locked,
    'nextCursor', case when n > 20 then off + 20 end,
    'viewer', jsonb_build_object('isOwner', owner, 'signedIn', u is not null,
       'boxId', case when owner then b.id end));
end $$;

create or replace function public.bois_box_thread(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare a jsonb := coffre.box_actor(p); t record;
begin
  t := coffre.box_thread_load(p, a);
  return jsonb_build_object(
    'box', coffre.box_public(t.b),
    'message', coffre.box_msg(t.m, a->>'key'),
    'viewer', jsonb_build_object('isOwner', t.is_owner, 'isSender', t.is_sender, 'signedIn', a->>'uid' is not null),
    'comments', coalesce((select jsonb_agg(jsonb_build_object(
          'id', c.id, 'parent_id', c.parent_id, 'depth', c.depth,
          'body', case when c.status = 'visible' then c.body else '' end, 'removed', c.status <> 'visible',
          'author_type', c.author_type, 'author_handle', c.author_handle, 'author_name', c.author_name,
          'author_avatar', c.author_avatar, 'reaction_total', c.reaction_total, 'created_date', c.created_date,
          'mine', c.actor_key = a->>'key',
          'myReaction', (select type from coffre.box_reactions r where r.target_type = 'comment' and r.target_id = c.id and r.actor_key = a->>'key'))
        order by c.created_date) from (select * from coffre.box_comments where message_id = (t.m).id order by created_date limit 300) c), '[]'));
end $$;

create or replace function public.bois_box_send(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  a jsonb := coffre.box_actor(p); b coffre.boxes := coffre.box_load(p, a); u uuid := (a->>'uid')::uuid;
  v_body text; cat text := coalesce(p->>'category', ''); nonce text := coffre.cap(p->>'nonce', 60);
  verdict text; m coffre.box_messages; ip text := coffre.box_ip_hash(); akey text;
begin
  if u is not null and u = b.owner_id then perform coffre.fail('Tu ne peux pas écrire dans ta propre boîte.', 'SELF'); end if;
  if coalesce(p->>'website', '') <> '' then return jsonb_build_object('ok', true); end if;   -- piège à robots
  a := coffre.box_writer(p, b); akey := a->>'key';
  if b.status <> 'active' or not b.accepting then perform coffre.fail('Cette boîte ne reçoit plus de messages pour le moment.', 'CLOSED'); end if;
  if nonce = '' then perform coffre.fail('Requête incomplète.'); end if;
  -- double envoi : même identifiant de tentative → même réponse, un seul message
  select * into m from coffre.box_messages where sender_key = akey and client_nonce = nonce;
  if found then return jsonb_build_object('ok', true, 'messageId', m.id, 'duplicate', true); end if;
  if not (cat = b.category or cat = any(b.categories)) then cat := b.category; end if;
  v_body := coffre.box_text(p->>'body', 1000, 'Le message');
  verdict := coffre.box_screen(v_body, b.blocked_words);
  if verdict = 'reject' then
    perform coffre.fail('Ce message contient une menace ou une incitation à la violence : il ne peut pas être envoyé.', 'ABUSE');
  end if;
  select * into m from coffre.box_messages where sender_key = akey and box_id = b.id and body = v_body
     and created_date > now() - interval '1 day' limit 1;
  if found then return jsonb_build_object('ok', true, 'messageId', m.id, 'duplicate', true); end if;

  if u is null then
    perform coffre.box_pow(p, (a->>'gid')::uuid);
    perform coffre.box_hit(akey, 'send', 8, interval '1 hour', 'Tu envoies beaucoup de messages. Patiente un peu.');
    perform coffre.box_hit(akey, 'send:' || b.id, 3, interval '1 hour', 'Tu as déjà écrit plusieurs fois à cette boîte. Patiente un peu.');
    if ip <> '' then
      perform coffre.box_hit('ip:' || ip, 'send', 30, interval '1 hour', 'Trop de messages depuis ce réseau. Réessaie plus tard.');
    end if;
    perform coffre.box_hit('box:' || b.id, 'guest_send', 120, interval '1 hour', 'Cette boîte reçoit énormément de messages. Réessaie plus tard.');
  else
    perform coffre.hit(u, 'box_send', 20, interval '1 hour', 'Tu envoies beaucoup de messages. Patiente un peu.');
    perform coffre.hit(u, 'box_send:' || b.id, 6, interval '1 hour', 'Tu as déjà écrit plusieurs fois à cette boîte. Patiente un peu.');
  end if;

  -- expéditeur bloqué : réponse normale, rien n'est enregistré
  if coffre.box_blocked(b, a) then return jsonb_build_object('ok', true); end if;

  insert into coffre.box_messages (box_id, category, body, author_type, moderation, sender_key, client_nonce)
  values (b.id, cat, v_body, case when u is null then 'guest' else 'mesquin' end, verdict, akey, nonce)
  returning * into m;
  if u is not null then insert into coffre.record_owners (user_id, target_type, target_id) values (u, 'box_message', m.id); end if;
  update coffre.boxes set message_count = message_count + 1 where id = b.id;
  if b.notify_messages and not exists (select 1 from coffre.notifications
       where user_id = b.owner_id and type = 'box_message' and link = '/moi/boites/' || b.id and not read) then
    perform coffre.notify(b.owner_id, 'chill', 'box_message', 'Nouveau message dans ta boîte « ' || b.title || ' ».', '/moi/boites/' || b.id);
  end if;
  return jsonb_build_object('ok', true, 'messageId', m.id);
end $$;

create or replace function public.bois_box_comment(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  a jsonb := coffre.box_actor(p); t record; b coffre.boxes; m coffre.box_messages; u uuid; key text;
  par coffre.box_comments; c coffre.box_comments; pr public.profiles; v_body text; d int := 0;
  kind text; handle text; nm text; av text; mk coffre.box_masks; powner uuid; sowner uuid; lnk text;
begin
  t := coffre.box_thread_load(p, a); b := t.b; m := t.m;
  if t.is_owner then
    u := coffre.box_admin_uid();               -- le concerné répond avec son profil Chill, jamais sous masque
    a := jsonb_build_object('uid', u, 'key', 'u:' || u);
  else
    a := coffre.box_writer(p, b);
    if not m.published then perform coffre.fail('Cette discussion n’est pas ouverte.', 'FORBIDDEN'); end if;
    if not b.allow_comments then perform coffre.fail('Les commentaires sont désactivés.', 'FORBIDDEN'); end if;
    if b.status <> 'active' then perform coffre.fail('Cette boîte est fermée.', 'CLOSED'); end if;
    if coffre.box_blocked(b, a) then perform coffre.fail('Action impossible.', 'FORBIDDEN'); end if;
    u := (a->>'uid')::uuid;
  end if;
  key := a->>'key';
  v_body := coffre.box_text(p->>'body', 1000, 'Le commentaire');
  if coffre.box_screen(v_body, case when t.is_owner then '{}'::text[] else b.blocked_words end) = 'reject'
     or (not t.is_owner and coffre.box_screen(v_body, b.blocked_words) = 'held') then
    perform coffre.fail('Ce commentaire enfreint les règles de cette boîte.', 'ABUSE');
  end if;
  if nullif(p->>'parentId', '') is not null then
    select * into par from coffre.box_comments where id = (p->>'parentId')::uuid and message_id = m.id and status = 'visible';
    if not found then perform coffre.fail('Commentaire parent introuvable.', 'NOT_FOUND'); end if;
    if par.depth >= 2 then perform coffre.fail('Profondeur maximale atteinte : réponds plus haut.', 'DEPTH_EXCEEDED'); end if;
    d := par.depth + 1;
  end if;
  if exists (select 1 from coffre.box_comments where message_id = m.id and actor_key = key and body = v_body
              and created_date > now() - interval '2 minutes') then
    perform coffre.fail('Ce commentaire vient déjà d’être publié.', 'DUPLICATE');
  end if;
  if u is null then
    perform coffre.box_pow(p, (a->>'gid')::uuid);
    perform coffre.box_hit(key, 'comment', 15, interval '1 hour', 'Tu commentes très vite. Patiente un peu.');
    perform coffre.box_hit('box:' || b.id, 'guest_comment', 300, interval '1 hour', 'La discussion est très animée. Réessaie plus tard.');
  else perform coffre.hit(u, 'comment', 30, interval '1 hour', 'Tu commentes très vite. Respire un instant.'); end if;

  if t.is_owner then
    select * into pr from public.profiles where user_id = u;
    kind := 'owner'; handle := pr.chill_handle; nm := coalesce(nullif(pr.display_name, ''), pr.chill_handle); av := pr.avatar_url;
  else
    insert into coffre.box_masks (message_id, actor_key, alias, avatar)
    values (m.id, key, coffre.random_alias(), coffre.random_glyph()) on conflict (message_id, actor_key) do nothing;
    select * into mk from coffre.box_masks where message_id = m.id and actor_key = key;
    kind := case when u is null then 'guest' else 'mesquin' end;
    handle := mk.alias; nm := case when u is null then 'Mesquin invité' else 'Mesquin' end; av := mk.avatar;
  end if;
  insert into coffre.box_comments (message_id, parent_id, depth, body, author_type, author_handle, author_name, author_avatar, actor_key)
  values (m.id, par.id, d, v_body, kind, handle, nm, av, key) returning * into c;
  if u is not null then insert into coffre.record_owners (user_id, target_type, target_id) values (u, 'box_comment', c.id); end if;
  update coffre.box_messages set comment_count = comment_count + 1 where id = m.id;

  lnk := '/b/' || b.slug || '/m/' || m.id;
  if par.id is not null and par.actor_key like 'u:%' and par.actor_key <> key then
    powner := substr(par.actor_key, 3)::uuid;
    if powner <> b.owner_id then
      perform coffre.notify(powner, 'mesquin', 'box_reply', 'Quelqu’un a répondu à ton commentaire dans une boîte.', lnk);
    end if;
  end if;
  if m.sender_key like 'u:%' then sowner := substr(m.sender_key, 3)::uuid; end if;
  if t.is_owner then
    if sowner is not null then
      perform coffre.notify(sowner, 'mesquin', 'box_owner_reply', 'Le concerné a répondu à un message que tu as envoyé.', lnk);
    end if;
    if powner = b.owner_id then powner := null; end if;
  elsif b.notify_activity then
    perform coffre.notify(b.owner_id, 'chill', case when par.actor_key = 'u:' || b.owner_id then 'box_reply' else 'box_comment' end,
      case when par.actor_key = 'u:' || b.owner_id then 'Quelqu’un a répondu à ta réponse dans ta boîte.'
           else 'Nouveau commentaire sur un message publié de ta boîte.' end, lnk);
  end if;
  return jsonb_build_object('ok', true, 'id', c.id);
end $$;

create or replace function public.bois_box_react(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  a jsonb := coffre.box_actor(p); t record; b coffre.boxes; m coffre.box_messages; tt text := p->>'targetType';
  tid uuid; ty text := p->>'type'; ex coffre.box_reactions; mine text; total int; key text;
begin
  t := coffre.box_thread_load(p, a); b := t.b; m := t.m;
  if t.is_owner then perform coffre.writable((a->>'uid')::uuid); else a := coffre.box_writer(p, b); end if;
  key := a->>'key';
  if not b.allow_reactions then perform coffre.fail('Les réactions sont désactivées.', 'FORBIDDEN'); end if;
  if b.status <> 'active' then perform coffre.fail('Cette boîte est fermée.', 'CLOSED'); end if;
  if not m.published then perform coffre.fail('Cette discussion n’est pas ouverte.', 'FORBIDDEN'); end if;
  if not t.is_owner and coffre.box_blocked(b, a) then perform coffre.fail('Action impossible.', 'FORBIDDEN'); end if;
  if ty is not null and ty not in ('like','approve','laugh','hot','surprised','think') then perform coffre.fail('Réaction inconnue.'); end if;
  if tt = 'message' then tid := m.id;
  elsif tt = 'comment' then
    select id into tid from coffre.box_comments where id = (p->>'commentId')::uuid and message_id = m.id and status = 'visible';
  end if;
  if tid is null then perform coffre.fail('Contenu introuvable.', 'NOT_FOUND'); end if;
  select * into ex from coffre.box_reactions where target_type = tt and target_id = tid and actor_key = key;
  if found and (ty is null or ex.type = ty) then
    delete from coffre.box_reactions where target_type = tt and target_id = tid and actor_key = key;
  elsif found then
    update coffre.box_reactions set type = ty where target_type = tt and target_id = tid and actor_key = key;
    mine := ty;
  elsif ty is not null then
    perform coffre.box_hit(key, 'react', 120, interval '1 hour', 'Trop de réactions d’affilée.');
    insert into coffre.box_reactions (target_type, target_id, actor_key, type) values (tt, tid, key, ty) on conflict do nothing;
    mine := ty;
    if tt = 'message' and not t.is_owner and b.notify_activity and not exists (select 1 from coffre.notifications
         where user_id = b.owner_id and type = 'box_reaction' and link = '/b/' || b.slug || '/m/' || m.id and not read) then
      perform coffre.notify(b.owner_id, 'chill', 'box_reaction', 'Des réactions arrivent sur un message de ta boîte.', '/b/' || b.slug || '/m/' || m.id);
    end if;
  end if;
  select count(*) into total from coffre.box_reactions where target_type = tt and target_id = tid;
  if tt = 'message' then update coffre.box_messages set reaction_total = total where id = tid;
  else update coffre.box_comments set reaction_total = total where id = tid; end if;
  return jsonb_build_object('total', total, 'mine', mine);
end $$;

create or replace function public.bois_box_report(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  a jsonb := coffre.box_actor(p); tt text := p->>'targetType'; rs text := p->>'reason'; t record; b coffre.boxes;
  tid uuid; lbl text; hdl text; prio int; cnt int; threshold int; u uuid := (a->>'uid')::uuid; rid uuid; key text := a->>'key';
begin
  if key is null then perform coffre.fail('Session invitée absente. Recharge la page.', 'NO_GUEST'); end if;
  if rs is null or rs not in ('harcelement','doxxing','menaces','usurpation','contenu_intime','arnaque','spam','illegal','mineur','autre') then
    perform coffre.fail('Motif inconnu.');
  end if;
  if tt = 'box' then
    b := coffre.box_load(p, a); tid := b.id; lbl := b.title || ' — ' || b.description; hdl := coffre.box_owner_card(b)->>'handle';
  elsif tt in ('box_message','box_comment') then
    t := coffre.box_thread_load(p, a); b := t.b;
    if tt = 'box_message' then tid := (t.m).id; lbl := (t.m).body; hdl := 'anonyme';
    else
      select id, body, author_handle into tid, lbl, hdl from coffre.box_comments
       where id = (p->>'commentId')::uuid and message_id = (t.m).id;
    end if;
  end if;
  if tid is null then perform coffre.fail('Contenu introuvable.', 'NOT_FOUND'); end if;
  begin insert into coffre.box_report_dedup (actor_key, target_type, target_id) values (key, tt, tid);
  exception when unique_violation then return jsonb_build_object('ok', true, 'duplicate', true); end;
  if u is null then perform coffre.box_hit(key, 'report', 5, interval '1 day', 'Trop de signalements aujourd’hui.');
  else perform coffre.writable(u); perform coffre.hit(u, 'report', 30, interval '1 day', 'Trop de signalements aujourd’hui.'); end if;
  prio := case when rs in ('menaces','mineur','contenu_intime','doxxing') then 3 else 1 end;
  insert into public.reports (target_type, target_id, target_label, target_handle, reason, details, priority)
  values (tt, tid, left(coalesce(lbl, ''), 200), coalesce(hdl, ''), rs, coffre.cap(p->>'details', 500), prio) returning id into rid;
  if u is not null then insert into coffre.report_reporters (report_id, user_id) values (rid, u); end if;
  -- masquage automatique : seuls les signalements de COMPTES comptent (un invité est trop facile à multiplier)
  if u is not null then
    threshold := case when rs in ('mineur','contenu_intime') then 1 else 3 end;
    if tt = 'box_message' then
      update coffre.box_messages set report_count = report_count + 1 where id = tid returning report_count into cnt;
      if cnt >= threshold then
        update coffre.box_messages set moderation = 'auto_hidden' where id = tid and moderation <> 'removed';
        perform coffre.box_unfeed(b.id, tid);
        perform coffre.notify(b.owner_id, 'chill', 'box_moderation', 'Un message de ta boîte a été masqué en attendant la modération.', '/moi/boites/' || b.id);
      end if;
    elsif tt = 'box_comment' then
      update coffre.box_comments set report_count = report_count + 1 where id = tid returning report_count into cnt;
      if cnt >= threshold then update coffre.box_comments set status = 'auto_hidden' where id = tid and status = 'visible'; end if;
    end if;
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- Les messages que J'AI envoyés (compte, ou jeton invité de cet appareil). Visible uniquement par moi.
create or replace function public.bois_box_sent(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare a jsonb := coffre.box_actor(p); slug_f text := nullif(lower(coalesce(p->>'slug', '')), '');
begin
  return jsonb_build_object('items', coalesce((select jsonb_agg(x.j order by x.d desc) from (
     select jsonb_build_object('id', m.id, 'body', m.body, 'created_date', m.created_date, 'slug', b.slug,
              'box_title', b.title, 'published', m.published,
              'replied', exists (select 1 from coffre.box_comments c where c.message_id = m.id and c.author_type = 'owner' and c.status = 'visible')) as j,
            m.created_date as d
       from coffre.box_messages m join coffre.boxes b on b.id = m.box_id
      where (m.sender_key = a->>'key' or m.sender_key = 'g:' || (a->>'gid'))
        and m.state <> 'deleted' and m.moderation <> 'removed' and b.status in ('active','closed')
        and (slug_f is null or b.slug = slug_f)
      order by m.created_date desc limit 30) x), '[]'));
end $$;

-- Aperçu PUBLIC pour WhatsApp / Facebook… : jamais de texte de message, rien pour une boîte privée.
create or replace function public.bois_box_preview(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = public, coffre, pg_temp as $$
declare b coffre.boxes; o jsonb; s text := lower(coalesce(p->>'slug', ''));
begin
  select * into b from coffre.boxes where slug = s and status = 'active';
  if not found or b.visibility = 'private' or not coffre.box_owner_ok(b) then
    return jsonb_build_object('ok', false, 'card', 'app', 'path', '/b/' || regexp_replace(s, '[^a-z0-9]', '', 'g'),
      'title', 'LE BOIS — Boîte à bois', 'description', 'Envoie un message anonyme sur LE BOIS. Viens, on fend le bois.');
  end if;
  o := coffre.box_owner_card(b);
  return jsonb_build_object('ok', true, 'card', 'boite', 'path', '/b/' || b.slug,
    'title', '🪵 ' || coffre.excerpt(b.title, 80) || ' — boîte à bois de ' || (o->>'name'),
    'description', 'Envoie-lui un message anonyme. Ton nom n’est pas demandé et ne lui sera pas montré.');
end $$;

-- ───────────── Modération : la résolution d'un signalement sait désormais traiter les boîtes ─────────────
create or replace function public.bois_admin_resolve(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.uid(); r public.reports; act text := p->>'action'; note text := coffre.cap(p->>'note', 300);
  owner uuid; res text; bid uuid;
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
    elsif r.target_type = 'box_message' then
      update coffre.box_messages set moderation = 'ok', report_count = 0 where id = r.target_id and moderation = 'auto_hidden';
    elsif r.target_type = 'box_comment' then
      update coffre.box_comments set status = 'visible', report_count = 0 where id = r.target_id and status = 'auto_hidden';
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
    if r.target_type = 'box' then select owner_id into owner from coffre.boxes where id = r.target_id;
    else select user_id into owner from coffre.record_owners where target_type = r.target_type and target_id = r.target_id; end if;
    if owner is not null then
      if act = 'suspend' then
        update public.profiles set status = 'suspended', suspended_until = now() + interval '7 days' where user_id = owner;
        perform coffre.notify(owner, 'system', 'sanction',
          'Ton compte est suspendu 7 jours après un signalement confirmé.', '/moi/confidentialite');
      else
        update public.profiles set status = 'banned' where user_id = owner;
      end if;
    elsif r.target_type = 'box_message' then
      update coffre.box_guests g set banned = true from coffre.box_messages m where m.id = r.target_id and m.sender_key = 'g:' || g.id;
    elsif r.target_type = 'box_comment' then
      update coffre.box_guests g set banned = true from coffre.box_comments c where c.id = r.target_id and c.actor_key = 'g:' || g.id;
    end if;
    if r.target_type = 'post' then update public.posts set status = 'removed' where id = r.target_id;
    elsif r.target_type = 'comment' then update public.comments set status = 'removed' where id = r.target_id;
    elsif r.target_type = 'message' then update public.messages set deleted = true where id = r.target_id; end if;
    res := coalesce(nullif(note, ''), act);
  end if;

  -- contenus des boîtes : retrait / restauration
  if r.target_type = 'box_message' and act <> 'dismiss' then
    select box_id into bid from coffre.box_messages where id = r.target_id;
    if act = 'restore' then
      update coffre.box_messages set moderation = 'ok', report_count = 0 where id = r.target_id;
    else
      perform coffre.box_unfeed(bid, r.target_id);
      update coffre.box_messages set moderation = 'removed', published = false, pinned = false where id = r.target_id;
      perform coffre.notify(owner_id, 'chill', 'box_moderation', 'La modération a retiré un message de ta boîte.', '/moi/boites/' || id)
        from coffre.boxes where id = bid;
    end if;
  elsif r.target_type = 'box_comment' and act <> 'dismiss' then
    update coffre.box_comments set status = case when act = 'restore' then 'visible' else 'removed' end where id = r.target_id;
    update coffre.box_messages m set comment_count = (select count(*) from coffre.box_comments x where x.message_id = m.id and x.status = 'visible')
     where m.id = (select message_id from coffre.box_comments where id = r.target_id);
  elsif r.target_type = 'box' and act <> 'dismiss' then
    if act = 'restore' then
      update coffre.boxes set status = 'active', moderated = false where id = r.target_id and moderated;
    else
      perform coffre.box_unfeed(r.target_id);
      update coffre.boxes set status = 'suspended', moderated = true where id = r.target_id and status <> 'deleted';
      perform coffre.notify(owner_id, 'chill', 'box_moderation', 'La modération a suspendu ta boîte « ' || title || ' ».', '/moi/boites/' || id)
        from coffre.boxes where id = r.target_id;
    end if;
  end if;

  -- tous les signalements ouverts sur la même cible sont clos ensemble
  update public.reports set status = case when act = 'dismiss' then 'dismissed' else 'actioned' end, resolution = res
   where target_type = r.target_type and target_id = r.target_id and status in ('open','reviewing');
  insert into coffre.audit_log (admin_id, action, detail)
  values (u, 'resolve_' || act, jsonb_build_object('report', r.id, 'target_type', r.target_type, 'target_id', r.target_id));
  return jsonb_build_object('ok', true);
end $$;

-- ───────────── Données personnelles : l'export inclut les boîtes ─────────────
create or replace function public.bois_box_export()
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare u uuid := coffre.uid(); chill boolean;
begin
  -- les messages REÇUS ne s'exportent que depuis Chill (même règle que la boîte de réception)
  chill := exists (select 1 from public.profiles where user_id = u and identity_mode = 'chill');
  return jsonb_build_object(
    'note_boites', case when not chill then 'Passe en Chill pour exporter tes boîtes et les messages reçus.' end,
    'mes_boites', coalesce((select jsonb_agg(jsonb_build_object('nom', b.title, 'description', b.description,
        'visibilite', b.visibility, 'date', b.created_date,
        'messages_recus', coalesce((select jsonb_agg(jsonb_build_object('texte', m.body, 'publie', m.published, 'date', m.created_date))
             from coffre.box_messages m where m.box_id = b.id and m.state <> 'deleted' and m.moderation <> 'removed'), '[]')))
      from coffre.boxes b where chill and b.owner_id = u and b.status <> 'deleted'), '[]'),
    'messages_envoyes', coalesce((select jsonb_agg(jsonb_build_object('texte', m.body, 'date', m.created_date))
      from coffre.box_messages m where m.sender_key = 'u:' || u), '[]'),
    'commentaires_en_boite', coalesce((select jsonb_agg(jsonb_build_object('texte', c.body, 'pseudo', c.author_handle, 'date', c.created_date))
      from coffre.box_comments c where c.actor_key = 'u:' || u), '[]'));
end $$;

-- ───────────── Purge (messages/boîtes supprimés depuis 30 jours, traces techniques) ─────────────
create or replace function coffre.box_purge() returns void language plpgsql as $$
begin
  delete from coffre.box_messages m where m.state = 'deleted' and m.deleted_at < now() - interval '30 days'
     and not exists (select 1 from public.reports r where r.target_id = m.id and r.status in ('open','reviewing'));
  delete from coffre.boxes b where b.status = 'deleted' and b.deleted_at < now() - interval '30 days'
     and not exists (select 1 from public.reports r where r.status in ('open','reviewing') and (r.target_id = b.id
          or r.target_id in (select id from coffre.box_messages where box_id = b.id)));
  delete from coffre.box_events where at < now() - interval '2 days';
  delete from coffre.box_challenges where created_date < now() - interval '1 day';
  delete from coffre.box_views where day < current_date - 2;
  update coffre.box_guests set ip_hash = '' where last_seen < now() - interval '30 days' and ip_hash <> '';
  update coffre.box_blocks set ip_hash = '' where created_date < now() - interval '30 days' and ip_hash <> '';
end $$;

do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('bois-purge-boxes', '53 3 * * *', $q$select coffre.box_purge()$q$);
  end if;
exception when others then raise notice 'Purge des boîtes non planifiée (%).', sqlerrm;
end $cron$;

-- ───────────── Droits d'exécution ─────────────
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and (p.proname like 'bois\_box\_%' or p.proname = 'bois_admin_resolve')
  loop
    execute format('revoke all on function %s from public', f.sig);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on function %s from anon', f.sig);
      execute format('grant execute on function %s to authenticated', f.sig);
      -- liste blanche des fonctions utilisables SANS compte
      if f.proname in ('bois_box_guest_start','bois_box_challenge','bois_box_view','bois_box_thread','bois_box_send',
                       'bois_box_comment','bois_box_react','bois_box_report','bois_box_sent','bois_box_preview') then
        execute format('grant execute on function %s to anon', f.sig);
      end if;
    end if;
  end loop;
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'coffre'
  loop
    execute format('revoke all on function %s from public', f.sig);
  end loop;
end $$;

notify pgrst, 'reload schema';
