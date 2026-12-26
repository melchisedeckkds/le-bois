# Rapport de tests

## Environnement
- Base : vrai moteur Postgres embarqué (PGlite), migrations 0001–0011 et 0013, rôles `anon` et `authenticated`.
- Navigateur : Chrome automatisé, application construite, **serveur local imitant Supabase** (sessions injectées). Largeurs 320, 390, 768, 1366 px.
- **Aucun test sur ton Supabase ni sur ton Cloudflare réels.**

## Résultats automatiques
| Suite | Résultat |
|---|---|
| Tests historiques de la base | 90/90 |
| Tests des boîtes (base) | 39/39 |
| Worker d'aperçu | 9/9 |
| Parcours navigateur | 13/13 (aucune erreur JavaScript relevée) |
| Construction, y compris sur une copie propre du dépôt d'origine + fichiers livrés | Réussie |

## Les 10 scénarios demandés (en local)
| # | Scénario | Statut | Détail |
|---|---|---|---|
| 1 | Création, seconde boîte | PASS | |
| 2 | Restriction Mesquin | PASS | Écran et serveur |
| 3 | Envoi anonyme | PASS | Mode du profil inchangé |
| 4 | Invité | PASS | Preuve de travail réelle |
| 5 | Publication | PASS | Privé par défaut |
| 6 | Interactions et badge | PASS | |
| 7 | Partage et cartes | PASS | 3 formats ; QR décodé. Partage natif du téléphone : NOT TESTED |
| 8 | Confidentialité | PASS | Au niveau des fonctions serveur |
| 9 | Suppression et modération | PASS | Blocage, signalement, retrait depuis `/moderation` |
| 10 | Régression | PASS partiel | Fil, publication, commentaire, Moi, export, Chill/Mesquin. Coins et Tribunaux : affichage seulement. Écrans de connexion et d'inscription : NOT TESTED |

## Non testé ou bloqué
| Élément | Statut |
|---|---|
| Migration sur ton projet Supabase, droits Supabase réels, API PostgREST | BLOCKED (pas d'accès) |
| Envoi d'une image de couverture vers Storage | NOT TESTED |
| Notifications push et temps réel | NOT TESTED |
| Purge planifiée `pg_cron` (la fonction de purge, elle, est testée) | NOT TESTED |
| Worker déployé, aperçu dans WhatsApp | NOT TESTED |
| iPhone / Safari, Android réel | NOT TESTED |
| Charge et attaque coordonnée | NOT TESTED |
| Polices Sora/Inter (bloquées ici : cartes testées avec une police de secours) | NOT TESTED |

## Bugs corrigés pendant les tests
Ambiguïté SQL à l'envoi ; l'export aurait permis de lire ses messages reçus en Mesquin ; les commentaires d'invités n'avaient pas de preuve de travail ; le propriétaire ne pouvait pas retirer un commentaire sans bloquer son auteur ; libellés bruts dans la modération.

## Limites connues
- Anonymat non absolu ; une personne bloquée peut revenir en invité autrement.
- La session invitée est liée à l'appareil : la vider fait perdre la liste de ses envois.
- Une notification destinée au pseudo Mesquin n'apparaît pas dans la liste tant que tu es en Chill.
- Les signalements d'invités ne masquent rien automatiquement.
- 10 boîtes par compte, 5 créations par jour.

## Recommandations
1. Faire la liste de vérification du guide 2 avec deux comptes et un téléphone avant d'annoncer la fonction.
2. Ouvrir d'abord à un petit groupe et surveiller `/moderation`.
3. Prévoir une réponse aux messages de détresse.
4. Ajouter Turnstile si des robots apparaissent.
