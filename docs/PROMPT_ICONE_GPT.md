# Prompt GPT — icône de LE BOIS

> L'application contient déjà une icône (dossier `branding/`, bûche coupée en deux : Chill / Mesquin).
> Si tu préfères une version générée par GPT (ChatGPT Images / DALL·E), utilise le prompt ci-dessous,
> puis lance `npm run icons -- mon-icone.png` : toutes les tailles sont régénérées automatiquement.

## Prompt principal (à copier tel quel)

```
Crée l'icône d'application mobile (PWA) d'un réseau social camerounais nommé « LE BOIS ».

CONTEXTE
LE BOIS est le réseau social des étudiants camerounais (Yaoundé, campus, quartiers). Son slogan : « Viens, on fend le bois. » Dans l'argot camerounais, « fendre le bois » veut dire papoter, se raconter des choses librement. Le cœur du produit est la DOUBLE IDENTITÉ : un seul compte, deux visages.
- « Chill » : ton vrai nom, ton profil visible, chaleureux, social.
- « Mesquin » : un masque anonyme (pseudo éphémère de type Bois_X7K2P), pour dire ce qu'on n'ose pas dire sous son nom.
Les mots clés de la marque : bois, bûche, cercles de croissance du tronc, feu de camp, braise, conversation, masque, confidence, communauté étudiante, Afrique centrale. Public : 18-25 ans. Ton : chaleureux, malicieux, un peu mystérieux, jamais agressif ni infantile.

SUJET DU VISUEL
Une section de bûche vue de face (cercles concentriques de croissance) COUPÉE VERTICALEMENT EN DEUX par une fine fente :
- moitié gauche = Chill : pleine, orange braise lumineux, cercles de croissance visibles en ton plus foncé ;
- moitié droite = Mesquin : sombre, contour orange braise, avec la silhouette stylisée d'un masque (deux yeux en amande découpés) qui apparaît dans les cercles.
Le symbole doit se lire en une seconde, même minuscule.

STYLE
Icône plate vectorielle, géométrique, formes simples et épaisses, 2 à 3 couleurs maximum, aucun dégradé complexe, aucune ombre portée, aucun effet 3D, aucun texte, aucune lettre, aucun chiffre, aucun logo existant, aucune photo, aucun personnage réaliste.

COULEURS (exactes)
- Fond : brun-noir chaud #14110F
- Orange braise : #E8793A
- Brun sombre secondaire : #241D18
Contraste élevé, lisible en mode clair comme en mode sombre.

COMPOSITION & FORMAT
- Image carrée 1024 × 1024 px, PNG, bords PLEINS (carré plein, SANS coins arrondis, SANS marge blanche, SANS transparence) : le système arrondira lui-même les angles.
- Symbole centré, occupant environ 60 % de la largeur ; garder 20 % de fond uni de chaque côté (zone de sécurité pour les icônes adaptatives Android).
- Doit rester reconnaissable réduit à 48 × 48 px : pas de détails fins, traits d'au moins 14 px.
- Pas de bordure, pas de cadre, pas de reflet.

Donne-moi 3 variantes différentes de la même idée (A : bûche fendue + masque ; B : bûche fendue + flamme dans la moitié gauche ; C : bûche fendue + deux bulles de conversation dans les moitiés), puis attends mon choix.
```

## Prompts de retouche (à envoyer ensuite, selon le résultat)

- **Trop chargé** : « Simplifie : garde uniquement la bûche fendue en deux moitiés, supprime tout détail secondaire, traits plus épais. »
- **Coins arrondis / marge** : « Refais exactement la même image en carré plein 1024 × 1024, fond #14110F jusqu'aux bords, sans coins arrondis. »
- **Texte parasite** : « Supprime tout texte et toute lettre de l'image, sans rien changer d'autre. »
- **Version monochrome** (facultatif, pour une icône de notification) : « Même symbole en une seule couleur blanche sur fond transparent, 512 × 512. »

## Intégration dans l'application

1. Enregistre l'image choisie (par ex. `icone-gpt.png`, carrée, 1024 px).
2. `npm run icons -- icone-gpt.png` → régénère `public/favicon.svg`, `icon-192.png`, `icon-512.png`, `apple-touch-icon.png`, `icon-maskable-512.png`.
3. `npm run build`, puis redéploie (un `git push` suffit avec Cloudflare Pages).
4. Les téléphones qui ont déjà installé l'application récupèrent la nouvelle icône à la mise à jour ; sur iOS, il faut parfois la réinstaller.
