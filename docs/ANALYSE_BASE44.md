# Analyse du code Base44 — bugs, failles et écarts au cahier des charges

Source analysée : 172 fichiers (TanStack Start, React 19, Tailwind 3 + shadcn, `@base44/sdk`, entités avec RLS, `createServerFn`).
Pour chaque point : **problème → correction dans cette version**.

## A. Failles de confidentialité (le cœur du cahier des charges : Chill ≠ Mesquin)

| # | Problème Base44 | Correction |
|---|---|---|
| 1 | **Lien alias ↔ compte** : `Message.author_ref`, `RecordOwner` et la lecture admin permettaient de relier un pseudo Mesquin à un compte. | Les propriétaires vivent dans le schéma privé `coffre`, jamais exposé par l'API. Seule la fonction admin `bois_admin_trace` peut les lire (priorité ≥ 3, motif ≥ 10 caractères, toujours journalisée dans `coffre.audit_log`). |
| 2 | **Votes reliables** (sondages, tribunaux) à un utilisateur. | `coffre.poll_votes` / `tribunal_votes` ne sont reliés à aucun contenu publié ; l'export RGPD le précise. |
| 3 | **Messages de groupe lisibles par des non-membres.** | Lecture uniquement via `bois_group_room`, qui vérifie l'appartenance et la politique d'archive. |
| 4 | **L'admin pouvait lire les messages privés.** | Aucune fonction admin ne touche aux messages directs. |
| 5 | Photos de profil : URL externe libre (pistage possible). | `https://` obligatoire ; images postées uniquement via le bucket privé, JPEG recompressé (EXIF/GPS supprimés), noms aléatoires sans identifiant. |
| 6 | Compteur de rotation du pseudo comptait les **connexions** et non les renouvellements manuels. | 5 renouvellements **manuels** / 24 h ; un nouvel onglet = nouveau masque sans consommer le quota. |
| 7 | Suppression de compte **incomplète** (restes de données). | `bois_delete_account` : publications supprimées, commentaires/messages anonymisés, coins transmis ou fermés, puis suppression du compte et cascade sur tout le coffre. |
| 8 | Téléphone : regex ne reconnaissait que 8 chiffres. | Numéros camerounais à 9 chiffres, avec/sans +237, séparateurs libres. |
| 9 | Libellé / pseudo d'un signalement **fournis par le client** donc falsifiables. | Calculés côté serveur. |

## B. Bugs fonctionnels

| # | Problème | Correction |
|---|---|---|
| 10 | Énumération de motifs incohérente (`menaces` / `menace`) → signalements rejetés. | Une seule liste, partagée interface/base. |
| 11 | Notifications toujours affichées en « chill », quelle que soit l'identité active. | Filtrées par identité active (`system` + mode courant). |
| 12 | Tribunaux jamais clôturés. | Fermeture automatique (pg_cron) **et** à la demande (`coffre.close_expired`). |
| 13 | Pagination du fil : éléments sautés ; réponse parfois `posts`, parfois `items`. | Pagination par décalage, format unique, bouton « Voir plus de bois ». |
| 14 | Contenu auto-masqué jamais restauré après rejet du signalement. | `dismiss` restaure ; doublons de signalements nettoyés. |
| 15 | Auto-masquage mal défini. | 3 comptes distincts, ou 1 seul pour `mineur` / `contenu_intime`. |
| 16 | `closes_at` des sondages ignoré. | Sondages clos à l'échéance. |
| 17 | Groupes privés acceptaient des demandes en attente. | Code d'invitation requis ; demandes uniquement pour les coins « sur demande ». |
| 18 | Barre de navigation à 4 entrées (« Plus ») contre la règle des 3 pages. | 3 entrées ; le reste dans le menu. |

## C. Fonctions du cahier des charges absentes (ajoutées)

Favoris (écran + RPC), abonnements Chill, messagerie directe Chill↔Chill (demande / acceptation / refus / blocage), approbation des membres, exclusion/bannissement/promotion, règles et politique d'archive du coin, lien d'invitation, signalement d'un message, double authentification TOTP, export RGPD, console de modération complète (traçage, rétablissement).

## D. Dépendances à la plateforme supprimées

`@base44/sdk`, `base44:document`, rendu serveur propriétaire, authentification de la plateforme. Remplacés par Supabase (Postgres, Auth, Storage) + site statique (Vite). Les 4 composants shadcn absents du dump ont été reconstruits.
