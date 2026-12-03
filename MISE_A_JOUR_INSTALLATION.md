# Mettre à jour le dépôt GitHub existant : boîte de dialogue d'installation

Objectif : ajouter la boîte « Installe LE BOIS » **sans remplacer le dépôt**. Seuls 3 fichiers sont concernés ; tout le reste (SQL, secrets, réglages, historique) reste intact.

| Fichier | Action |
|---|---|
| `src/components/InstallDialog.jsx` | **nouveau** |
| `src/lib/usePwaInstall.js` | **nouveau** (ou remplacé s'il existe déjà : même contenu) |
| `src/routes/__root.jsx` | **modifié** : 2 lignes à ajouter |

## 0. Vérification préalable (30 secondes)
Ouvre `https://TON-SITE/manifest.webmanifest` dans le navigateur.
- Un texte JSON s'affiche → ton dépôt contient déjà la base de l'installation : continue.
- Page vide / 404 → ton dépôt est antérieur à la version installable ; dis-le-moi, il faudra une mise à jour plus large (manifeste + icônes).

## Méthode A — depuis le site GitHub (sans rien installer)
1. Ouvre ton dépôt sur github.com, branche `main`.
2. **Ajouter les 2 nouveaux fichiers**
   - Va dans le dossier `src/components` → **Add file → Upload files** → glisse `InstallDialog.jsx` → écris le message de commit « Boîte d'installation » → **Commit changes**.
   - Va dans `src/lib` → même chose avec `usePwaInstall.js`. (Si GitHub dit que le fichier existe déjà, c'est normal : il sera remplacé.)
3. **Modifier `src/routes/__root.jsx`**
   - Ouvre le fichier → icône crayon (**Edit this file**).
   - Ajoute, avec les autres `import` en haut :
     ```jsx
     import InstallDialog from "@/components/InstallDialog";
     ```
   - Dans le bloc `component`, ajoute `<InstallDialog />` juste avant `<Toaster />` :
     ```jsx
     <Outlet />
     <InstallDialog />
     <Toaster />
     ```
   - **Commit changes**.
4. Attends 1 à 2 minutes : Cloudflare Pages / Vercel / Netlify reconstruit et republie automatiquement le site.

## Méthode B — en ligne de commande (si tu as le dépôt en local)
```bash
cd le-bois
git pull                                   # récupère l'état actuel
# copie les 3 fichiers du dossier « mise-a-jour » en gardant les mêmes chemins, puis :
git add src/components/InstallDialog.jsx src/lib/usePwaInstall.js src/routes/__root.jsx
git status                                 # doit lister uniquement ces 3 fichiers
git commit -m "Boîte de dialogue d'installation de l'application"
git push
```
`git add` avec des chemins précis garantit que rien d'autre n'est touché.

## Vérifier que ça marche
1. Ouvre le site **dans Chrome** (Android ou ordinateur), en **navigation privée** pour partir d'un état neuf.
2. Après environ 4 secondes, la boîte « Installe LE BOIS » apparaît avec le bouton **Télécharger l'application**.
3. Elle ne revient pas après « Plus tard » (3 jours) ; pour retester : Chrome → F12 → Application → Storage → **Clear site data**.
4. Sur iPhone (Safari) : la boîte montre les étapes « Partager → Sur l'écran d'accueil ».

## Si la boîte n'apparaît pas
- Le site doit être en **HTTPS** et pas déjà installé (une application installée n'affiche plus la boîte).
- Navigateurs sans installation possible (Firefox ordinateur, navigateurs intégrés à Facebook/TikTok) : rien ne s'affiche, c'est normal. Ouvre le lien dans Chrome ou Safari.
- Vérifie l'onglet **Actions** de GitHub / les déploiements de ton hébergeur : une erreur de build vient presque toujours d'un `import` mal copié dans `__root.jsx`.
- Vide le cache : Chrome → F12 → Application → Service Workers → **Unregister**, puis recharge.
