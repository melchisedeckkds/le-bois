# Correctif : inscription + photo de profil

1. **Supabase → SQL Editor** : exécute `supabase/migrations/0010_avatars.sql` (crée le bucket public « avatars »).
2. **Inscription** : le problème vient des e-mails, pas du code. Suis la section « Inscription impossible » de `docs/GUIDE_DEPLOIEMENT.md` (SMTP personnalisé, ou « Confirm email » désactivé en dépannage).
3. **GitHub → Upload files** : glisse le contenu de ce dossier (arborescence conservée), Commit. Cloudflare redéploie.
4. Test : Moi → Paramètres → « Choisir une photo » ; puis une nouvelle inscription (le message d'erreur indique maintenant la vraie cause).
