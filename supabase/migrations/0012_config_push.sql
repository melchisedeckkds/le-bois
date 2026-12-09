-- LE BOIS — 0012 : configuration des notifications téléphone (À EXÉCUTER UNE FOIS, après avoir déployé la fonction send-push)
-- 1) Remplace les deux valeurs entre « < > » (sans les chevrons), 2) Supabase → SQL Editor → Run.
--    <REF>    = l'identifiant de ton projet (la partie avant .supabase.co dans ton URL Supabase)
--    <SECRET> = le même texte que le secret PUSH_SECRET de la fonction (long, aléatoire)

create extension if not exists pg_net;

insert into coffre.push_settings (key, value) values
  ('url',    'https://<REF>.supabase.co/functions/v1/send-push'),
  ('secret', '<SECRET>')
on conflict (key) do update set value = excluded.value;

-- Vérification : doit afficher 2 lignes
select key, left(value, 40) as debut from coffre.push_settings order by key;
