-- ============================================================================
-- LE BOIS — 0001 : schéma
--
-- Principe d'architecture (cahier des charges, décision D1) :
--   * schéma `public`  : contenu publiable (posts, commentaires, groupes, tribunaux…).
--                        AUCUNE colonne n'y relie un contenu à un compte (user_id).
--   * schéma `coffre`  : tout ce qui relie un compte à ses actes (propriété des contenus,
--                        votes, réactions, membres de coins, notifications, alias…).
--                        Jamais exposé par l'API : seuls les RPC SECURITY DEFINER y accèdent.
--   * RLS activée sur toutes les tables, AUCUNE policy, AUCUN grant aux rôles anon /
--     authenticated : le navigateur ne peut rien lire ni écrire directement.
--     Il n'a accès qu'aux fonctions `public.bois_*` (voir 0002).
-- ============================================================================

create schema if not exists coffre;

-- ───────────────────────── public : contenu ─────────────────────────

create table public.profiles (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null unique references auth.users(id) on delete cascade,
  chill_handle    text not null unique check (chill_handle ~ '^[a-z0-9_]{3,20}$'),
  display_name    text not null default '',
  avatar_url      text not null default '',
  bio             text not null default '',
  birth_year      int,
  adult_confirmed boolean not null default false,
  consent_version text,
  identity_mode   text not null default 'chill' check (identity_mode in ('chill','mesquin')),
  community       text not null default '',
  city            text not null default '',
  data_saver      boolean not null default false,
  theme           text not null default 'dark' check (theme in ('dark','light')),
  onboarded       boolean not null default true,
  status          text not null default 'active' check (status in ('active','suspended','banned','deleted')),
  suspended_until timestamptz,
  created_date    timestamptz not null default now()
);

create table public.groups (
  id             uuid primary key default gen_random_uuid(),
  name           text not null check (char_length(name) between 3 and 50),
  description    text not null default '',
  category       text not null default 'Campus',
  access         text not null default 'public' check (access in ('public','private','restricted','channel')),
  rules          text not null default '',
  archive_policy text not null default 'full' check (archive_policy in ('full','since_join')),
  member_count   int  not null default 1,
  status         text not null default 'active' check (status in ('active','suspended','removed')),
  image_url      text not null default '',
  creator_handle text not null default '',
  conversation_id uuid,
  created_date   timestamptz not null default now()
);

create table public.posts (
  id            uuid primary key default gen_random_uuid(),
  kind          text not null check (kind in ('discussion','confession','ragot','poll','question','media','express','share')),
  body          text not null default '',
  author_kind   text not null check (author_kind in ('chill','mesquin')),
  author_handle text not null,
  author_name   text not null default '',
  author_avatar text not null default '',
  community     text not null default '',
  group_id      uuid references public.groups(id) on delete set null,
  media_uris    text[] not null default '{}',
  media_bytes   int not null default 0,
  media_expires_at timestamptz,
  poll_options  jsonb not null default '[]',
  poll_multiple boolean not null default false,
  poll_closes_at timestamptz,
  status        text not null default 'visible' check (status in ('visible','auto_hidden','removed')),
  reaction_total int not null default 0,
  comment_count  int not null default 0,
  share_count    int not null default 0,
  report_count   int not null default 0,
  shared_from   jsonb,
  created_date  timestamptz not null default now()
);
create index posts_feed_idx on public.posts (status, created_date desc);
create index posts_author_idx on public.posts (author_handle);

create table public.comments (
  id            uuid primary key default gen_random_uuid(),
  post_id       uuid not null references public.posts(id) on delete cascade,
  parent_id     uuid references public.comments(id) on delete cascade,
  depth         int not null default 0 check (depth between 0 and 3),
  body          text not null,
  author_kind   text not null check (author_kind in ('chill','mesquin')),
  author_handle text not null,
  author_name   text not null default '',
  author_avatar text not null default '',
  status        text not null default 'visible' check (status in ('visible','auto_hidden','removed')),
  reaction_total int not null default 0,
  report_count  int not null default 0,
  created_date  timestamptz not null default now()
);
create index comments_post_idx on public.comments (post_id, created_date);

create table public.conversations (
  id            uuid primary key default gen_random_uuid(),
  kind          text not null check (kind in ('group','direct')),
  group_id      uuid references public.groups(id) on delete cascade,
  title         text not null default '',
  last_preview  text not null default '',
  last_at       timestamptz not null default now(),
  encryption_mode text not null default 'transit_rest',
  created_date  timestamptz not null default now()
);
alter table public.groups add constraint groups_conversation_fk
  foreign key (conversation_id) references public.conversations(id) on delete set null;

create table public.messages (
  id            uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  body          text not null default '',
  kind          text not null default 'text' check (kind in ('text','image','system')),
  author_kind   text not null check (author_kind in ('chill','mesquin')),
  author_handle text not null,
  author_avatar text not null default '',
  deleted       boolean not null default false,
  created_date  timestamptz not null default now()
);
create index messages_conv_idx on public.messages (conversation_id, created_date desc);

create table public.reports (
  id            uuid primary key default gen_random_uuid(),
  target_type   text not null check (target_type in ('post','comment','group','message')),
  target_id     uuid not null,
  target_label  text not null default '',
  target_handle text not null default '',
  snapshot      text not null default '',
  reason        text not null check (reason in ('harcelement','doxxing','menaces','usurpation','contenu_intime','arnaque','spam','illegal','mineur','autre')),
  details       text not null default '',
  status        text not null default 'open' check (status in ('open','reviewing','actioned','dismissed')),
  priority      int not null default 1,
  resolution    text not null default '',
  created_date  timestamptz not null default now()
);
create index reports_status_idx on public.reports (status, priority desc, created_date desc);

create table public.tribunals (
  id            uuid primary key default gen_random_uuid(),
  title         text not null,
  question      text not null,
  description   text not null default '',
  side_a        text not null,
  side_b        text not null,
  format        text not null default 'open' check (format in ('duel','open')),
  status        text not null default 'open' check (status in ('open','voting','closed','removed')),
  closes_at     timestamptz not null default (now() + interval '7 days'),
  creator_kind  text not null default 'chill',
  creator_handle text not null default '',
  argument_count int not null default 0,
  vote_count    int not null default 0,
  votes_a       int not null default 0,
  votes_b       int not null default 0,
  created_date  timestamptz not null default now()
);

create table public.tribunal_arguments (
  id            uuid primary key default gen_random_uuid(),
  tribunal_id   uuid not null references public.tribunals(id) on delete cascade,
  side          text not null check (side in ('A','B')),
  body          text not null,
  author_kind   text not null,
  author_handle text not null,
  author_name   text not null default '',
  author_avatar text not null default '',
  status        text not null default 'visible' check (status in ('visible','removed')),
  created_date  timestamptz not null default now()
);
create index tribunal_args_idx on public.tribunal_arguments (tribunal_id, created_date);

-- ───────────────────────── coffre : liens compte ↔ actes ─────────────────────────

create table coffre.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_date timestamptz not null default now()
);

-- historique des masques Mesquin (lien alias → compte)
create table coffre.aliases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  alias text not null,
  avatar text not null default '',
  retired boolean not null default false,
  rotated_at timestamptz,
  created_date timestamptz not null default now()
);
create index aliases_user_idx on coffre.aliases (user_id, created_date desc);

-- masque courant + marqueur de session
create table coffre.alias_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  alias text not null,
  avatar text not null default '',
  session_marker text not null default '',
  rotations int not null default 0
);

-- qui a écrit quoi (post, comment, group, tribunal, argument, message)
create table coffre.record_owners (
  user_id uuid not null references auth.users(id) on delete cascade,
  target_type text not null check (target_type in ('post','comment','group','tribunal','argument','message')),
  target_id uuid not null,
  created_date timestamptz not null default now(),
  primary key (target_type, target_id)
);
create index record_owners_user_idx on coffre.record_owners (user_id, target_type, created_date desc);

create table coffre.reactions (
  user_id uuid not null references auth.users(id) on delete cascade,
  target_type text not null check (target_type in ('post','comment')),
  target_id uuid not null,
  type text not null check (type in ('like','approve','laugh','hot','surprised','think')),
  primary key (user_id, target_type, target_id)
);
create index reactions_target_idx on coffre.reactions (target_type, target_id);

-- bulletins : jamais exposés, jamais reliés à un alias ou à un post lisible
create table coffre.poll_votes (
  user_id uuid not null references auth.users(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  option_index int not null,
  primary key (user_id, post_id)
);

create table coffre.tribunal_votes (
  user_id uuid not null references auth.users(id) on delete cascade,
  tribunal_id uuid not null references public.tribunals(id) on delete cascade,
  side text not null check (side in ('A','B')),
  primary key (user_id, tribunal_id)
);

create table coffre.favorites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  target_type text not null check (target_type in ('post','comment')),
  target_id uuid not null,
  label text not null default '',
  sublabel text not null default '',
  kind text not null default '',
  author_handle text not null default '',
  created_date timestamptz not null default now(),
  unique (user_id, target_type, target_id)
);

create table coffre.follows (
  user_id uuid not null references auth.users(id) on delete cascade,
  target_handle text not null,
  target_name text not null default '',
  target_avatar text not null default '',
  created_date timestamptz not null default now(),
  primary key (user_id, target_handle)
);

create table coffre.group_members (
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('admin','moderator','member')),
  status text not null default 'active' check (status in ('pending','active','left','banned')),
  handle text not null,
  persona_kind text not null check (persona_kind in ('chill','mesquin')),
  avatar text not null default '',
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index group_members_user_idx on coffre.group_members (user_id);

create table coffre.group_secrets (
  group_id uuid primary key references public.groups(id) on delete cascade,
  invite_code text not null
);

create table coffre.conversation_members (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  handle text not null,
  persona_kind text not null default 'chill',
  status text not null default 'active' check (status in ('active','pending','declined','blocked')),
  primary key (conversation_id, user_id)
);
create index conv_members_user_idx on coffre.conversation_members (user_id);

create table coffre.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  persona_kind text not null default 'system' check (persona_kind in ('chill','mesquin','system')),
  type text not null,
  text text not null default '',
  link text not null default '',
  read boolean not null default false,
  created_date timestamptz not null default now()
);
create index notifications_user_idx on coffre.notifications (user_id, created_date desc);

create table coffre.report_reporters (
  report_id uuid not null references public.reports(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  primary key (report_id, user_id)
);
-- un même compte ne peut signaler qu'une fois la même cible
create table coffre.report_dedup (
  user_id uuid not null references auth.users(id) on delete cascade,
  target_type text not null,
  target_id uuid not null,
  primary key (user_id, target_type, target_id)
);

create table coffre.rate_events (
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  at timestamptz not null default now()
);
create index rate_events_idx on coffre.rate_events (user_id, kind, at desc);

create table coffre.audit_log (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid,
  action text not null,
  detail jsonb not null default '{}',
  created_date timestamptz not null default now()
);

-- ───────────────────────── Verrouillage ─────────────────────────

do $$
declare t record;
begin
  for t in
    select schemaname, tablename from pg_tables where schemaname in ('public','coffre')
  loop
    execute format('alter table %I.%I enable row level security', t.schemaname, t.tablename);
  end loop;
end $$;

-- Aucune policy n'est créée : RLS refuse tout aux rôles API. Les RPC SECURITY DEFINER
-- s'exécutent avec le propriétaire des fonctions (qui contourne la RLS).
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on all tables in schema public from anon, authenticated;
    revoke all on all sequences in schema public from anon, authenticated;
    revoke all on schema coffre from anon, authenticated;
    revoke all on all tables in schema coffre from anon, authenticated;
    alter default privileges in schema public revoke all on tables from anon, authenticated;
    alter default privileges in schema public revoke all on sequences from anon, authenticated;
    alter default privileges in schema public revoke execute on functions from anon, authenticated, public;
  end if;
end $$;
