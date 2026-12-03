import { useEffect } from "react";
import { ErrorComponent, Link, rootRouteId, useMatch, useRouter } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { isChunkError, recoverFromStaleBuild } from "@/lib/chunkRecovery";

export function DefaultCatchBoundary({ error }) {
  const router = useRouter();
  const isRoot = useMatch({ strict: false, select: (state) => state.id === rootRouteId });
  const stale = isChunkError(error);

  useEffect(() => {
    if (stale) recoverFromStaleBuild();
  }, [stale]);

  if (stale) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 px-6 py-24 text-center">
        <h1 className="font-heading text-xl font-bold">Mise à jour de LE BOIS</h1>
        <p className="text-sm text-muted-foreground">
          Une nouvelle version vient d’être publiée. L’application se recharge ; si rien ne se passe, touche le bouton.
        </p>
        <Button onClick={() => recoverFromStaleBuild({ force: true })}>Recharger</Button>
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col items-center gap-4 py-24">
      <ErrorComponent error={error} />
      <div className="flex gap-2">
        <Button variant="outline" onClick={() => router.invalidate()}>
          Réessayer
        </Button>
        <Button asChild>
          {isRoot ? (
            <Link to="/">Accueil</Link>
          ) : (
            <Link to="/" onClick={(e) => { e.preventDefault(); window.history.back(); }}>Retour</Link>
          )}
        </Button>
      </div>
    </div>
  );
}
