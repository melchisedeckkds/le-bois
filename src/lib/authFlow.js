import { supabase } from "@/lib/supabase";

const KEY = "le-bois-return";

export function rememberReturnTo(path) {
  try { window.sessionStorage.setItem(KEY, path || "/bois"); } catch { /* ignoré */ }
}
export function takeReturnTo() {
  try {
    const v = window.sessionStorage.getItem(KEY);
    window.sessionStorage.removeItem(KEY);
    return v || "/bois";
  } catch { return "/bois"; }
}

/** Connexion via un fournisseur OAuth (Google). Nécessite sa configuration dans Supabase. */
export async function signInWithProvider(provider, returnTo) {
  rememberReturnTo(returnTo);
  const { error } = await supabase.auth.signInWithOAuth({
    provider,
    options: { redirectTo: `${window.location.origin}/auth/callback` },
  });
  if (error) throw error;
}

export function authMessage(error, fallback) {
  const m = error?.message || "";
  const code = error?.code || "";
  if (typeof console !== "undefined" && error) console.warn("[auth]", error.status, code, m);
  if (/signup_disabled|Signups not allowed/i.test(code + m)) return "Les inscriptions sont fermées sur ce déploiement (réglage Supabase).";
  if (/email_address_not_authorized|not authorized/i.test(code + m)) return "L’envoi d’e-mails n’est pas encore configuré : seuls les e-mails de l’équipe peuvent recevoir un code. Configure un SMTP (voir le guide).";
  if (/sending.*email|unexpected_failure|smtp/i.test(code + m) || error?.status >= 500) return "Le code de confirmation n’a pas pu être envoyé par e-mail (SMTP à configurer côté Supabase).";
  if (/over_email_send_rate_limit|over_request_rate_limit/i.test(code)) return "Trop d’e-mails envoyés pour le moment. Réessaie dans une heure ou configure un SMTP.";
  if (/weak_password|pwned/i.test(code + m)) return "Mot de passe trop faible ou trop courant : choisis-en un autre (8 caractères minimum).";
  if (/email_address_invalid|invalid.*email/i.test(code + m)) return "Adresse e-mail invalide.";
  if (/Invalid login credentials/i.test(m)) return "Adresse e-mail ou mot de passe incorrect.";
  if (/Email not confirmed/i.test(m)) return "Confirme d’abord ton adresse e-mail avec le code reçu.";
  if (/already registered|already been registered/i.test(m)) return "Cette adresse a déjà un compte. Connecte-toi.";
  if (/rate limit|too many/i.test(m)) return "Trop de tentatives. Patiente quelques minutes.";
  if (/Token has expired|invalid/i.test(m)) return "Code invalide ou expiré.";
  if (/at least|weak|Password should/i.test(m)) return "Mot de passe trop faible : 8 caractères minimum.";
  if (/provider is not enabled|Unsupported provider/i.test(m)) return "La connexion Google n’est pas activée sur ce déploiement.";
  return fallback;
}
