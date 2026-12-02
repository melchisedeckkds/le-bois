import { createContext, useCallback, useContext, useEffect, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { authQuery } from "@/lib/auth";

const Ctx = createContext(null);

export function AuthProvider({ children }) {
  const queryClient = useQueryClient();
  const query = useQuery(authQuery);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") queryClient.clear();
      if (["SIGNED_IN", "SIGNED_OUT", "USER_UPDATED", "MFA_CHALLENGE_VERIFIED"].includes(event)) {
        queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
        queryClient.invalidateQueries({ queryKey: ["identity"] });
      }
    });
    return () => data.subscription.unsubscribe();
  }, [queryClient]);

  const logout = useCallback(async () => {
    await supabase.auth.signOut();
    queryClient.clear();
    try { window.sessionStorage.removeItem("le-bois-session"); } catch { /* ignoré */ }
    window.location.href = "/";
  }, [queryClient]);

  const value = useMemo(
    () => ({
      user: query.data?.user ?? null,
      isAuthenticated: Boolean(query.data?.user),
      isLoadingAuth: query.isPending,
      needsMfa: Boolean(query.data?.needsMfa),
      logout,
    }),
    [query.data, query.isPending, logout],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const value = useContext(Ctx);
  if (!value) throw new Error("useAuth doit être utilisé dans <AuthProvider>");
  return value;
}
