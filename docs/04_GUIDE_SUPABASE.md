# Identité Bois — Guide Supabase

Commence sur un **projet de préproduction**. Ne colle jamais une vraie clé secrète dans un fichier du dépôt.

## 1. SQL (5 min)
1. **SQL Editor → New query** → colle tout `supabase/migrations/0016_identite_bois.sql` → **Run** (rejouable ; les migrations `0001`–`0015` doivent déjà être passées).
2. Colle puis exécute `supabase/verify_and_repair.sql` : toutes les lignes doivent être **OK** (95 fonctions `bois_*`, 0 fonction `authsvc_*` accessible au navigateur).
3. Lis les messages : `pg_cron non configuré` ou `Alerte « mot de passe modifié » non installée` signalent une fonction facultative absente. Pour la purge automatique, active l'extension **pg_cron** puis relance `0016`.

Ce script agit dès son exécution, même interrupteur à `off` : il refuse les sessions révoquées et les pseudos réservés ou trop ressemblants pour les **nouveaux** profils.

## 2. Déployer la fonction `bois-auth`
**Sans ligne de commande** : Edge Functions → *Deploy a new function* → *Via Editor* → nom exact `bois-auth` → colle `index.ts`, ajoute un second fichier `handler.js` avec son contenu → **désactive « Verify JWT »** → Deploy.

**Avec la CLI** :
```bash
supabase login
supabase functions deploy bois-auth --project-ref <REF_DU_PROJET> --no-verify-jwt
```
« Verify JWT » est désactivé car on s'inscrit sans session ; la fonction vérifie elle-même le jeton des actions sensibles.

## 3. Secrets (Edge Functions → Secrets)
| Nom | Valeur | Obligatoire |
|---|---|---|
| `RECOVERY_PEPPER` | 48 caractères aléatoires ou plus (`openssl rand -base64 48`, ou générateur de mots de passe) | **Oui** (32 min.) |
| `TURNSTILE_SECRET_KEY` | clé secrète Turnstile (guide 05) | Fortement conseillé |
| `TURNSTILE_HOSTNAMES` | ex. `le-bois.moncompte.workers.dev` | Conseillé |
| `ALLOWED_ORIGINS` | ex. `https://le-bois.moncompte.workers.dev` | Conseillé |
| `BREVO_API_KEY` *ou* `RESEND_API_KEY` | pour l'adresse de secours | Facultatif |
| `EMAIL_FROM` | adresse expéditrice vérifiée chez ce service | Avec la précédente |
| `CAPTCHA_MODE` | `degraded` uniquement en secours | Non |

`SUPABASE_URL` et les clés du projet sont fournis automatiquement.

> ⚠ Sauvegarde `RECOVERY_PEPPER` dans un gestionnaire de mots de passe. **Perdu ou changé = toutes les clés et tous les codes de récupération deviennent inutiles.**

Sans service d'e-mail, l'application indique que l'adresse de secours n'est pas activée. La clé et les codes fonctionnent.

## 4. Réglages Authentication (à vérifier dans le tableau de bord ; les libellés peuvent changer)
1. **Rate Limits → IP address forwarding : activer** (prérequis). Le projet doit avoir une clé secrète `sb_secret_…` (Project Settings → API Keys). Sinon toutes les connexions par pseudo partagent une seule limite et les gens se bloquent entre eux. [Documentation](https://supabase.com/docs/guides/auth/rate-limits/ip-forwarding)
2. **Providers → Email : activé** (les comptes par pseudo l'utilisent en interne). Laisse « Secure email change » activé. **N'active pas** « Secure password change » (code envoyé par e-mail : impossible pour un compte sans adresse).
3. **Après** passage de l'interrupteur à `on` : active **« Require current password when changing password »**. Sans lui, quelqu'un qui vole une session ouverte peut changer le mot de passe puis renouveler la clé. Teste ensuite le lien de réinitialisation par e-mail et la création de mot de passe d'un compte Google. [Documentation](https://supabase.com/docs/guides/auth/password-security)
4. **Multi-Factor → TOTP** : laisser activé.
5. **URL Configuration** : *Site URL* = ton adresse publique ; *Redirect URLs* : `https://TON-SITE/auth/callback` et `https://TON-SITE/reset-password` (inchangé).
6. **Providers → Google** : ne rien changer.
7. *Facultatif, après test* : **Attack Protection → CAPTCHA → Turnstile** (même clé secrète). Il protège aussi l'inscription directe par l'API. À activer seulement avec l'interrupteur à `on`, et vérifie aussitôt la connexion par pseudo **et** par e-mail ; en cas d'échec, désactive-le.

## 5. Vérifications dans le tableau de bord
- Après une inscription test : *Authentication → Users* montre une adresse `…@id.lebois.invalid`. N'envoie jamais de courrier à ces comptes depuis le tableau de bord.
- *Edge Functions → bois-auth → Logs* : aucun mot de passe, clé ou adresse ne doit apparaître.
- `select count(*) from coffre.login_ids;` augmente.
- Déroule la section 6 du rapport.
