import { supabase } from "@/lib/supabase";

/** Erreur applicative : `message` lisible, `code` machine (hint Postgres). */
export class ApiError extends Error {
  constructor(message, code = "ERROR") {
    super(message);
    this.code = code;
  }
}

function friendly(error) {
  if (!error) return new ApiError("Erreur inconnue.");
  const msg = error.message || "";
  if (error.hint && error.code === "P0001") return new ApiError(msg, error.hint);
  if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) {
    return new ApiError("Connexion impossible. Vérifie ton réseau et réessaie.", "NETWORK");
  }
  if (/JWT|expired/i.test(msg)) return new ApiError("Ta session a expiré. Reconnecte-toi.", "UNAUTHORIZED");
  return new ApiError("Une erreur est survenue. Réessaie dans un instant.", error.code || "ERROR");
}

/** Appelle une fonction serveur `public.<name>` (jsonb → jsonb). */
export async function rpc(name, args) {
  const { data, error } = args === undefined ? await supabase.rpc(name) : await supabase.rpc(name, { p: args });
  if (error) throw friendly(error);
  return data;
}

// Les anciens appels Base44 s'écrivaient fn({ data }) : on garde cette forme pour les composants.
export const call = (name) => (input) => rpc(name, input?.data ?? {});
export const callNoArgs = (name) => () => rpc(name);
