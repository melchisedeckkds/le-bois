-- LE BOIS — 0009 : partage vers l'extérieur (liens /s/<jeton>) et signaux de mise à jour en direct
--
-- Partage : un jeton public par contenu (post, tribunal, coin). Il ne contient et ne référence AUCUN compte.
-- L'aperçu public (visible par WhatsApp, Facebook… sans connexion) suit des règles de discrétion :
--   * confessions et ragots : jamais de texte, seulement une accroche ;
--   * tout bois qui tague quelqu'un : jamais de texte (la personne taguée est protégée) ;
--   * jamais de nom d'auteur, ni Chill ni Mesquin ;
--   * contenu masqué ou supprimé, coin privé : aperçu générique.
-- Temps réel : des signaux minimaux (type + identifiant, aucun contenu) sont diffusés sur le canal public
-- « bois:live » ; les clients rechargent alors leurs données par les RPC habituelles (donc avec leurs droits).

create table if not exists public.share_links (
  token        text primary key,
  target_type  text not null check (target_type in ('post','tribunal','group')),
  target_id    uuid not null,
  created_date timestamptz not null default now(),
  unique (target_type, target_id)
);
alter table public.share_links enable row level security;
revoke all on public.share_links from public, anon, authenticated;

create or replace function coffre.excerpt(v text, n int) returns text
language sql immutable as $$
  select case when char_length(t) <= n then t
              else regexp_replace(left(t, n), '\s+\S*$', '') || '…' end
  from (select btrim(regexp_replace(coalesce(v, ''), '[[:space:][:cntrl:]]+', ' ', 'g')) as t) x
$$;

create or replace function public.bois_create_share_link(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.uid(); tt text := p->>'targetType'; tid uuid; tok text; ok_t boolean;
begin
  if tt not in ('post','tribunal','group') then perform coffre.fail('Type de partage inconnu.'); end if;
  begin tid := (p->>'targetId')::uuid; exception when others then tid := null; end;
  if tid is null then perform coffre.fail('Contenu introuvable.', 'NOT_FOUND'); end if;
  if tt = 'post' then ok_t := exists (select 1 from public.posts where id = tid and status = 'visible');
  elsif tt = 'tribunal' then ok_t := exists (select 1 from public.tribunals where id = tid and status <> 'removed');
  else ok_t := exists (select 1 from public.groups where id = tid and status = 'active'); end if;
  if not ok_t then perform coffre.fail('Ce contenu n’est plus disponible.', 'NOT_FOUND'); end if;
  perform coffre.hit(u, 'share_link', 60, interval '1 hour', 'Trop de partages d’affilée. Réessaie dans un moment.');
  select token into tok from public.share_links where target_type = tt and target_id = tid;
  if tok is null then
    insert into public.share_links (token, target_type, target_id)
    values (substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), tt, tid)
    on conflict (target_type, target_id) do nothing;
    select token into tok from public.share_links where target_type = tt and target_id = tid;
  end if;
  return jsonb_build_object('token', tok);
end $$;

-- Aperçu PUBLIC : appelable sans connexion (seule fonction ouverte à `anon`). Ne renvoie que du texte d'accroche.
create or replace function public.bois_share_preview(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = public, coffre, pg_temp as $$
declare
  tok text := lower(coalesce(p->>'token', '')); l public.share_links;
  po public.posts; tr public.tribunals; g public.groups;
  generic jsonb := jsonb_build_object('ok', false, 'card', 'app', 'path', '/',
      'title', 'LE BOIS — Viens, on fend le bois.',
      'description', 'Le réseau social des étudiants camerounais. Chill sous ton nom, Mesquin sous masque : un compte, deux visages.');
  ttl text; descr text; card text; proof text := ''; opts text; days int;
begin
  if tok in ('', 'app') or char_length(tok) > 24 then return generic; end if;
  select * into l from public.share_links where token = tok;
  if not found then return generic; end if;

  if l.target_type = 'post' then
    select * into po from public.posts where id = l.target_id and status = 'visible';
    if not found then return generic; end if;
    if po.reaction_total + po.comment_count > 0 then
      proof := ' · ' || po.reaction_total || ' réaction' || case when po.reaction_total > 1 then 's' else '' end
            || ' · ' || po.comment_count || ' commentaire' || case when po.comment_count > 1 then 's' else '' end;
    end if;
    if po.kind = 'confession' then
      return jsonb_build_object('ok', true, 'card', 'confession', 'path', '/p/' || po.id,
        'title', '🤫 Une confession vient d’être déposée sur LE BOIS',
        'description', 'Anonyme et discret. Viens lire, réagir et répondre sans te montrer.' || proof);
    elsif po.kind = 'ragot' then
      return jsonb_build_object('ok', true, 'card', 'ragot', 'path', '/p/' || po.id,
        'title', '🔥 Un ragot circule sur LE BOIS',
        'description', 'Non vérifié. Viens voir ce qu’on raconte et donne ton avis.' || proof);
    end if;
    card := case po.kind when 'poll' then 'poll' when 'question' then 'question' when 'media' then 'photo' else 'discussion' end;
    if cardinality(po.mentions) > 0 then   -- bois qui vise quelqu'un : aucun extrait hors de l'application
      return jsonb_build_object('ok', true, 'card', card, 'path', '/p/' || po.id,
        'title', '💬 Un bois fait parler sur LE BOIS',
        'description', 'Viens lire, réagir et répondre.' || proof);
    end if;
    if po.kind = 'poll' then
      select string_agg(e->>'label', ' · ') into opts
        from (select e from jsonb_array_elements(po.poll_options) e limit 4) x;
      ttl := '📊 Sondage : ' || coffre.excerpt(po.body, 110);
      descr := coalesce(opts, 'Vote en un geste') || ' — ' ||
               (select coalesce(sum((e->>'count')::int), 0) from jsonb_array_elements(po.poll_options) e) || ' vote(s). Et toi, tu choisis quoi ?';
    elsif po.kind = 'question' then
      ttl := '❓ ' || coffre.excerpt(po.body, 110);
      descr := 'Une question posée sur LE BOIS. Tu as la réponse ?' || proof;
    elsif po.kind = 'media' then
      ttl := '📸 Une photo circule sur LE BOIS';
      descr := coalesce(nullif(coffre.excerpt(po.body, 110), ''), 'Viens la voir et dis ce que tu en penses.') || proof;
    elsif po.kind = 'express' then
      ttl := '⚡ ' || coalesce(nullif(coffre.excerpt(po.body, 110), ''), 'Un mot express sur LE BOIS');
      descr := 'Lu en 3 secondes, débattu pendant des heures.' || proof;
    else
      ttl := '💬 ' || coalesce(nullif(coffre.excerpt(po.body, 90), ''), 'Une discussion s’anime sur LE BOIS');
      descr := coalesce(nullif(coffre.excerpt(po.body, 160), ''), 'Viens donner ton avis.') || proof;
    end if;
    return jsonb_build_object('ok', true, 'card', card, 'path', '/p/' || po.id, 'title', ttl, 'description', descr);

  elsif l.target_type = 'tribunal' then
    select * into tr from public.tribunals where id = l.target_id and status <> 'removed';
    if not found then return generic; end if;
    days := greatest(0, ceil(extract(epoch from (tr.closes_at - now())) / 86400)::int);
    return jsonb_build_object('ok', true, 'card', 'tribunal', 'path', '/tribunaux/' || tr.id,
      'title', '⚖️ Tribunal : ' || coffre.excerpt(tr.question, 110),
      'description', coffre.excerpt(tr.side_a, 50) || '  VS  ' || coffre.excerpt(tr.side_b, 50) || ' — ' ||
        tr.vote_count || ' vote(s), ' || tr.argument_count || ' argument(s)' ||
        case when tr.status = 'closed' or tr.closes_at <= now() then ' · verdict rendu'
             else ' · encore ' || days || ' jour' || case when days > 1 then 's' else '' end end ||
        '. Tu es dans quel camp ?');

  else
    select * into g from public.groups where id = l.target_id and status = 'active';
    if not found then return generic; end if;
    if g.access not in ('public','channel') then   -- le nom d'un coin privé n'est jamais divulgué
      return jsonb_build_object('ok', true, 'card', 'group', 'path', '/coins/' || g.id,
        'title', '👥 Un coin t’attend sur LE BOIS',
        'description', 'Coin privé : crée ton compte puis demande l’accès.');
    end if;
    return jsonb_build_object('ok', true, 'card', 'group', 'path', '/coins/' || g.id,
      'title', '👥 Rejoins le coin « ' || coffre.excerpt(g.name, 50) || ' »',
      'description', coalesce(nullif(coffre.excerpt(g.description, 120), ''), 'Un coin de discussion sur LE BOIS') ||
                     ' · ' || g.member_count || ' membre' || case when g.member_count > 1 then 's' else '' end);
  end if;
end $$;

-- ───────────── Signaux temps réel (aucun contenu, aucun compte) ─────────────
create or replace function coffre.live(t text, rid uuid, pid uuid default null) returns void
language plpgsql as $$
begin
  if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is null then return; end if;
  perform realtime.send(jsonb_build_object('t', t, 'id', rid, 'pid', pid), 'change', 'bois:live', false);
exception when others then null;   -- un signal manqué ne bloque jamais l'action
end $$;

create or replace function coffre.trg_live_post() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then perform coffre.live('post', old.id); return old; end if;
  if tg_op = 'UPDATE' and (new.reaction_total, new.comment_count, new.share_count, new.status, new.poll_options, new.mentions)
       is not distinct from (old.reaction_total, old.comment_count, old.share_count, old.status, old.poll_options, old.mentions) then
    return new;
  end if;
  perform coffre.live('post', new.id);
  return new;
end $$;
drop trigger if exists live_post on public.posts;
create trigger live_post after insert or update or delete on public.posts
  for each row execute function coffre.trg_live_post();

create or replace function coffre.trg_live_comment() returns trigger language plpgsql as $$
begin perform coffre.live('comment', new.id, new.post_id); return new; end $$;
drop trigger if exists live_comment on public.comments;
create trigger live_comment after insert on public.comments for each row execute function coffre.trg_live_comment();

create or replace function coffre.trg_live_message() returns trigger language plpgsql as $$
begin perform coffre.live('message', new.id, new.conversation_id); return new; end $$;
drop trigger if exists live_message on public.messages;
create trigger live_message after insert on public.messages for each row execute function coffre.trg_live_message();

create or replace function coffre.trg_live_tribunal() returns trigger language plpgsql as $$
begin perform coffre.live('tribunal', new.id); return new; end $$;
drop trigger if exists live_tribunal on public.tribunals;
create trigger live_tribunal after insert or update on public.tribunals for each row execute function coffre.trg_live_tribunal();

create or replace function coffre.trg_live_argument() returns trigger language plpgsql as $$
begin perform coffre.live('argument', new.id, new.tribunal_id); return new; end $$;
drop trigger if exists live_argument on public.tribunal_arguments;
create trigger live_argument after insert on public.tribunal_arguments for each row execute function coffre.trg_live_argument();

-- ───────────── Droits d'exécution : authentifiés partout, `anon` UNIQUEMENT pour l'aperçu public ─────────────
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname like 'bois\_%'
  loop
    execute format('revoke all on function %s from public', f.sig);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on function %s from anon', f.sig);
      execute format('grant execute on function %s to authenticated', f.sig);
      if f.proname = 'bois_share_preview' then execute format('grant execute on function %s to anon', f.sig); end if;
    end if;
  end loop;
end $$;
