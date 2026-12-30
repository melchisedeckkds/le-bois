# Écarts assumés et limites

- **Pas de vérification par SMS** : un OTP téléphonique n'est pas gratuit. Inscription par pseudo et mot de passe (avec `VITE_BOIS_IDENTITY=on`, voir `docs/identite-bois/`) ou par e-mail, Google, et TOTP facultatif.
- **Pas de chiffrement de bout en bout** : transport (TLS) et repos uniquement. Les messages sont lisibles par l'hébergeur de la base.
- **Messages directs : Chill ↔ Chill uniquement.** Un Mesquin ne peut pas être suivi ni contacté en privé (son pseudo disparaît avec la session).
- **Quotas gratuits** (voir le guide) : e-mails (SMTP), 500 Mo de base, 1 Go d'images, pause après 7 jours d'inactivité.
- **Mise à jour du fil** par rafraîchissement périodique (pas de temps réel) pour rester dans le plan gratuit.
- Les composants d'interface absents du dump Base44 ont été reconstruits : le rendu est fidèle mais pas garanti au pixel près.
- Les captures d'écran de la version Base44 en production n'étaient pas disponibles : l'identité visuelle vient du code (couleurs, polices, composants).
- Hébergement des données : région choisie à la création du projet Supabase ; à valider au regard des obligations légales locales.
- **Tags @** : on ne peut pas empêcher quelqu'un d'écrire un nom dans un texte sans le taguer (c'était voulu dans le cahier des charges) ; le réglage « personne ne peut me taguer » ne bloque que le tag, la notification et le droit de réponse associés. Pour un contenu qui vise une personne, le signalement reste le recours. Les tags ne sont pas disponibles dans les commentaires ni les messages (limite volontaire contre le harcèlement).

## Partage et direct

- Les cartes d'aperçu sont des images fixes par format (le stockage des photos est privé : la photo elle-même n'apparaît jamais dans l'aperçu). Le texte de l'aperçu, lui, est propre à chaque lien.
- WhatsApp/Facebook mettent l'aperçu en cache : un lien déjà partagé ne se met pas à jour.
- Sur le fil, si tu es descendu, les nouveautés arrivent via la pastille « Nouveau bois » (la page ne saute pas).
- Bloquer le zoom est fiable sur Android et dans l'application installée ; Safari iOS en navigateur peut garder des comportements résiduels.
