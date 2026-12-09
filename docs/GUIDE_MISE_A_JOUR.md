# LE BOIS — Guide de mise à jour (messagerie façon WhatsApp, notifications téléphone, fenêtres, likes)

Cette mise à jour **s'ajoute à ton dépôt GitHub existant** : tu ne le remplaces pas. Tu copies seulement les fichiers du dossier la racine de ce dossier (même chemins que dans ton dépôt) et tu exécutes un peu de SQL dans Supabase. Ton historique, tes secrets, tes réglages et tes données restent intacts.

Durée : environ 45 minutes la première fois (la partie « notifications téléphone » demande le plus de gestes ; le reste est rapide).

---

## Ce que tu obtiens

| Demande | Ce qui est fait |
|---|---|
| **Taguer / répondre à un message** (Messenger, WhatsApp) | Glisser un message vers la droite (ou appui long → *Répondre*) : le message cité apparaît dans la bulle, un toucher dessus mène au message d'origine. Dans les **coins**, `@pseudo` tague un membre (liste de suggestions pendant la saisie) : il reçoit une notification. |
| **Fenêtres de création / publication** | Toutes les fenêtres (Fendre le bois, Ouvrir un coin, Ouvrir un tribunal, Identité, Signaler, Partager) ont l'en-tête fixe, le contenu qui défile **à l'intérieur**, et le bouton d'action toujours visible. La page derrière est figée : plus de fenêtre qui « bouge ». |
| **Notifications sur le téléphone** | Notifications Web Push : le téléphone vibre même application fermée / écran verrouillé. Toucher la notification ouvre la bonne discussion. Pastille sur l'icône de l'application. |
| **Messagerie comme WhatsApp (sans vidéo)** | Ouverture sur le **premier message non lu**, séparateur « 12 messages non lus », bouton ↓ avec le **nombre de nouveaux messages**, pastilles de non-lus dans la liste et sur l'onglet *Les Coins*, heures, jours (« Aujourd'hui », « Hier »), coches ✓ / ✓✓ en message direct, sourdine, suppression « pour tous », chargement des anciens messages en remontant. |
| **Un seul like par compte** | Vérifié et durci : une réaction par compte et par publication, quel que soit le masque Mesquin ou la session (voir §7). |

---

## 0. Avant de commencer

1. Sur GitHub, crée une branche de sécurité (facultatif mais conseillé) : *Code → branche `main` → « View all branches » → New branch* `avant-messagerie`.
2. Tu as besoin de : ton compte GitHub, ton projet Supabase, ton hébergeur (Cloudflare).
3. **Ordre à respecter** : SQL d'abord (étape 1), le code ensuite (étape 6). L'ancienne version de l'application continue de fonctionner avec le nouveau SQL ; l'inverse non.

---

## Étape 1 — Mise à jour de la base (SQL) — 5 min

1. Supabase → **SQL Editor → New query**.
2. Ouvre le fichier `sql/0011_messagerie_push.sql` de ce zip, copie **tout** son contenu, colle-le, clique **Run**.
3. Résultat attendu : « Success. No rows returned ». Le script est rejouable sans risque.

Ce que fait ce script : nouvelles colonnes de messages (citation, tags), état de lecture par personne, abonnements aux notifications, nouvelles fonctions (`bois_chat_open`, `bois_chat_read`, `bois_unread_messages`, `bois_chat_mute`, `bois_delete_message`, `bois_push_subscribe`…), mise à jour de l'envoi de messages et de la liste des coins. **Tous les messages existants sont considérés comme lus** au déploiement (personne ne reçoit des centaines de « non lus »).

---

## Étape 2 — Générer les clés de notification — 3 min

1. Ouvre `_GUIDE_ET_OUTILS/outils/generer-cles-vapid.html` dans ton navigateur (double-clic).
2. Clique **Générer mes clés**. Tu obtiens trois valeurs : **clé publique**, **clé privée**, **secret d'appel**.
3. Copie-les dans un endroit **privé** (gestionnaire de mots de passe, note protégée).

> ⚠ La clé privée et le secret d'appel ne vont **jamais** sur GitHub ni dans le code. Si tu perds ces valeurs, regénère-les : les téléphones devront simplement réactiver les notifications.

---

## Étape 3 — Déployer la fonction d'envoi — 10 min

1. Supabase → **Edge Functions → Deploy a new function → Via Editor**.
2. Nom exact : `send-push`.
3. Supprime le code d'exemple, colle le contenu de `_GUIDE_ET_OUTILS/edge-function/index.ts`.
4. **Désactive « Verify JWT »** (réglage de la fonction) : la fonction est appelée par la base, pas par un utilisateur ; elle se protège avec le secret d'appel. Puis **Deploy**.
5. Supabase → **Edge Functions → Secrets → Add new secret**, crée ces 4 secrets :

| Nom | Valeur |
|---|---|
| `VAPID_PUBLIC_KEY` | la clé **publique** de l'étape 2 |
| `VAPID_PRIVATE_KEY` | la clé **privée** de l'étape 2 |
| `VAPID_SUBJECT` | `mailto:ton-adresse@exemple.com` (ton e-mail) |
| `PUSH_SECRET` | le **secret d'appel** de l'étape 2 |

(`SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY` existent déjà automatiquement pour les fonctions.)

---

## Étape 4 — Relier la base à la fonction — 5 min

1. Supabase → **Database → Extensions** : active **pg_net** (cherche « pg_net », interrupteur sur ON).
2. **SQL Editor → New query** : ouvre `sql/0012_config_push.sql`.
3. Remplace `<REF>` par l'identifiant de ton projet (c'est la partie avant `.supabase.co` dans ton URL Supabase) et `<SECRET>` par le **secret d'appel** (le même que `PUSH_SECRET`). Retire les chevrons `< >`.
4. **Run**. La dernière ligne doit afficher 2 lignes (`secret`, `url`).

---

## Étape 5 — Variable de l'application (clé publique) — 3 min

L'application a besoin de la clé **publique** pour proposer les notifications.

- **Cloudflare** : Workers & Pages → ton projet `le-bois` → **Settings → Variables and secrets** (variables de *build*) → ajoute `VITE_VAPID_PUBLIC_KEY` = la clé publique. Garde-la au même endroit que `VITE_SUPABASE_URL`.
- Pour le développement local, ajoute aussi la ligne `VITE_VAPID_PUBLIC_KEY=...` dans ton `.env`.

Sans cette variable, tout fonctionne sauf les notifications téléphone (la carte « Notifications » n'apparaît pas).

---

## Étape 6 — Envoyer les fichiers sur GitHub — 10 min

Le dossier la racine de ce dossier contient **37 fichiers** (26 modifiés, 11 nouveaux) rangés avec leurs chemins réels. La liste complète est dans `LISTE_DES_FICHIERS.md`.

### Méthode A — depuis le site GitHub (sans rien installer)
1. Ton dépôt → branche `main` → **Add file → Upload files**.
2. Glisse **le contenu** du dossier la racine de ce dossier (les dossiers `src`, `public`, `supabase` et le fichier `vite.config.js`) dans la zone. GitHub garde l'arborescence et remplace les fichiers du même nom.
3. Message de commit : `Messagerie façon WhatsApp, notifications, fenêtres`. **Commit changes**.
4. L'hébergeur reconstruit automatiquement (1 à 3 minutes).

### Méthode B — en ligne de commande
```bash
cd le-bois
git pull
# copie le contenu de depot/ par-dessus le dépôt (mêmes chemins), puis :
git status            # doit lister les fichiers de LISTE_DES_FICHIERS.md, rien d'autre
git add -A
git commit -m "Messagerie façon WhatsApp, notifications, fenêtres"
git push
```

> Les fichiers `supabase/functions/send-push/index.ts` et `supabase/tests/run.mjs` sont dans le dépôt pour mémoire et pour les tests ; ils n'influencent pas le site.

---

## Étape 7 — Vérifications (checklist)

Utilise **deux comptes** (par exemple ton téléphone et un ordinateur).

**Fenêtres**
- [ ] Sur téléphone : *Fendre le bois*, saisir un long texte, ouvrir le clavier, faire défiler : la fenêtre ne bouge pas, le bouton reste visible.
- [ ] Même test pour *Ouvrir un coin*, *Ouvrir un tribunal*, *Signaler*.

**Messagerie**
- [ ] Compte A écrit 3 messages dans un coin ; compte B voit la pastille **3** sur *Les Coins* puis sur le coin.
- [ ] B ouvre le coin : arrive sur « 3 messages non lus » ; la pastille disparaît.
- [ ] B glisse un message vers la droite, répond : la citation apparaît chez A ; toucher la citation mène au message d'origine.
- [ ] A écrit `@pseudo-de-B` : suggestion pendant la saisie, B reçoit une notification de tag.
- [ ] En message direct : ✓ envoyé puis ✓✓ bleu quand l'autre a lu.
- [ ] Menu ⋮ → *Couper les notifications* : plus de bannière pour ce coin.

**Notifications téléphone**
- [ ] *Moi → Paramètres* (ou page *Notifications*) → **Activer** → accepter la demande du navigateur.
- [ ] Ferme l'application, l'autre compte écrit : notification sur le téléphone ; la toucher ouvre la discussion.
- [ ] **iPhone** : ne fonctionne que si l'application est ajoutée à l'écran d'accueil (Safari → Partager → Sur l'écran d'accueil), iOS 16.4 minimum.

**Likes**
- [ ] Liker un bois, changer de masque Mesquin, revenir : le like est toujours là et ne peut pas être doublé.

Si quelque chose ne marche pas : *Dépannage* ci-dessous.

---

## 8. Décisions prises (à corriger si je me suis trompé)

1. **« Targuer des messages »** : j'ai compris « répondre à un message précis (citation) » **et** « taguer quelqu'un avec @ ». Les deux sont livrés.
2. **« Conduit au dernier message qu'il a laissé »** : comme sur WhatsApp, l'ouverture se place sur **le premier message non lu** (là où la personne s'était arrêtée). S'il n'y a rien de non lu, elle arrive en bas.
3. **Likes** : le compte (pas le masque) porte la réaction. Une personne peut **retirer** son like (toucher la même réaction), ce qui ramène le compteur à 0 ; elle ne peut jamais en avoir deux. Si tu veux un like **définitif** (impossible à retirer), c'est une modification d'une ligne dans `bois_react` : dis-le-moi.
4. **Vie privée** : sur l'écran verrouillé, tout ce qui concerne le masque **Mesquin** (réponse à un bois anonyme, tag reçu sous masque, message dans un coin rejoint en Mesquin) s'affiche seulement « Nouvelle notification / Nouveau message ». Les sanctions de la modération aussi. Les noms de coins et extraits ne s'affichent que pour les membres Chill.
5. **Messages directs** : une seule notification pour la **demande** de conversation ; ensuite pastille + notification téléphone (plus de notification répétée dans la liste à chaque message).
6. **Coches ✓✓** : en message direct seulement (pas dans les coins).

**Pas inclus pour l'instant** (volontairement) : photos / messages vocaux dans la messagerie, indicateur « en train d'écrire », réactions emoji sur les messages. Les photos demandent aussi d'adapter le nettoyage des images orphelines ; je peux le faire dans une prochaine étape.

---

## Dépannage

| Symptôme | Cause probable | Solution |
|---|---|---|
| Erreur lors du Run de 0011 | Une ancienne fonction a été modifiée à la main | Envoie-moi le message d'erreur exact |
| Pas de carte « Notifications » | `VITE_VAPID_PUBLIC_KEY` absente au moment du build | Étape 5 puis redéployer (ou « Retry deployment ») |
| « Activer » ne fait rien / refus | Autorisation bloquée dans le navigateur | Réglages du site → Notifications → Autoriser |
| Aucune notification reçue | pg_net désactivé, mauvais secret ou fonction mal nommée | Vérifie : pg_net ON ; `PUSH_SECRET` identique dans 0012 ; fonction nommée `send-push` ; Supabase → Edge Functions → send-push → **Logs** (une ligne `403` = secret différent) |
| Notifications uniquement quand l'app est fermée | Normal | Application ouverte = pastilles à la place (comme WhatsApp) |
| iPhone : rien | Application non installée sur l'écran d'accueil | Voir checklist |
| La page paraît ancienne après déploiement | Cache du service worker | Fermer complètement l'application et la rouvrir (ou Chrome → Application → Service Workers → Unregister) |

## Retour en arrière
Restaure les fichiers depuis la branche `avant-messagerie` (ou `git revert` du commit). Les nouvelles colonnes SQL ne gênent pas l'ancienne version ; rien à défaire dans la base.

## Tests automatiques (facultatif)
`npm run test:db` : **90 tests** (72 existants + 18 nouveaux : non-lus, citations, tags, sourdine, suppression, pages d'historique, notifications, un seul like). J'ai aussi corrigé ce script : il tentait d'exécuter `verify_and_repair.sql` (qui n'est pas une migration) et s'arrêtait avant les tests.
