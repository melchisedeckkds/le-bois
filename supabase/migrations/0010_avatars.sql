-- Photos de profil Chill : bucket PUBLIC « avatars » (la photo Chill est publique par conception ; jamais de photo pour Mesquin).
-- Noms aléatoires (uuid.jpg), JPEG ≤ 1 Mo, sans métadonnées (le navigateur recompresse). Chaque personne ne peut supprimer que ses fichiers.
do $st$
begin
  if to_regnamespace('storage') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('avatars', 'avatars', true, 1048576, array['image/jpeg'])
    on conflict (id) do update set public = true, file_size_limit = 1048576, allowed_mime_types = array['image/jpeg'];

    drop policy if exists "bois_avatars_insert" on storage.objects;
    drop policy if exists "bois_avatars_delete" on storage.objects;
    create policy "bois_avatars_insert" on storage.objects for insert to authenticated
      with check (bucket_id = 'avatars'
                  and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$');
    create policy "bois_avatars_delete" on storage.objects for delete to authenticated
      using (bucket_id = 'avatars' and owner = auth.uid());
  end if;
exception when others then
  raise notice 'Bucket avatars non créé (%). Crée-le à la main : public, JPEG, 1 Mo (voir le guide).', sqlerrm;
end $st$;

-- La photo ne peut plus être une adresse externe quelconque (elle révélerait l'IP de chaque visiteur à un tiers) :
-- uniquement une image du bucket « avatars », ou la valeur déjà enregistrée.
create or replace function public.bois_update_chill(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, coffre, pg_temp as $$
declare
  u uuid := coffre.uid();
  dn text := coffre.cap(p->>'displayName', 40);
  v_bio text := coffre.cap(p->>'bio', 180);
  av text := coffre.cap(p->>'avatarUrl', 500);
  cur text;
begin
  perform coffre.writable(u);
  if char_length(dn) < 1 then perform coffre.fail('Le nom affiché est obligatoire.'); end if;
  select avatar_url into cur from public.profiles where user_id = u;
  if av <> '' and av is distinct from cur
     and av !~* '^https://[a-z0-9.-]+/storage/v1/object/public/avatars/[0-9a-f-]{36}\.jpg$' then
    perform coffre.fail('La photo doit être envoyée depuis ta galerie.');
  end if;
  perform coffre.assert_clean(dn || ' ' || v_bio);
  update public.profiles
     set display_name = dn, bio = v_bio, avatar_url = av,
         community = coffre.cap(p->>'community', 80), city = coffre.cap(p->>'city', 60)
   where user_id = u;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.bois_update_chill(jsonb) from public, anon;
grant execute on function public.bois_update_chill(jsonb) to authenticated;
