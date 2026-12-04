# Mise à jour LE BOIS — partage externe, direct, application fluide

Ce paquet ne contient QUE les fichiers modifiés. Ton dépôt GitHub n'est pas remplacé.

## Procédure
1. **Supabase → SQL Editor** : colle et exécute `supabase/migrations/0009_share_live.sql`, puis `supabase/verify_and_repair.sql` (tout « OK »).
2. **GitHub** (github.com → ton dépôt → Add file → Upload files) : glisse le CONTENU de ce dossier en gardant l'arborescence (dossiers `src`, `worker`, `public`, `supabase`, `docs`, `branding` + fichiers racine), puis Commit.
3. **Supprime** dans GitHub le fichier `public/_redirects` (il entre en conflit avec le nouveau routage).
4. **Cloudflare** : Settings → Build : commande de build `npm run build`, commande de déploiement `npx wrangler deploy`. Le nom dans `wrangler.jsonc` (`le-bois`) doit être celui de ton Worker. Les variables VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY doivent être définies pour le build.
5. **Supabase → Realtime** : vérifie qu'il est activé (sinon rafraîchissement automatique toutes les 45 s).
6. Teste : `/s/app` ; partage une publication vers WhatsApp ; ouvre une adresse inconnue (redirige vers l'accueil) ; publie avec le clavier ouvert.
Si l'application affiche l'ancienne version : ferme-la complètement et rouvre (mise à jour automatique).
