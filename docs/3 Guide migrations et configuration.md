# Guide des migrations et de la configuration

**À faire AVANT de publier le nouveau code.** La migration seule ne change rien pour les utilisateurs actuels.

## 1. Prérequis
Les migrations 0001 à 0011 sont déjà appliquées (et 0012 si les notifications téléphone sont actives). Il te faut l'accès propriétaire au projet Supabase.

## 2. Sauvegarde
La formule gratuite de Supabase ne fournit pas de sauvegarde téléchargeable automatique : vérifie **Database → Backups**. La migration ne supprime aucune donnée existante.

## 3. Appliquer
1. Si tu veux la purge automatique à 30 jours : **Database → Extensions**, active `pg_cron` (avant la migration).
2. Ouvre **SQL Editor → New query**.
3. Copie **tout** le fichier `supabase/migrations/0013_boites_a_bois.sql`, colle-le, clique **Run**.
4. Résultat attendu : « Success ». En cas d'erreur, ne publie pas le code et copie le message exact.

Le fichier peut être relancé sans risque. Si tu actives `pg_cron` plus tard, relance-le.

## 4. Vérifier
Colle le contenu de `supabase/verify_and_repair.sql` et exécute-le. Il répare aussi les droits. Attendu :
- fonctions `public.bois_*` : **82** ;
- exécutables sans connexion : **11** ;
- tables lisibles directement : **0** ;
- chaque ligne « OK ».

Contrôle complémentaire :
```sql
select to_regclass('coffre.boxes') as table_boites,
       (select count(*) from pg_proc where proname like 'bois\_box\_%') as fonctions_boites;
```

**Attention :** ne relance pas une ancienne migration (0001 à 0011) ensuite sans relancer 0013 : certaines retirent les droits des invités.

## 5. Variables et services
- **Aucune nouvelle variable, aucun nouveau secret.** `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` restent inchangées.
- Ne place jamais la clé `service_role` dans le code ni dans les variables `VITE_`.
- Images de couverture : bucket public `avatars` (migration 0010). Vérifie qu'il existe dans **Storage**.

## 6. Opérations d'administration (SQL Editor)
| Besoin | Commande |
|---|---|
| Ajouter un mot à vérifier | `insert into coffre.box_words(word) values ('mot') on conflict do nothing;` |
| Durcir l'anti-robot (téléphones plus lents) | `update coffre.box_config set value='5' where key='pow_hex_zeros';` (avec 5, environ 16 fois plus de calcul ; à tester) |
| Purger manuellement | `select coffre.box_purge();` |
| Modérer | page `/moderation` de l'application (compte administrateur existant) |

## 7. Retour arrière
**Détruit toutes les boîtes, messages et signalements liés.** Publie d'abord l'ancien code, puis exécute `supabase/rollback/0013_rollback.sql`. En cas de simple bug d'affichage, ne lance pas ce script : revenir à l'ancien code suffit.
