# Mise à jour de l'inscription « Identité Bois »

## Fichiers à remplacer (2)
- `supabase/functions/bois-auth/handler.js` : journaux détaillés, nettoyage des comptes incomplets.
- `src/lib/boisAuth.js` : affiche une référence en cas d'erreur serveur.

Aucun fichier SQL à ajouter. Aucun secret à changer.

## 1. Vérifier Supabase avant la mise à jour
a) SQL Editor, coller ceci (lecture seule) :

    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname like 'authsvc%' order by 1;

Tu dois voir 13 fonctions. S'il en manque, exécuter en entier `supabase/migrations/0016_identite_bois.sql`
(déjà dans ton dépôt), puis `notify pgrst, 'reload schema';`.

b) Authentication → Providers (ou Sign In / Providers) → **Email** : activé.

## 2. Mettre à jour GitHub
Remplacer les 2 fichiers aux mêmes emplacements, de préférence sur une branche de test, puis « Commit ».
Attention : si ton site se publie automatiquement depuis la branche principale, un commit dessus le met en ligne.

## 3. Déployer la fonction (GitHub ne le fait pas forcément)
- Tableau de bord : Edge Functions → bois-auth → Code → remplacer le contenu de `handler.js` → Deploy.
- Ou en ligne de commande : `supabase functions deploy bois-auth --no-verify-jwt --project-ref pkhuvjsncglmdzeirzdm`

« Verify JWT » doit rester **désactivé** pour bois-auth.
Si tu as un projet Supabase de test, commence par lui (avec sa propre référence).
Garde une copie de l'ancien `handler.js` pour pouvoir revenir en arrière.

## 4. Publier le site
Reconstruire et publier le frontend comme d'habitude, pour prendre en compte `boisAuth.js`.

## 5. Tester
1. Créer un compte avec un nouveau pseudo.
2. Vérifier le profil Chill et le masque Mesquin, puis se déconnecter et se reconnecter.
3. En cas d'échec : Edge Functions → bois-auth → Logs, chercher la ligne `"level"` en erreur contenant `"operation"`
   et le `requestId`. Envoie-moi cette ligne.
