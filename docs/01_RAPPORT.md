# Identité Bois — Rapport d'audit et d'implémentation

## 1. Audit de l'existant

| Sujet | Avant |
|---|---|
| Inscription | E-mail + mot de passe (8 min.) via Supabase Auth, code OTP facultatif, ou Google |
| Connexion | E-mail + mot de passe, puis TOTP si activé |
| Mot de passe oublié | Lien par e-mail → `/reset-password` |
| Google | OAuth Supabase, retour sur `/auth/callback` |
| Profil Chill | Créé par `bois_onboarding` (18 ans et +, pseudo unique, non modifiable) |
| Mesquin | Masque de session (`coffre.aliases`), créé à l'entrée et renouvelable |
| Dépendances | Tout est rattaché à `auth.users.id` (UUID). Tables privées dans `coffre`, accès par fonctions `bois_*` |
| Contraintes | RLS sans politique, aucun accès direct navigateur, TOTP vérifié par le serveur (aal2), suspendu/banni = écriture bloquée |

## 2. Architecture retenue et alternatives

| Critère | **A. Alias technique + Supabase Auth (retenue)** | B. Jetons émis par une fonction maison | C. Comptes anonymes / téléphone / tiers |
|---|---|---|---|
| Sécurité | Hachage, sessions, TOTP éprouvés | Toute la sécurité à réécrire | Anonyme : pas de mot de passe sans e-mail |
| Compatibilité | Totale (anciens comptes inchangés) | Lourde | Faible |
| Maintenance | Faible | Élevée | Moyenne |
| Coût | Gratuit dans les quotas | Gratuit mais coûteux en temps | SMS payants |
| Sessions | Gérées par Supabase | À gérer soi-même | Variable |
| MFA | Conservée | À refaire | Variable |
| Récupération | Clé + codes + e-mail facultatif | Idem | SMS / tiers |
| Perte de données | Aucune (rien déplacé) | Risque à la bascule | Risque de doubles comptes |
| Future appli mobile | La même fonction HTTP sert l'appli | Idem | Variable |

**Trois identifiants distincts** : pseudo Chill (public), identifiant de connexion (privé, `coffre.login_ids`), UUID interne (référence, jamais modifié). Un nouveau compte reçoit une adresse interne aléatoire `…@id.lebois.invalid`, sans lien avec le pseudo, jamais affichée et incapable de recevoir du courrier.

## 3. Ce qui a été réalisé
- Inscription : accueil → pseudo (disponibilité, variantes) → mot de passe (10 min., indicateur, fuites connues) → protection → âge et consentement → CAPTCHA → création → clé affichée une fois.
  - **Écart avec la mission** : la clé est montrée juste *après* la création (elle doit être liée au compte). La session n'est ouverte dans l'application qu'après la confirmation de sauvegarde.
- Connexion par pseudo/identifiant ; l'e-mail fonctionne toujours dans le même champ.
- Récupération : clé, 8 codes à usage unique, ou adresse de secours facultative. Sessions fermées après changement.
- Centre de sécurité (`Moi → Sécurité`), bannière de migration non bloquante, page `/identite`, export enrichi.
- TOTP conservé ; retrait d'un téléphone perdu avec mot de passe + code de secours.
- Interrupteur `VITE_BOIS_IDENTITY` : tant qu'il est à `off`, les écrans d'inscription et de connexion restent ceux d'avant.

**Choix à connaître**
- Avec TOTP actif, un code de secours ne change **pas** le mot de passe (sinon deux codes d'une même feuille suffiraient à prendre le compte). Il faut la clé ou l'adresse de secours.
- Changer d'identifiant ne change pas le pseudo Chill (renommer casserait abonnements et mentions).
- MFA non imposée aux nouveaux comptes : proposée dans le centre de sécurité.

## 4. Protections
- Secrets de récupération : seules des empreintes HMAC-SHA256 avec un secret serveur (`RECOVERY_PEPPER`).
- Limites stockées en base (identifiants et adresses hachés). Un tiers qui tape ton pseudo déclenche un CAPTCHA, il ne verrouille pas ton compte.
- CAPTCHA vérifié côté serveur, à usage unique ; mode de secours limité si Cloudflare tombe.
- Messages identiques pour « compte inconnu » et « mauvais secret » ; durée plancher sur les échecs de connexion.
- Session révoquée = refusée immédiatement par les fonctions `bois_*`.
- Aucune fonction ne permet à un administrateur de récupérer le compte de quelqu'un. (Comme toujours, la personne qui détient les clés du projet Supabase a tous les droits techniques.)

## 5. Résultats des tests

| Commande | Résultat |
|---|---|
| `npm run test:auth` (nouveau) | 31 réussis, 0 échec |
| `npm run test:db` | tout réussit sauf **1 échec qui existait avant** : `supabase/rollback/0013_rollback.sql` manque dans le ZIP reçu |
| `npm run test:push`, `npm run test:worker` | réussis |
| `npm run build` | réussi avec l'interrupteur à `on` et à `off` |
| Écrans (navigateur 360 px, serveur simulé) | inscription, connexion, récupération, page identité vérifiées visuellement. Le centre de sécurité et la bannière n'ont **pas** été vus à l'écran |

**Ce que ces tests ne prouvent pas** : Supabase Auth, Turnstile, l'envoi d'e-mails et la liste de mots de passe divulgués sont **simulés**. Rien n'a été essayé sur un projet Supabase réel, et rien n'a été déployé.

Une relecture de sécurité indépendante (lecture du code) a relevé 8 points : les blocages abusifs, le double code avec TOTP, la durée de réponse, le message CAPTCHA et la récupération interrompue ont été corrigés. Les points dépendant de réglages sont dans le guide Supabase.

## 6. À valider en préproduction (avant d'activer)
1. La fonction crée bien un compte avec une adresse `.invalid`.
2. Connexion par pseudo depuis deux réseaux : les limites sont par utilisateur (transfert d'IP activé).
3. La liste des sessions s'affiche et une session fermée est refusée.
4. Compte Google : création du mot de passe puis connexion par pseudo.
5. « Require current password » activé : lien de réinitialisation par e-mail et création de mot de passe Google fonctionnent encore.
6. Retrait TOTP par code de secours.
7. Si CAPTCHA activé dans Supabase : la connexion par pseudo marche encore.
8. L'alerte « mot de passe modifié » apparaît (le déclencheur sur `auth.users` peut être refusé par l'hébergeur ; il est alors ignoré sans erreur).

## 7. Limites restantes
- Tout perdre (mot de passe, clé, codes, adresse) = compte perdu. C'est voulu.
- La vérification de disponibilité révèle qu'un identifiant est pris, même s'il diffère du pseudo public (limitée à 90 essais / 10 min).
- L'inscription Supabase directe par e-mail reste ouverte (nécessaire à Google) ; le CAPTCHA Supabase la limite.
- Les jetons déjà émis restent valables jusqu'à expiration pour les accès qui ne passent pas par `bois_*` (temps réel, stockage).
- Perdre ou changer `RECOVERY_PEPPER` invalide toutes les clés et tous les codes.
- **Hors mission mais important** : `send-push` et la purge utilisent encore l'ancienne clé `service_role`, que Supabase prévoit de retirer fin 2026 / début 2027. À vérifier rapidement.
