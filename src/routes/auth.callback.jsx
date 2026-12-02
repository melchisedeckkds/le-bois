import { useEffect } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { takeReturnTo } from "@/lib/authFlow";

export const Route = createFileRoute("/auth/callback")({ component: Callback });

// Retour d'OAuth (Google) : supabase-js échange le code PKCE, puis on rejoint la destination.
function Callback() {
  const navigate = useNavigate();
  useEffect(() => {
    let alive = true;
    (async () => {
      const { data } = await supabase.auth.getSession();
      if (!alive) return;
      if (!data?.session) return navigate({ to: "/login", replace: true });
      window.location.replace(takeReturnTo());
    })();
    return () => { alive = false; };
  }, [navigate]);
  return (
    <div className="grid min-h-screen place-items-center text-muted-foreground">
      <Loader2 className="h-6 w-6 animate-spin" aria-label="Connexion en cours" />
    </div>
  );
}
