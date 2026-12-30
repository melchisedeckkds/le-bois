# Identité Bois — Cloudflare Turnstile et mise en service

## 1. Créer le site Turnstile
1. [dash.cloudflare.com](https://dash.cloudflare.com) → **Turnstile** → **Add widget**.
2. Nom : `LE BOIS`. **Domaines** : ton adresse publique (ex. `le-bois.moncompte.workers.dev`) et ton domaine personnel s'il existe, sans `https://`.
3. Mode : **Managed**.
4. Note la **Site Key** (publique) et la **Secret Key** (privée).

## 2. Où mettre chaque clé
| Clé | Emplacement |
|---|---|
| Site Key | Cloudflare → Workers → `le-bois` → Settings → **Build → Variables** : `VITE_TURNSTILE_SITE_KEY` |
| Secret Key | **Supabase** → Edge Functions → Secrets : `TURNSTILE_SECRET_KEY`. Jamais dans GitHub, jamais avec `VITE_` |

## 3. Activer (en dernier)
Dans les mêmes variables de **build** : `VITE_BOIS_IDENTITY` = `on`, puis relance un déploiement (les variables `VITE_*` sont figées au moment du build). Le Worker (`worker/`, `wrangler.jsonc`) ne change pas.

## 4. Tests
**En préproduction**, clés de test officielles ([documentation](https://developers.cloudflare.com/turnstile/troubleshooting/testing/)) ; laisse alors `TURNSTILE_HOSTNAMES` vide :
| Résultat | Site Key | Secret Key |
|---|---|---|
| toujours réussi | `1x00000000000000000000AA` | `1x0000000000000000000000000000000AA` |
| toujours refusé | `2x00000000000000000000AB` | `2x0000000000000000000000000000000AA` |

Les jetons de test peuvent ne pas porter les mêmes champs que les vrais : valide ensuite avec tes clés réelles.

Avec les vraies clés :
1. Inscription normale → réussit.
2. Bloqueur de publicité actif → message « ne se charge pas » + **Réessayer**.
3. Plus de 3 mauvais mots de passe → la connexion demande la vérification.

## 5. Si Cloudflare tombe
Quand la vérification côté serveur ne répond pas, la fonction passe seule en mode limité (3 inscriptions/heure par adresse). Si c'est le **script** qui ne s'affiche plus chez les visiteurs, mets temporairement `CAPTCHA_MODE=degraded` dans les secrets Supabase, puis retire-le.

Ne laisse jamais les clés de test en production : elles acceptent n'importe qui.
