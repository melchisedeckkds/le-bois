import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isConfigured = Boolean(url && key && !url.includes("xxxxxxxx"));

// Sans configuration, on crée quand même un client factice pour ne pas casser l'import :
// l'écran de configuration (voir main.jsx) explique quoi faire.
export const supabase = createClient(isConfigured ? url : "https://placeholder.supabase.co", isConfigured ? key : "placeholder", {
  auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});
