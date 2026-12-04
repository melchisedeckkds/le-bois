# Sécurité et vie privée

## Modèle
- La clé `anon` est publique. Toute la sécurité repose sur la base.
- **RLS activée sur toutes les tables, sans aucune politique, et aucun droit direct** pour `anon`/`authenticated` : le navigateur ne peut lire ou écrire aucune table.
- Seules les fonctions `public.bois_*` sont appelables, par `authenticated` uniquement (`supabase.rpc`). Elles sont `SECURITY DEFINER`, fixent `search_path`, et n'utilisent que `auth.uid()` — jamais un identifiant fourni par le client.
- Le schéma `coffre` (propriétaires des contenus, alias, votes, favoris, journal d'audit…) n'est pas exposé par l'API.
- Un test vérifie que seule la table `profiles` porte un `user_id` dans `public`.

## Séparation Chill / Mesquin
Le pseudo Mesquin est lié à la **session** (marqueur en `sessionStorage`) ; un nouvel onglet donne un nouveau masque. Le lien contenu → compte n'existe que dans `coffre.record_owners`. Les votes ne sont reliés à aucun contenu. La levée du masque est réservée aux admins, aux signalements graves (priorité ≥ 3), avec motif obligatoire, et chaque consultation est journalisée.

## Autres protections
Majorité (18+) vérifiée côté serveur · détection d'e-mails, de téléphones et d'adresses précises · limiteurs de débit par action · TOTP imposé **côté serveur** (niveau aal2 vérifié dans `coffre.uid()`) · images recompressées sans EXIF, bucket privé, URL signées de 15 min · en-têtes de sécurité (`public/_headers`).

## À faire avant l'ouverture publique
1. Faire relire les CGU, la politique de confidentialité et le traitement des signalements par un juriste (droit camerounais ; le RGPD s'applique si des résidents de l'UE sont concernés).
2. Désigner un point de contact pour les demandes des autorités : la levée du masque doit suivre une procédure écrite.
3. Prévoir une sauvegarde régulière de la base (`pg_dump`).

## Tags @ (« Bûcheron » / « Bûche »)
Un bois peut taguer jusqu'à 3 personnes. **Bûcheron** = l'auteur d'un bois qui tague (Chill ou Mesquin) ; **Bûche** = la personne taguée, affichée aussi devant son pseudo quand elle répond **en Chill**.
Garde-fous de confidentialité, tous vérifiés par les tests :
- **Seules les identités Chill sont taguables.** Un masque Mesquin n'apparaît jamais dans l'autocomplétion ni dans un tag.
- Le tag ne stocke que le pseudo Chill de la cible (public par nature) ; aucun lien auteur → compte n'est créé. Un auteur Mesquin reste anonyme, y compris pour la personne taguée.
- **Impossible de se taguer soi-même** (cela relierait publiquement un masque à son propre Chill).
- La notification à la personne taguée est générique (« Un bois parle de toi ») et visible **uniquement en mode Chill**.
- La personne taguée n'est badgée « Bûche » que si elle répond en Chill ; une réponse Mesquin ne porte aucun badge, donc rien ne la relie à ce bois.
- Réglage « Autoriser les autres à me taguer » (tout le monde / personne). Volontairement **pas** d'option « seulement mes abonnements » : elle réduirait l'anonymat des auteurs Mesquin (« l'auteur est forcément quelqu'un que je suis »). Un compte qui refuse les tags renvoie la même erreur qu'un pseudo inexistant.
- Droit de réponse : page « Bois où je suis tagué », commentaire avec badge, bouton « Me retirer » (le tag disparaît, pas le texte).
- Anti-harcèlement : 10 bois avec tags par jour, 3 tags de la même personne par semaine, 120 recherches de pseudos par heure ; le signalement d'une personne taguée compte double et passe en priorité haute.
- Suppression de compte : le pseudo est retiré de tous les tags.

## Liens partagés et signaux en direct

- `bois_share_preview` est la SEULE fonction exécutable sans connexion. Elle ne renvoie jamais de nom d'auteur ni de masque.
- Confessions et ragots : aucun texte dans l'aperçu. Publications avec personnes taguées : aucun extrait. Contenu masqué/supprimé/inconnu : carte générale. Coins privés : nom caché.
- Le jeton de partage n'est lié à aucun compte (`share_links` n'a pas de `user_id`).
- Les signaux temps réel ne contiennent que `{type, id, pid}` : aucun contenu, aucun compte.
