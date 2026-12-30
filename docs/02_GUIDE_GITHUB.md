# Identité Bois — Mettre à jour GitHub (sans être développeur)

Durée : environ 20 minutes. Rien à supprimer : on **ajoute** et on **remplace** des fichiers.
L'interrupteur étant sur `off`, publier le code ne change pas les écrans d'inscription et de connexion.

**Ordre général** : 1) SQL et fonction (guide 04) → 2) code sur GitHub (ce guide) → 3) Turnstile (guide 05) → 4) activer l'interrupteur.

## Étape 1 — Sauvegarde
GitHub → ton dépôt → menu des branches (`main`) → tape `avant-identite-bois` → **Create branch**. Reviens ensuite sur `main`.

## Étape 2 — Créer une branche de travail
Même menu → tape `identite-bois` (depuis `main`) → **Create branch**. Reste sur cette branche.

## Étape 3 — Envoyer les fichiers
1. Dézippe le paquet sur ton ordinateur.
2. Sur GitHub : **Add file → Upload files**.
3. Ouvre le dossier dézippé, sélectionne **son contenu** (les dossiers `src`, `supabase`, `docs`, `.github` et les fichiers), puis glisse-le dans la page. Les chemins sont conservés.
4. Message : `Identité Bois` → **Commit changes** (sur la branche `identite-bois`).

Les dossiers et fichiers commençant par un point (`.github`, `.env.example`) sont souvent **cachés** (Windows : *Affichage → Éléments masqués* ; Mac : `Cmd + Maj + .`). S'ils n'ont pas été envoyés : ouvre le fichier sur GitHub → crayon ✏️ → remplace tout son contenu → Commit.

## Étape 4 — Liste exacte des fichiers

### À ajouter (nouveaux)
- `src/components/IdentityBanner.jsx`
- `src/components/auth/BoisRegisterPage.jsx`
- `src/components/auth/RecoverPage.jsx`
- `src/components/auth/Turnstile.jsx`
- `src/components/auth/identity.jsx`
- `src/components/security/IdentitySecurity.jsx`
- `src/lib/boisAuth.js`
- `src/routes/identite.jsx`
- `supabase/config.toml`
- `supabase/functions/bois-auth/handler.js`
- `supabase/functions/bois-auth/index.ts`
- `supabase/migrations/0016_identite_bois.sql`
- `supabase/tests/identite.mjs`
- `docs/identite-bois/01_RAPPORT.md`
- `docs/identite-bois/02_GUIDE_GITHUB.md`
- `docs/identite-bois/03_PLAN_MIGRATION.md`
- `docs/identite-bois/04_GUIDE_SUPABASE.md`
- `docs/identite-bois/05_GUIDE_CLOUDFLARE.md`

### À remplacer (existants)
- `docs/LIMITES.md`
- `.env.example`
- `.github/workflows/ci.yml`
- `package.json`
- `src/components/AppShell.jsx`
- `src/components/auth/ForgotPasswordPage.jsx`
- `src/components/auth/LoginPage.jsx`
- `src/components/auth/MfaChallenge.jsx`
- `src/components/auth/ResetPasswordPage.jsx`
- `src/lib/auth.js`
- `src/routes/_authed/moi.confidentialite.jsx`
- `src/routes/_authed/moi.securite.jsx`
- `src/routes/forgot-password.jsx`
- `src/routes/register.jsx`
- `supabase/verify_and_repair.sql`

## Étape 5 — Vérifier avant de fusionner
1. Onglet **Pull requests → New pull request** : base `main`, comparaison `identite-bois`.
2. Onglet **Files changed** : le nombre de fichiers doit correspondre à la liste, sans aucun fichier supprimé.
3. Attends le test automatique (CI). Il signalera probablement **un échec ancien** : « la migration 0013 … retour arrière », car `supabase/rollback/0013_rollback.sql` manquait dans le ZIP reçu. Si ce fichier existe bien sur ton GitHub, le test passera. Tout autre échec : ne fusionne pas.
4. **Merge pull request**.

## Conflits
Si GitHub annonce un conflit, c'est que le fichier a changé depuis le ZIP que tu as fourni. Ne clique pas au hasard : ferme la demande sans fusionner et fais reporter les modifications sur ta version actuelle (envoie le ZIP à jour).
**Même sans conflit affiché**, l'envoi par glisser-déposer écrase le fichier : si tu as modifié un des fichiers « à remplacer » depuis le ZIP, vérifie-le dans *Files changed*.

## Ne pas supprimer
Aucun fichier. En particulier : les anciennes migrations `0001`–`0015`, `RegisterPage.jsx`, `ForgotPasswordPage.jsx`, `ResetPasswordPage.jsx`, `supabase/functions/send-push`, `worker/`.
