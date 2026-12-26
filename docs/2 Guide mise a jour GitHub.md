# Guide de mise à jour GitHub (sans terminal)

Durée : suis les étapes dans l'ordre, sur un ordinateur, avec Chrome ou Edge.

## 0. Ordre général
1. Sauvegarder. 2. Appliquer la migration (guide 3). 3. Envoyer les fichiers sur une branche. 4. Vérifier. 5. Fusionner. 6. Vérifier le site. 

## 1. Sauvegarder
Sur la page du dépôt : bouton vert **Code → Download ZIP**. Garde ce fichier. Note aussi la date du dernier déploiement dans Cloudflare.

**Si tu as modifié le dépôt depuis le ZIP que tu m'as envoyé**, ne remplace pas les fichiers concernés sans comparer : tes changements seraient écrasés.

## 2. Préparer les fichiers
Décompresse `le-bois-boites-fichiers.zip`. Tu dois voir directement les dossiers `branding`, `public`, `src`, `supabase`, `worker` et les fichiers `package.json`, `package-lock.json`, `wrangler.jsonc`.

## 3. Envoyer
1. Ouvre la page principale (racine) du dépôt.
2. **Add file → Upload files**.
3. Depuis le dossier décompressé, sélectionne **tout le contenu** (les 5 dossiers et 3 fichiers, pas le dossier qui les contient) et glisse-le dans la page.
4. Vérifie que la liste montre des chemins comme `src/lib/boxes.js`, et **36 fichiers**.
5. Message : `Ajout des Boîtes à bois`.
6. Choisis **Create a new branch for this commit and start a pull request**, nom `boites-a-bois`.
7. **Propose changes**, puis **Create pull request**.

GitHub remplace les fichiers de même chemin, ajoute les nouveaux et ne supprime rien. **Aucune suppression ni aucun renommage n'est nécessaire.** Les noms contenant `$` (par exemple `b.$slug.jsx`) sont normaux : ne les renomme pas. `src/routeTree.gen.ts` est généré à la construction.

## 4. Vérifier avant de fusionner
- Onglet **Files changed** : 36 fichiers (17 ajoutés, 19 modifiés).
- En bas de la pull request : attends la coche verte (tests et construction). En cas de croix rouge, ne fusionne pas ; ouvre **Details** et copie l'erreur.

## 5. Publier
**Merge pull request → Confirm merge.** Cloudflare déploie la branche principale. Suis-le dans **Cloudflare → Workers & Pages → le-bois → Deployments**. Aucune variable d'environnement à ajouter.

## 6. Vérifier le site en ligne
- [ ] Connexion, fil, Coins, Tribunaux fonctionnent.
- [ ] Moi → « Ma boîte à bois » : créer une boîte.
- [ ] Ouvrir son lien en navigation privée, envoyer un message en invité.
- [ ] Le lire, le publier, répondre (badge « LE CONCERNÉ »).
- [ ] Générer une carte, scanner le QR code avec un téléphone, tester le bouton Partager.
- [ ] Ajouter une image de couverture.
- [ ] Vérifier une notification (y compris push si activé).
- [ ] Coller le lien dans WhatsApp : l'aperçu montre la boîte.

Si l'ancienne version s'affiche, ferme complètement l'application et rouvre-la.

## 7. Revenir en arrière
1. Cloudflare → Deployments → déploiement précédent → **Rollback** (immédiat).
2. GitHub → ta pull request fusionnée → **Revert**, puis fusionne, pour que le dépôt corresponde au site.
3. La base peut rester telle quelle. Script de retour arrière seulement si tu veux tout effacer (guide 3). L'ancien code ne sait pas afficher une publication « boîte » déjà envoyée dans le fil : dépublie-la avant.

## 8. Liste des fichiers
| Fichier (chemin exact) | Action | Précaution |
|---|---|---|
| `branding/make-og.mjs` | Remplacer |  |
| `package-lock.json` | Remplacer | Remplacer en même temps que package.json |
| `package.json` | Remplacer | Remplacer en même temps que package-lock.json |
| `public/og/boite.png` | Ajouter |  |
| `src/components/AppShell.jsx` | Remplacer |  |
| `src/components/PostCard.jsx` | Remplacer |  |
| `src/components/boxes/BoxComposer.jsx` | Ajouter |  |
| `src/components/boxes/BoxFormSheet.jsx` | Ajouter |  |
| `src/components/boxes/BoxReportDialog.jsx` | Ajouter |  |
| `src/components/boxes/Parts.jsx` | Ajouter |  |
| `src/components/boxes/ShareCardSheet.jsx` | Ajouter |  |
| `src/lib/boxes.js` | Ajouter |  |
| `src/lib/constants.js` | Remplacer |  |
| `src/lib/fn/boxes.js` | Ajouter |  |
| `src/lib/media.js` | Remplacer |  |
| `src/lib/shareCard.js` | Ajouter |  |
| `src/lib/useIdentity.js` | Remplacer |  |
| `src/routes/_authed/boites.jsx` | Ajouter |  |
| `src/routes/_authed/moderation.jsx` | Remplacer |  |
| `src/routes/_authed/moi.boites.$boxId.jsx` | Ajouter |  |
| `src/routes/_authed/moi.boites.index.jsx` | Ajouter |  |
| `src/routes/_authed/moi.confidentialite.jsx` | Remplacer |  |
| `src/routes/_authed/moi.index.jsx` | Remplacer |  |
| `src/routes/_authed/notifications.jsx` | Remplacer |  |
| `src/routes/_authed/p.$postId.jsx` | Remplacer |  |
| `src/routes/b.$slug.jsx` | Ajouter |  |
| `src/routes/b.$slug_.m.$messageId.jsx` | Ajouter |  |
| `supabase/migrations/0013_boites_a_bois.sql` | Ajouter | À exécuter aussi dans Supabase (guide 3) |
| `supabase/migrations/verify_and_repair.sql` | Remplacer |  |
| `supabase/rollback/0013_rollback.sql` | Ajouter | Ne PAS exécuter, sauf retour arrière |
| `supabase/tests/boites.mjs` | Ajouter |  |
| `supabase/tests/run.mjs` | Remplacer |  |
| `supabase/verify_and_repair.sql` | Remplacer |  |
| `worker/index.js` | Remplacer |  |
| `worker/test.mjs` | Remplacer |  |
| `wrangler.jsonc` | Remplacer | Si tu avais changé le nom du Worker (ligne name), garde ton nom |
