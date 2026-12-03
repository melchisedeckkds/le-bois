# Correctif : « Failed to fetch dynamically imported module »

## Ce qui se passe
À chaque nouvelle publication du site, les fichiers JavaScript changent de nom (`routes-DYPhCsqI.js`, etc.). Un navigateur — ou l'application installée — qui garde l'ancienne page en mémoire (cache + « service worker ») demande alors d'anciens fichiers qui n'existent plus : d'où l'erreur « Something went wrong ». **Ce n'est pas un bug de tes données ni de Supabase** ; c'est un problème de cache après mise à jour.

## 1. Débloquer tout de suite (côté utilisateur, sans rien modifier)
- **Chrome Android / ordinateur** : ouvre le site → icône cadenas (ou ⓘ) → *Paramètres du site* → **Effacer les données** → recharge.
  Ou : F12 → *Application* → *Service Workers* → **Unregister**, puis *Storage* → **Clear site data**.
- **Application installée** : ferme-la complètement, rouvre-la deux fois ; sinon désinstalle-la et réinstalle-la depuis le site.
- **Test rapide** : navigation privée → le site doit s'ouvrir normalement.

## 2. Corriger pour de bon (5 fichiers)
| Fichier | Action |
|---|---|
| `src/lib/chunkRecovery.js` | **nouveau** : détecte le problème, vide l'ancien cache et recharge |
| `src/components/DefaultCatchBoundary.jsx` | remplacé : écran « Mise à jour de LE BOIS » avec rechargement automatique |
| `src/main.jsx` | remplacé : branche la récupération automatique |
| `vite.config.js` | remplacé : le nouveau service worker prend le contrôle tout de suite et nettoie l'ancien cache |
| `public/_headers` | remplacé : la page d'accueil n'est jamais mise en cache, les fichiers `/assets` le sont durablement |

### Méthode A — depuis github.com (sans rien installer)
Pour chaque fichier du dossier `correctif` : ouvre le dossier correspondant dans ton dépôt → **Add file → Upload files** → dépose le fichier (même nom = il remplace l'ancien) → **Commit changes**. Fais les 5, puis attends la republication automatique (1 à 2 minutes).
Conseil : dépose-les tous dans **un seul commit** quand c'est possible, pour un seul redéploiement.

### Méthode B — en ligne de commande
```bash
git pull
# copie les 5 fichiers du dossier « correctif » en gardant les mêmes chemins, puis :
git add src/lib/chunkRecovery.js src/components/DefaultCatchBoundary.jsx src/main.jsx vite.config.js public/_headers
git status          # doit lister uniquement ces 5 fichiers
git commit -m "Récupération automatique après mise à jour (cache obsolète)"
git push
```

## 3. Résultat attendu
- Les visiteurs déjà connectés voient une fois « Mise à jour de LE BOIS » puis le site se recharge tout seul (le bouton **Recharger** sert de secours).
- Aux mises à jour suivantes, plus d'écran d'erreur : le nouveau service worker remplace l'ancien immédiatement.
- La première fois, il peut falloir **un rechargement manuel** sur les appareils bloqués avec l'ancienne version (voir l'étape 1) : le correctif n'est actif qu'une fois chargé.

## 4. Hébergement Cloudflare (Workers / Pages)
Si tu déploies avec Workers (adresse en `.workers.dev`), vérifie que le fichier de configuration (`wrangler.jsonc` ou les réglages du projet) contient bien la gestion des pages d'une application monopage :
```jsonc
{ "assets": { "directory": "./dist", "not_found_handling": "single-page-application" } }
```
Sans cela, rafraîchir une page autre que l'accueil (par ex. `/bois`) peut renvoyer une erreur 404.
