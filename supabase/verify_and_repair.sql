-- LE BOIS — vérification et réparation (à exécuter dans le SQL Editor de Supabase, sans risque, répétable)
-- IMPORTANT : l'absence de politiques RLS est VOLONTAIRE. Ne crée aucune politique sur les tables.
-- L'application n'accède pas aux tables : elle appelle uniquement les fonctions public.bois_*.

-- ───────────── 1. RÉPARATION idempotente : droits d'exécution + rechargement de l'API ─────────────
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname like 'bois\_%'
  loop
    execute format('revoke all on function %s from public', f.sig);
    execute format('revoke all on function %s from anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
    -- exceptions : aperçu public des liens de partage (0009) et Boîtes à bois ouvertes aux invités (0013)
    if (select p2.proname from pg_proc p2 where p2.oid = f.sig::oid) in (
                 'bois_share_preview',
                 'bois_box_guest_start',
                 'bois_box_challenge',
                 'bois_box_view',
                 'bois_box_thread',
                 'bois_box_send',
                 'bois_box_comment',
                 'bois_box_react',
                 'bois_box_report',
                 'bois_box_sent',
                 'bois_box_preview') then
      execute format('grant execute on function %s to anon', f.sig);
    end if;
  end loop;
end $$;

grant usage on schema public to anon, authenticated;
notify pgrst, 'reload schema';   -- force PostgREST (l'API) à reconnaître les fonctions

-- ───────────── 2. VÉRIFICATION : un seul tableau, la colonne « statut » doit être OK partout ─────────────
select check_name, valeur, attendu,
       case when ok then 'OK' else '⚠ À CORRIGER' end as statut
from (
  select 'Fonctions public.bois_* présentes' as check_name,
         count(*)::text as valeur, '95' as attendu, count(*) = 95 as ok
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname like 'bois\_%'
  union all
  select 'bois_* exécutables par « authenticated »',
         count(*) filter (where has_function_privilege('authenticated', p.oid, 'execute'))::text || ' / ' || count(*),
         'tous',
         count(*) filter (where not has_function_privilege('authenticated', p.oid, 'execute')) = 0
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname like 'bois\_%'
  union all
  select 'authsvc_* (réservées au serveur) exécutables par le navigateur (doit être 0)',
         count(*)::text, '0', count(*) = 0
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname like 'authsvc\_%'
     and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))
  union all
  select 'bois_* exécutables par « anon » (doit être 11 : partage + Boîtes à bois)',
         count(*) filter (where has_function_privilege('anon', p.oid, 'execute'))::text, '11',
         count(*) filter (where has_function_privilege('anon', p.oid, 'execute')) = 11
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname like 'bois\_%'
  union all
  select 'Tables lisibles directement (doit être 0)',
         count(*)::text, '0', count(*) = 0
    from information_schema.role_table_grants
   where table_schema in ('public','coffre') and grantee in ('anon','authenticated')
  union all
  select 'Tables public avec RLS activée',
         count(*) filter (where rowsecurity)::text || ' / ' || count(*), 'toutes',
         count(*) filter (where not rowsecurity) = 0
    from pg_tables where schemaname = 'public'
  union all
  select 'Politiques RLS sur public (doit être 0 : voulu)',
         count(*)::text, '0', count(*) = 0
    from pg_policies where schemaname = 'public'
  union all
  select 'Bucket « media » (privé)',
         coalesce((select 'privé=' || (not public)::text from storage.buckets where id = 'media'), 'absent'),
         'privé=true',
         exists (select 1 from storage.buckets where id = 'media' and not public)
  union all
  select 'Politiques d''envoi/lecture des images',
         count(*)::text, '2', count(*) = 2
    from pg_policies where schemaname = 'storage' and policyname in ('bois_media_insert','bois_media_select')
  union all
  select 'Realtime (mise à jour en direct) disponible',
         case when to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null then 'oui' else 'non' end,
         'oui', to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null
  union all
  select 'Comptes administrateurs', count(*)::text, '≥ 1 (pour /moderation)', count(*) >= 1
    from coffre.admins
) c
order by ok, check_name;
