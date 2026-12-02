-- LE BOIS — 0007 : tâches planifiées, stockage des images, droits d'exécution

-- ───────────── Droits : seules les fonctions bois_* sont appelables, et seulement connecté ─────────────
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname like 'bois\_%'
  loop
    execute format('revoke all on function %s from public', f.sig);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on function %s from anon', f.sig);
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
  for f in
    select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'coffre'
  loop
    execute format('revoke all on function %s from public', f.sig);
  end loop;
end $$;

-- ───────────── Tâches planifiées (pg_cron, gratuit sur Supabase) ─────────────
-- Active l'extension d'abord : Dashboard → Database → Extensions → pg_cron.
-- Sans pg_cron, rien ne casse : les tribunaux se ferment aussi « à la demande » (coffre.close_expired()).
do $cron$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('bois-close-tribunals', '*/10 * * * *', $q$select coffre.close_expired()$q$);
    perform cron.schedule('bois-purge-rate-events', '17 3 * * *',
      $q$delete from coffre.rate_events where at < now() - interval '2 days'$q$);
    perform cron.schedule('bois-purge-notifications', '29 3 * * *',
      $q$delete from coffre.notifications where read and created_date < now() - interval '60 days'$q$);
    perform cron.schedule('bois-expire-media', '41 3 * * *',
      $q$update public.posts set media_uris = '{}', media_bytes = 0
          where media_expires_at is not null and media_expires_at < now() and cardinality(media_uris) > 0$q$);
  end if;
exception when others then
  raise notice 'pg_cron non configuré (%). Voir docs/GUIDE_DEPLOIEMENT.md', sqlerrm;
end $cron$;

-- ───────────── Stockage des images (bucket privé, JPEG ≤ 5 Mo, noms aléatoires sans identifiant) ─────────────
do $st$
begin
  if to_regnamespace('storage') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('media', 'media', false, 5242880, array['image/jpeg'])
    on conflict (id) do update set public = false, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg'];

    drop policy if exists "bois_media_insert" on storage.objects;
    drop policy if exists "bois_media_select" on storage.objects;
    create policy "bois_media_insert" on storage.objects for insert to authenticated
      with check (bucket_id = 'media'
                  and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$');
    create policy "bois_media_select" on storage.objects for select to authenticated
      using (bucket_id = 'media');
  end if;
exception when others then
  raise notice 'Stockage non configuré (%). Crée le bucket « media » à la main (voir le guide).', sqlerrm;
end $st$;
