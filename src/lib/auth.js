import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { whoami } from "@/lib/fn/identity";

/** Utilisateur courant : { user, needsMfa }. `user` vaut null quand personne n'est connecté. */
export const authQuery = queryOptions({
  queryKey: ["auth", "me"],
  staleTime: Infinity,
  retry: false,
  queryFn: async () => {
    const { data } = await supabase.auth.getSession();
    const session = data?.session;
    if (!session) return { user: null, needsMfa: false };
    const base = { id: session.user.id, email: session.user.email, role: "user" };
    try {
      const me = await whoami();
      return { user: { ...base, role: me?.role || "user" }, needsMfa: false };
    } catch (error) {
      if (error?.code === "MFA_REQUIRED") return { user: base, needsMfa: true };
      if (error?.code === "UNAUTHORIZED") {
        await supabase.auth.signOut({ scope: "local" }).catch(() => {}); // session révoquée : on nettoie l'appareil
        return { user: null, needsMfa: false };
      }
      throw error;
    }
  },
});
