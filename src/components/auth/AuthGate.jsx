import { Link, redirect, useRouter } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { authQuery } from "@/lib/auth";

/** beforeLoad des routes protégées : renvoie vers /login (ou /mfa) si besoin. */
export async function requireSignedIn({ context, location }) {
  const me = await context.queryClient.ensureQueryData(authQuery);
  if (!me?.user) {
    throw redirect({ to: "/login", search: { returnTo: location.href } });
  }
  if (me.needsMfa) throw redirect({ to: "/mfa" });
}

export function AuthGateError({ error }) {
  const router = useRouter();
  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="font-heading text-xl font-bold">Impossible de te connecter au bois</h1>
      <p className="text-sm text-muted-foreground">{error?.message || "Vérifie ta connexion puis réessaie."}</p>
      <div className="flex gap-2">
        <Button variant="outline" onClick={() => router.invalidate()}>Réessayer</Button>
        <Button asChild><Link to="/login">Se connecter</Link></Button>
      </div>
    </div>
  );
}
