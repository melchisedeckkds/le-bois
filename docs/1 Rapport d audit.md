# LE BOIS — Boîtes à bois : rapport d'audit et choix d'architecture

## 1. Architecture de départ
- **Interface** : React 19, Vite 6, TanStack Router et Query, Tailwind, application installable (PWA).
- **Serveur** : Supabase (Postgres, Auth, Storage, Realtime, fonction `send-push`).
- **Hébergement** : Cloudflare Worker (`worker/index.js`) pour les aperçus de liens, déployé depuis GitHub.
- **Sécurité** : aucune table n'est accessible directement. Tout passe par des fonctions `public.bois_*` ; le lien compte ↔ contenu vit dans le schéma privé `coffre`.
- **Identités** : le mode Chill/Mesquin est stocké côté serveur (`profiles.identity_mode`) ; le pseudo Mesquin dépend de la session.

## 2. Ce qui est réutilisé
Comptes et MFA, bascule Chill/Mesquin, profils, notifications et push, signalements et page Modération, fil et cartes de publication, stockage d'images public, export et suppression de compte, limites de débit, Worker d'aperçu de liens, composants d'interface.

## 3. Limites et problèmes trouvés dans l'existant
| Constat | Conséquence | Traitement |
|---|---|---|
| La migration 0012 exige `pg_net` et contient des valeurs à remplacer | `npm run test:db` échouait avant toute modification | 0012 exclue des tests |
| Les deux scripts `verify_and_repair.sql` attendaient 55 et 53 fonctions (63 en réalité) | Fausses alertes ; l'un d'eux coupait l'aperçu public des liens | Mis à jour (82 fonctions, 11 publiques) |
| Aucun blocage d'utilisateur général | Exigé par la mission | Blocage anonyme propre aux boîtes |
| Aucune préférence de notification par type | Exigée | Deux réglages par boîte |
| En-tête de l'application rogné à 320 px de large | Pastille d'identité partiellement coupée | Non modifié (hors périmètre) |

## 4. Choix d'architecture
- **Boîtes dans `coffre`**, accessibles seulement par les fonctions `bois_box_*`. Chaque fonction vérifie le droit côté serveur.
- **Gestion réservée au Chill** : vérifiée par le serveur, pas seulement par l'écran.
- **Participation sous masque** sans changer le réglage du profil. Chaque discussion donne un masque propre, différent du pseudo du fil, pour empêcher les recoupements.
- **Invités** : pas de connexion anonyme Supabase (elle ouvrirait toutes les fonctions). Une liste blanche de 10 fonctions de boîte, un jeton aléatoire, une preuve de travail contre les robots et des limites de débit.
- **« LE CONCERNÉ »** : attribué par le serveur quand le compte connecté est le propriétaire.
- **Fil** : publication facultative, seulement pour une boîte publique lisible par tous. La carte renvoie vers la discussion, sans second fil de commentaires.
- **Cartes de partage** : dessinées dans le navigateur, avec une seule petite dépendance ajoutée (`qrcode-generator`).
- **Mise à jour** des écrans de gestion par rafraîchissement périodique, sans signal temps réel dédié.

## 5. Risques techniques sur l'anonymat et la sécurité
- L'anonymat n'est pas absolu : l'administrateur peut tracer un compte, et le style d'écriture, l'heure d'envoi ou un petit cercle d'amis peuvent trahir.
- Une personne bloquée peut revenir en invité avec un autre appareil et un autre réseau. Remède : désactiver les invités sur la boîte.
- Le filtre automatique repose sur des motifs et une liste de mots. Il ne comprend pas le contexte.
- Pas de CAPTCHA externe. En cas d'attaque soutenue, ajouter Cloudflare Turnstile.
- L'image de couverture est publique pour qui possède son adresse, même pour une boîte privée.
- La carte ou le QR code d'une boîte privée, produits par le propriétaire, contiennent le code secret. Ne pas les diffuser publiquement.
- Des messages de détresse peuvent arriver dans les boîtes. Recommandation : prévoir un affichage d'aide et une procédure de modération dédiée (non implémentés).

## 6. Migrations
Une seule, `0013_boites_a_bois.sql`, rejouable, avec retour arrière `rollback/0013_rollback.sql`. Elle ajoute des tables et élargit trois contraintes ; elle redéfinit `bois_admin_resolve` pour traiter les signalements de boîtes.
