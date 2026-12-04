# Guide de déploiement — 100 % gratuit

Temps estimé : 30 à 45 minutes. Aucun serveur à gérer : une base Supabase + un site statique.

## 0. Prérequis
Comptes gratuits : [GitHub](https://github.com), [Supabase](https://supabase.com), [Cloudflare Pages](https://pages.cloudflare.com) (ou Vercel / Netlify), [Brevo](https://brevo.com) (e-mails), [Google Cloud](https://console.cloud.google.com) (connexion Google, facultatif). Node 22 en local pour tester.

## 1. Récupérer le code
```bash
unzip le-bois.zip && cd le-bois
git init && git add . && git commit -m "LE BOIS"
# créer un dépôt vide sur GitHub, puis :
git remote add origin https://github.com/<toi>/le-bois.git && git push -u origin main
```

## 2. Projet Supabase
1. *New project* → région la plus proche (ex. `eu-west`/`eu-central`), choisir un mot de passe de base fort.
2. **Project Settings → API** : noter `Project URL` et la clé `anon public`. (La clé `service_role` ne va **jamais** dans le front.)

## 3. Créer la base
Dans **SQL Editor**, exécuter **dans l'ordre**, un fichier à la fois, le contenu de `supabase/migrations/` :
`0001_schema.sql` → `0002_helpers.sql` → `0003_rpc_identity.sql` → `0004_rpc_content.sql` → `0005_rpc_social.sql` → `0006_rpc_tribunal_admin.sql` → `0007_cron_storage_grants.sql` → `0008_mentions.sql` (tags @).
Chaque fichier doit se terminer par *Success*. Le 0007 crée le bucket privé `media` et les tâches planifiées (si `pg_cron` est activé : **Database → Extensions → pg_cron**, à faire *avant* le 0007 ; sinon rien ne casse, les tribunaux se ferment à la demande).

Vérifier : **Table Editor** doit afficher les tables `public.*`, avec le cadenas RLS actif. Le schéma `coffre` n'est volontairement pas exposé. **Settings → API → Exposed schemas** : ne garder que `public` (ne jamais ajouter `coffre`).

## 4. Authentification
**Authentication → Providers**
- **Email** : activé, *Confirm email* activé.
- **Authentication → Email Templates → Confirm signup** : le message doit contenir le code à saisir :
  ```html
  <h2>Ton code LE BOIS</h2><p>Code : <strong>{{ .Token }}</strong></p>
  ```
  Même chose pour *Reset password* (le lien `{{ .ConfirmationURL }}` fonctionne aussi).
- **SMTP personnalisé** (indispensable : l'expéditeur par défaut de Supabase est limité à quelques e-mails par heure). **Authentication → SMTP Settings** avec les identifiants SMTP de Brevo (300 e-mails/jour gratuits) ou Resend. Valider l'expéditeur chez le fournisseur.
- **MFA (TOTP)** : *Authentication → Multi-Factor* → activer *TOTP*.
- **Google (facultatif)** : Google Cloud Console → *APIs & Services → Credentials → OAuth client (Web)*. Origine : l'URL du site. URI de redirection : `https://<ref>.supabase.co/auth/v1/callback`. Coller *Client ID/Secret* dans *Providers → Google*.
- **URL Configuration** : *Site URL* = l'URL finale du site ; *Redirect URLs* : `https://<ton-site>/auth/callback`, `https://<ton-site>/reset-password` et `http://localhost:5173/**` pour le développement.

## 5. Premier administrateur
Créer ton compte via le site, puis dans le SQL Editor :
```sql
insert into coffre.admins (user_id) select id from auth.users where email = 'toi@exemple.com';
```
La page `/moderation` apparaît alors dans le menu.

## 6. Tester en local
```bash
cp .env.example .env     # renseigner VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY
npm install
npm run test:db          # 61 tests de la base, sans connexion réseau
npm run dev              # http://localhost:5173
```

## 7. Mettre en ligne (Cloudflare Pages)
*Workers & Pages → Create → Pages → Connect to Git* → choisir le dépôt.
- Build command : `npm run build` — Output directory : `dist`
- Variables d'environnement : `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (la clé anon est publique par conception : la sécurité repose sur la base, voir `docs/SECURITE.md`).
- `public/_redirects` assure le retour vers `index.html` (application monopage) ; `public/_headers` ajoute les en-têtes de sécurité.
Vercel/Netlify : mêmes réglages (sur Vercel, ajouter un `vercel.json` avec une réécriture `/(.*)` → `/index.html`).
Puis ajouter l'URL finale dans Supabase (étape 4, *URL Configuration*).

## 8. Tâches automatiques (GitHub Actions)
Dépôt → *Settings → Secrets and variables → Actions* : `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
- `ci.yml` : tests + build à chaque push.
- `purge-media.yml` : supprime chaque semaine les images orphelines.
- `keep-alive.yml` : évite la mise en pause (le plan gratuit pause un projet après 7 jours d'inactivité).

## 9. Limites du plan gratuit (à connaître)
Base 500 Mo · stockage 1 Go · 50 000 utilisateurs actifs/mois · 5 Go de transfert · pause après 7 jours sans activité · sauvegardes non incluses (faire un `pg_dump` régulier). Les images sont recompressées (≤ 1600 px) et expirent après 30 jours pour rester dans le quota. Au-delà, passer au plan payant ou migrer : le code est standard Postgres.

## 10. Dépannage
| Symptôme | Cause probable |
|---|---|
| Écran « LE BOIS n'est pas configuré » | Variables `VITE_*` absentes au moment du **build** (les redéployer après modification). |
| Pas de code par e-mail | SMTP non configuré, ou `{{ .Token }}` absent du modèle. |
| `permission denied` / `function … does not exist` | Une migration n'a pas été exécutée, ou l'a été dans le désordre. |
| Retour sur la page de connexion après Google | URL de redirection non déclarée dans Supabase. |
| Images invisibles | Bucket `media` absent : le créer (privé, JPEG, 5 Mo) puis rejouer la fin du 0007. |

## 11. Installer l'application depuis le navigateur (PWA)
LE BOIS est une application web installable : aucun store, aucun APK. Condition : site servi en **HTTPS** (automatique sur Cloudflare Pages / Vercel / Netlify).
- **Android (Chrome / Edge / Samsung Internet)** : bouton « Installer l'appli » sur la page d'accueil, ou « Installer l'application » dans le menu ; sinon menu ⋮ → *Installer l'application*.
- **iPhone / iPad (Safari uniquement)** : Partager → *Sur l'écran d'accueil*. (Apple ne permet pas d'installation en un clic.)
- **Ordinateur (Chrome / Edge)** : icône d'installation dans la barre d'adresse, ou le bouton du menu.
Une fois installée, l'application s'ouvre en plein écran avec son icône, démarre sur `/bois` et se met à jour toute seule. Les données privées ne sont jamais mises en cache hors ligne.
Changer l'icône : voir `docs/PROMPT_ICONE_GPT.md`.

## 12. « Le site ne lit rien » : vérifier avant de toucher aux politiques RLS
**Ne crée aucune politique RLS.** Les tables ont la RLS activée sans politique et sans aucun droit pour `anon`/`authenticated` : c'est voulu (le site passe uniquement par les fonctions `bois_*`). Ajouter des politiques ouvrirait un accès direct aux tables et casserait la confidentialité Chill/Mesquin.
En cas de blocage, exécute `supabase/verify_and_repair.sql` dans le SQL Editor : il réapplique les droits d'exécution, recharge l'API et affiche un tableau où chaque ligne doit être « OK ». Causes fréquentes : utilisateur non connecté (les fonctions exigent une session), variables `VITE_*` absentes au moment du build, schéma API non rechargé, `public` absent de *Settings → API → Exposed schemas*.

### Invitation automatique à installer
Une boîte de dialogue « Installe LE BOIS » s'affiche 4 secondes après l'arrivée sur le site, une fois par session, tant que l'application n'est pas installée. Bouton « Télécharger l'application » (Android, ordinateur) ou mode d'emploi Partager → « Sur l'écran d'accueil » (iPhone). « Plus tard » la masque 3 jours ; un refus du navigateur la masque 7 jours. Code : `src/components/InstallDialog.jsx` (délais en haut du fichier).

## Mise à jour : partage externe, direct, application fluide

1. **Supabase → SQL Editor** : exécuter `supabase/migrations/0009_share_live.sql`, puis `supabase/verify_and_repair.sql` (tout doit être « OK »).
2. **Supabase → Realtime** : vérifier que Realtime est activé (Project Settings → API / Realtime). Sans lui, l'application se rafraîchit toutes les 45 s et au retour sur l'écran.
3. **Cloudflare Workers** : le dépôt contient `wrangler.jsonc` (nom `le-bois` : doit être identique au nom de ton Worker). La commande de déploiement doit être `npx wrangler deploy` (build : `npm run build`). Les variables `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` doivent exister au moment du build.
4. Test : ouvrir `https://<ton-site>/s/app` (aperçu général) ; coller un lien de partage dans WhatsApp pour voir sa carte.

## « Inscription impossible » : envoi des e-mails (SMTP)

Le serveur d'e-mails intégré de Supabase est réservé aux tests : il n'envoie qu'aux adresses de l'équipe du projet et très peu par heure. Pour que n'importe quel étudiant reçoive son code :
1. **Supabase → Authentication → Providers → Email** : « Enable Email provider » ON ; « Confirm email » ON (recommandé).
2. **Authentication → Sign In / Providers** : « Allow new users to sign up » ON.
3. **Authentication → Emails → SMTP Settings → Enable custom SMTP** avec un service gratuit : Brevo (300 e-mails/jour), Resend (100/jour, domaine requis) ou Gmail (mot de passe d'application, ~500/jour). Renseigner hôte, port, identifiants, expéditeur.
4. **Authentication → Emails → Templates → Confirm signup** : le message doit contenir `{{ .Token }}` (code à 6 chiffres).
Dépannage rapide (pas idéal : plus de vérification d'adresse) : désactiver « Confirm email » ; l'inscription est alors immédiate.

## Photos de profil

Exécuter `supabase/migrations/0010_avatars.sql` : elle crée le bucket public `avatars` (JPEG ≤ 1 Mo). Si Supabase signale une erreur de stockage, créer le bucket à la main (Storage → New bucket → `avatars`, Public, 1 Mo, `image/jpeg`).
