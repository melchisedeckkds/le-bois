# LE BOIS

Réseau social des étudiants camerounais à double identité : **Chill** (ton nom) et **Mesquin** (pseudo éphémère `Bois_XXXXX`, lié à la session). Version indépendante de Base44 : Supabase (Postgres, Auth, Storage) + application Vite/React, hébergeable gratuitement.

## Démarrage rapide
```bash
cp .env.example .env      # URL + clé anon Supabase
npm install
npm run test:db           # 61 tests de la base (PGlite, hors ligne)
npm run dev
```
Mise en ligne complète : **[docs/GUIDE_DEPLOIEMENT.md](docs/GUIDE_DEPLOIEMENT.md)**.

## Contenu
| Dossier | Rôle |
|---|---|
| `src/` | Application React 19, TanStack Router/Query, Tailwind + shadcn, PWA |
| `supabase/migrations/` | Schéma, fonctions `bois_*`, tâches planifiées, stockage (à exécuter dans l'ordre) |
| `supabase/tests/` | Tests d'intégration de la base |
| `scripts/` | Purge des images orphelines |
| `docs/` | Analyse de Base44, déploiement, sécurité, limites, prompt GPT de l’icône |
| `branding/` | Sources SVG de l’icône (régénérable avec `npm run icons`) |
| `.github/workflows/` | CI, purge des images, anti-pause |

## Architecture en une phrase
Le navigateur n'accède à **aucune table** : il appelle uniquement des fonctions `bois_*` qui appliquent toutes les règles (âge, anti-PII, quotas, droits) et gardent le lien contenu → compte dans un schéma privé.

Lire aussi : [analyse des bugs Base44](docs/ANALYSE_BASE44.md) · [sécurité](docs/SECURITE.md) · [limites](docs/LIMITES.md).

> Partage externe (`/s/<jeton>`, Worker `worker/index.js`), mises à jour en direct (Realtime) et interface « application » : voir `docs/GUIDE_DEPLOIEMENT.md`.
