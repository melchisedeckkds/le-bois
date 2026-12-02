import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowLeft, Flame, RefreshCw, VenetianMask } from "lucide-react";
import { toast } from "sonner";
import PersonaAvatar from "@/components/PersonaAvatar";
import { rotateAlias, switchIdentity } from "@/lib/fn/identity";
import { activeIdentity } from "@/lib/session";
import { useIdentity } from "@/lib/useIdentity";

export const Route = createFileRoute("/_authed/moi/mesquin")({
  component: MesquinPage,
  head: () => ({ meta: [{ title: "Identités — LE BOIS" }] }),
});

function MesquinPage() {
  const { profile, history, refresh } = useIdentity();
  const [busy, setBusy] = useState(false);
  const identity = activeIdentity(profile);

  const run = async (task, message) => {
    setBusy(true);
    try {
      await task();
      await refresh();
      toast.success(message);
    } catch (error) {
      toast.error(error?.message || "Action impossible pour le moment.");
    } finally {
      setBusy(false);
    }
  };

  if (!profile) {
    return <div className="mx-4 mt-6 h-48 animate-pulse rounded-2xl border border-border bg-card/40" />;
  }

  return (
    <div className="pb-6 sm:px-2">
      <div className="flex items-center gap-2 px-4 pb-3 pt-4 sm:px-0">
        <Link to="/moi" aria-label="Retour" className="grid h-9 w-9 place-items-center rounded-lg hover:bg-secondary">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <h1 className="font-heading text-lg font-semibold">Mes deux visages</h1>
      </div>

      <div className="mx-4 space-y-3 sm:mx-0">
        <div
          className={`rounded-2xl border p-4 ${
            identity.kind === "chill" ? "border-ember/60 bg-ember/10" : "border-border bg-card/40"
          }`}
        >
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-full bg-ember text-primary-foreground">
              <Flame className="h-5 w-5" strokeWidth={1.75} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-heading text-sm font-semibold">Chill</p>
              <p className="truncate text-xs text-muted-foreground">@{profile.chill_handle} · ton nom public</p>
            </div>
            {profile.identity_mode === "chill" ? (
              <span className="text-[10px] uppercase tracking-wider text-ember">actif</span>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => run(() => switchIdentity({ data: { mode: "chill" } }), "Tu parles en Chill.")}
                className="h-8 rounded-lg border border-border px-2.5 text-xs disabled:opacity-50"
              >
                Utiliser
              </button>
            )}
          </div>
        </div>

        <div
          className={`rounded-2xl border p-4 ${
            identity.kind === "mesquin" ? "border-mist/60 bg-mist/10" : "border-border bg-card/40"
          }`}
        >
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-full bg-mist text-background">
              <VenetianMask className="h-5 w-5" strokeWidth={1.75} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-heading text-sm font-semibold">Mesquin</p>
              <p className="truncate text-xs text-muted-foreground">
                {profile.mesquin_alias || "Bois_XXXXX"} · ton masque de la session
              </p>
            </div>
            {profile.identity_mode === "mesquin" ? (
              <span className="text-[10px] uppercase tracking-wider text-mist">actif</span>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => run(() => switchIdentity({ data: { mode: "mesquin" } }), "Tu parles en Mesquin.")}
                className="h-8 rounded-lg border border-border px-2.5 text-xs disabled:opacity-50"
              >
                Utiliser
              </button>
            )}
          </div>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() => run(() => rotateAlias({ data: {} }), "Nouveau pseudo Mesquin.")}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-border text-sm font-medium disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} strokeWidth={1.75} />
          Renouveler mon masque
        </button>

        <p className="text-xs leading-relaxed text-muted-foreground">
          Le masque change à chaque connexion et reste stable pendant la session. Il protège ton nom, pas ta façon
          d’écrire : la modération garde les traces en cas de signalement.
        </p>

        <section>
          <h2 className="mb-2 font-heading text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            Masques précédents
          </h2>
          {history?.length ? (
            <ul className="space-y-1.5">
              {history.map((row) => (
                <li
                  key={row.id}
                  className="flex items-center gap-2 rounded-xl border border-border bg-card/30 px-3 py-2 text-sm"
                >
                  <PersonaAvatar identity={{ kind: "mesquin", handle: row.alias, avatar: row.avatar }} size="sm" />
                  <span className="min-w-0 flex-1 truncate text-muted-foreground">{row.alias}</span>
                  <span className="shrink-0 text-[11px] text-muted-foreground">
                    {row.retired ? "retiré" : "en cours"}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Aucun masque précédent.</p>
          )}
        </section>
      </div>
    </div>
  );
}
