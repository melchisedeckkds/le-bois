# Fichiers du dossier la racine de ce dossier (à copier dans ton dépôt, mêmes chemins)

## Nouveaux
- `public/push-sw.js` — réception et clic des notifications
- `src/lib/push.js`, `src/lib/fn/push.js` — abonnement de l'appareil
- `src/components/PushCard.jsx` — carte « Notifications sur ce téléphone »
- `src/components/coins/useChat.js`, `MessageRow.jsx`, `MessageActions.jsx` — messagerie
- `src/components/ui/responsive-sheet.jsx`, `src/hooks/use-scroll-lock.js` — fenêtres stables
- `supabase/migrations/0011_messagerie_push.sql` — base de données
- `supabase/functions/send-push/index.ts` — envoi des notifications

## Modifiés
`vite.config.js`, `public/_headers`, `src/index.css`, `src/lib/appFeel.js`, `src/lib/live.js`, `src/lib/fn/messages.js`,
`src/components/`: `AppShell`, `Composer`, `CreateGroupDialog`, `IdentitySheet`, `PostCard`, `ReportDialog`, `ShareDialog`,
`coins/ChatBox`, `coins/GroupCard`, `coins/GroupChat`, `tribunaux/CreateTribunalDialog`, `ui/alert-dialog`, `ui/bottom-sheet`, `ui/dialog`,
`src/routes/_authed/`: `coins.$groupId`, `coins.index`, `coins.messages.$conversationId`, `moi.parametres`, `notifications`,
`supabase/tests/run.mjs`.

## À faire à la main (pas de fichier)
Ajouter la ligne `VITE_VAPID_PUBLIC_KEY=` dans `.env.example` (documentation) et la variable chez l'hébergeur (étape 5 du guide). Ton `.env.example` n'est volontairement pas écrasé.
