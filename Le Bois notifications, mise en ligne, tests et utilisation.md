# Le Bois : notifications, mise en ligne, tests et utilisation

« LE BOIS — ÇA CHAUFFE ! » · 29 décembre 2026. L’audit et l’architecture sont dans le [document précédent](https://claude.ai/artifact/WuayDf72TXvGW3WJLHY5zS).

## Avant de commencer

- **Cette livraison s’ajoute à la refonte.** Si `le-bois-refonte.zip` n’est pas encore sur GitHub, envoie-le **d’abord**, puis `le-bois-notifications.zip`. Dans l’ordre inverse, des fichiers récents seraient écrasés par d’anciens.
- **Ordre obligatoire :** base de données, puis fonction d’envoi, puis GitHub. L’ancien site continue de fonctionner avec la nouvelle base.
- **Fais une sauvegarde** : Supabase → Database → Backups (si ton offre le permet) et, sur GitHub, Code → Download ZIP.
- Aucune donnée n’est supprimée par les nouvelles migrations.

## Mise en ligne, étape par étape

### 1. Base de données

1. Décompresse `le-bois-notifications.zip` sur ton ordinateur.
2. Supabase → **Database → Extensions** : active **pg\_cron**, puis **pg\_net**.
3. Supabase → **SQL Editor → New query**. Ouvre `supabase/migrations/0014_notifications_moteur.sql` avec le Bloc-notes, copie **tout**, colle, clique **Run**. Le message attendu est « Success ».
4. Nouvelle requête : même chose avec `0015_notifications_retours_pilotage.sql`. Toujours 0014 avant 0015.
5. Nouvelle requête, colle puis Run :

```sql
select jobname, schedule from cron.job where jobname like 'bois-%' order by 1;
```

Tu dois voir entre autres `bois-dispatch-push`, `bois-purge-outbox`, `bois-reengagement`, `bois-discovery`, `bois-digest`, `bois-campaigns`. S’ils manquent, active pg\_cron puis relance 0014 et 0015 (c’est sans risque).

6. Nouvelle requête : colle `supabase/verify_and_repair.sql`, Run. La colonne `statut` doit afficher **OK** partout (90 fonctions, 11 ouvertes aux visiteurs).

### 2. Les clés (seulement si les notifications n’ont jamais été configurées)

Dans SQL Editor, lance `select key from coffre.push_settings;`.

- **2 lignes** (`url`, `secret`) : c’est déjà configuré. **Ne régénère aucune clé**, passe à l’étape 3.
- **0 ligne** : ouvre `generer-cles-notifications.html` (double-clic), clique sur « Générer », note les trois valeurs en lieu sûr.

### 3. Fonction d’envoi (à faire dans tous les cas)

1. Supabase → **Edge Functions**. Ouvre `send-push` si elle existe, sinon **Deploy a new function → Via Editor** avec le nom exact `send-push`.
2. Remplace le contenu de `index.ts` par celui de `supabase/functions/send-push/index.ts`.
3. Ajoute un fichier (**Add file**) nommé exactement `handler.js` et colle le contenu de `handler.js`. `test.mjs` ne se colle pas ici.
4. Vérifie que **Verify JWT** est **désactivé**, puis **Deploy**.
5. **Edge Functions → Secrets** : les quatre noms du tableau de la section suivante doivent exister.
6. Si l’étape 2 montrait 0 ligne : dans SQL Editor, colle `supabase/migrations/0012_config_push.sql`, remplace `<REF>` (la partie avant `.supabase.co` de ton adresse Supabase) et `<SECRET>` (la même valeur que `PUSH_SECRET`), sans les chevrons, puis Run.

### 4. GitHub, sans ligne de commande

1. Ton dépôt → branche `main` → **Add file → Upload files**.
2. Ouvre le dossier décompressé et glisse **son contenu** (les dossiers `src` et `supabase`, le fichier `package.json`), pas le dossier lui-même.
3. Message : `Notifications et réengagement`. Clique **Commit changes**.

| Action | Fichiers |
| --- | --- |
| Nouveaux | `src/components/AdminNotifications.jsx`, `NotifBridge.jsx`, `Rendezvous.jsx` ; `src/routes/_authed/moi.notifications.jsx` ; `supabase/functions/send-push/` (3 fichiers) ; migrations `0014` et `0015` ; `supabase/tests/notifications.mjs` |
| Remplacés | `package.json` ; `src/components/AppShell.jsx` ; `src/lib/fn/admin.js`, `notifications.js` ; `src/lib/push.js` ; `moderation.jsx`, `moi.parametres.jsx`, `notifications.jsx` ; `supabase/tests/run.mjs` ; `supabase/verify_and_repair.sql` |
| À ne pas toucher | tout le reste, en particulier `.env`, `.env.example`, `public/`, `wrangler.jsonc` |
| À supprimer | rien |

### 5. Déployer et vérifier

1. Cloudflare → Workers & Pages → `le-bois` → vérifie que la variable de **build** `VITE_VAPID_PUBLIC_KEY` existe (clé publique). Sinon ajoute-la puis relance le déploiement.
2. Attends le déploiement (Deployments → statut réussi).
3. Sur un téléphone Android avec Chrome : Notifications → roue dentée → **Activer**. Sur iPhone (iOS 16.4 ou plus) : d’abord Partager → Sur l’écran d’accueil, puis ouvrir Le Bois depuis l’icône.
4. Avec un second compte, envoie un message privé au premier. **Ferme** l’application du premier et attends jusqu’à 2 minutes (l’application doit être inactive depuis 90 secondes avant l’envoi).
5. Rien reçu ? SQL Editor : `select category, status, reason, created_date from coffre.push_outbox order by created_date desc limit 10;` puis regarde Edge Functions → send-push → Logs (403 = `PUSH_SECRET` différent).

| `reason` | Signification |
| --- | --- |
| `active_in_app` | l’application était ouverte |
| `category_off` / `digest_mode` | réglage du destinataire |
| `daily_cap` | plafond du jour atteint |
| `not_configured` | pg\_net, adresse ou secret manquant |
| `emergency_stop` | arrêt d’urgence actif |
| statut `pending` | heures silencieuses, regroupement ou délai |

### En cas de problème

- **Couper les envois non essentiels :** page `/moderation` → Arrêt d’urgence.
- **Couper tous les push :** `delete from coffre.push_settings where key='url';` (le centre de notifications continue ; relancer 0012 pour rétablir).
- **Revenir à l’ancien site :** Cloudflare → Deployments → version précédente → Rollback. La base peut rester telle quelle. Je ne fournis pas de script qui annule les migrations.

## Configuration externe

Aucun secret n’est dans l’archive ni dans le code.

| Nom | Où | Secret ? |
| --- | --- | --- |
| `VITE_VAPID_PUBLIC_KEY` | Cloudflare, variable de build | non |
| `VAPID_PUBLIC_KEY` | Supabase, secrets des fonctions | non |
| `VAPID_PRIVATE_KEY` | Supabase, secrets des fonctions | **oui** |
| `VAPID_SUBJECT` | idem, `mailto:ton-adresse` | non |
| `PUSH_SECRET` | idem, et table `coffre.push_settings` | **oui** |

`SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY` sont fournis automatiquement à la fonction. Les tâches planifiées sont créées par les migrations. Aucune application native : ce sont des notifications web (PWA).

## Rapport de tests

Exécutés ici : 90/90 tests de base existants, **32/32 tests de notifications** (envoi simulé), 9 tests du Worker, 4 tests de la fonction d’envoi (Node), compilation, 22 parcours existants et 11 parcours de notifications dans Chromium. Seul échec : `boites.mjs` 38/39, parce que le dossier `supabase/rollback` est absent du dépôt reçu (antérieur à ce travail).

| Scénario demandé | Résultat | Comment |
| --- | --- | --- |
| Jamais sollicité | PASS | navigateur |
| Accepte | BLOCKED | demande un vrai service push |
| Refuse | PASS | navigateur, réponse du système simulée |
| Désactivé dans les réglages du téléphone | BLOCKED | appareil réel |
| Abonnement expiré | PASS | base et service simulé |
| Plusieurs appareils | PASS | base |
| Utilisateur actif | PASS | base |
| Catégorie désactivée | PASS | base et navigateur |
| Heures silencieuses | PASS | base |
| Plafond quotidien | PASS | base |
| Nombreuses réactions | PASS | base |
| Message privé, Boîte à Bois, Coin, Tribunal | PASS | base |
| Contenu supprimé avant envoi | PASS | base |
| Blocage entre deux personnes | PASS | base (blocage de conversation) |
| Intervention Mesquin anonyme | PASS | base : aucune trace de l’identité Chill |
| Absent plusieurs jours | PASS | base |
| Suspension globale | PASS | base et navigateur |
| Réception réelle sur Android et iPhone | NOT TESTED | à faire après mise en ligne |
| `index.ts` sous Deno, pg\_cron et pg\_net réels, site déployé | BLOCKED | pas d’accès à tes services |
| Charge et performances | NOT TESTED |  |

**Tant que la réception réelle n’est pas vérifiée sur un téléphone, ne considère pas le push comme opérationnel.**

## Guide d’utilisation

### Pour les membres

- **Activer :** la proposition apparaît après quelques usages, ou via Notifications → roue dentée. « Plus tard » la repousse de 7 jours, puis de 30.
- **Régler :** catégories, tout activer ou désactiver, au fil de l’eau ou résumé du soir, heures silencieuses (22 h à 8 h par défaut), aperçu Discret, Complet ou Muet.
- **Centre :** tout lire, supprimer, « Ne plus recevoir ce type ». Il fonctionne sans push.
- **Mesquin :** l’écran verrouillé reste générique.

### Pour l’administrateur (`/moderation`)

- **Statistiques (30 jours) :** abonnés, activation, désactivations, ouvertures et retours par catégorie, J7 et J30. « Envoyée » veut dire transmise au service d’envoi, pas affichée sur le téléphone. Le compteur de désactivations est une approximation.
- **Créer une campagne :** titre, message, variante B facultative, page, audience, puis **Enregistrer le brouillon**.
- **Programmer :** choisis la date (au moins 10 minutes plus tard), clique Programmer et confirme le nombre de destinataires. Une campagne par 24 heures.
- **Suspendre ou annuler :** boutons sous la campagne. L’arrêt d’urgence coupe tout ce qui n’est pas essentiel.
- **Plafond :** 0 à 5 par jour, 3 par défaut.

## Limites à connaître

- La réduction automatique se limite à deux règles : une catégorie peu urgente jamais ouverte après 8 envois est mise en sourdine, et une campagne suivante est suspendue si trop de gens se désabonnent.
- Les rendez-vous (Réveil, Ça chauffe, Débrief) sont un bloc de discussions actives dans le centre, sans rédaction automatique.
- Il n’existe pas de blocage global entre membres dans Le Bois : le blocage pris en compte est celui d’une conversation ou d’une Boîte.
