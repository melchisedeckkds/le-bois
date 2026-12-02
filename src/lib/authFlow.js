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
  if (/Invalid login credentials/i.test(m)) return "Adresse e-mail ou mot de passe incorrect.";
  if (/Email not confirmed/i.test(m)) return "Confirme d’abord ton adresse e-mail avec le code reçu.";
  if (/already registered|already been registered/i.test(m)) return "Cette adresse a déjà un compte. Connecte-toi.";
  if (/rate limit|too many/i.test(m)) return "Trop de tentatives. Patiente quelques minutes.";
  if (/Token has expired|invalid/i.test(m)) return "Code invalide ou expiré.";
  if (/at least|weak|Password should/i.test(m)) return "Mot de passe trop faible : 8 caractères minimum.";
  if (/provider is not enabled|Unsupported provider/i.test(m)) return "La connexion Google n’est pas activée sur ce déploiement.";
  return fallback;
}
