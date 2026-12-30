# Identité Bois — Plan de migration des utilisateurs

**Principe** : `auth.users` n'est pas modifié. Même UUID, mêmes données. On ajoute seulement un identifiant et une clé, au moment choisi par la personne.

## Avant
1. Sauvegarde de la base (Supabase → Database → Backups, ou export).
2. Note ces chiffres (SQL Editor) et garde le résultat :
```sql
select (select count(*) from auth.users) as comptes, (select count(*) from public.profiles) as profils,
       (select md5(string_agg(id::text || coalesce(email,''), ',' order by id)) from auth.users) as empreinte;
```
3. Applique d'abord le tout sur un projet de **préproduction** (second projet gratuit) et déroule la section 6 du rapport.

## Pendant
1. Exécuter `0016` → déployer `bois-auth` → publier le code (interrupteur `off`).
2. Relancer la requête ci-dessus : mêmes `comptes` et `profils` (hors nouvelles inscriptions) ; même empreinte si personne ne s'est inscrit entre-temps.
3. Mettre `VITE_BOIS_IDENTITY=on` et redéployer.

## Après, selon le compte
| Compte | Ce que la personne voit | Si elle ne fait rien |
|---|---|---|
| E-mail | Bannière → *Configurer* → identifiant + mot de passe actuel → clé à sauvegarder | E-mail + mot de passe continuent |
| Google | Crée d'abord un mot de passe, puis active le pseudo | « Continuer avec Google » continue |
| Avec TOTP | Doit d'abord passer le TOTP ; il reste actif | Rien ne change |
| Banni / suspendu | Mêmes règles qu'avant | — |

- Aucune échéance n'est imposée.
- Les mots de passe actuels de 8 ou 9 caractères restent valables ; la règle des 10 ne s'applique qu'aux **nouveaux**.

## En cas d'échec
- L'activation est **atomique** : soit identifiant et clé sont enregistrés, soit rien.
- Si la fonction `bois-auth` tombe, la connexion par **e-mail** et Google ne dépendent pas d'elle.
- Clé non sauvegardée (page fermée) : bannière « non confirmée » → *Renouveler ma clé*.

## Retour arrière — attention
- **Avant** toute inscription par pseudo : remettre `VITE_BOIS_IDENTITY=off` et redéployer suffit.
- **Après** : ne remets plus `off`. Les comptes sans e-mail ne pourraient plus se connecter (l'ancien écran exige une adresse). En cas d'abus à l'inscription, mets le secret `CAPTCHA_MODE` à `degraded` (limites très strictes) le temps de corriger.
- La migration `0016` peut rester en place : elle n'ajoute que des objets et un contrôle de session.

## Suivi
Dans l'application, un administrateur peut appeler `bois_identity_stats` ; dans le SQL Editor :
```sql
select origin, count(*) from coffre.login_ids group by 1;
select count(*) filter (where confirmed_at is not null) as cles_confirmees, count(*) as cles from coffre.recovery_keys;
```
