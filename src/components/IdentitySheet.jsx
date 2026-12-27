import { useState } from "react";
import { Flame, RefreshCw, VenetianMask } from "lucide-react";
import { toast } from "sonner";
import ResponsiveSheet from "@/components/ui/responsive-sheet";
import { rotateAlias, switchIdentity } from "@/lib/fn/identity";
import { useIdentity } from "@/lib/useIdentity";

export default function IdentitySheet({ open, onOpenChange }) {
  const { profile, refresh } = useIdentity();
  const [busy, setBusy] = useState(false);
  const active = profile?.identity_mode || "chill";

  const run = async (task, success) => {
    setBusy(true);
    try {
      await task();
      await refresh();
      if (success) toast.success(success);
      onOpenChange(false);
    } catch (error) {
      toast.error(error?.message || "Action impossible pour le moment.");
    } finally {
      setBusy(false);
    }
  };

  const content = (
    <div className="space-y-3">
      <button
        type="button"
        disabled={busy}
        onClick={() => run(() => switchIdentity({ data: { mode: "chill" } }), "Tu parles en Chill.")}
        className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition-colors ${
          active === "chill" ? "border-ember/60 bg-ember/10" : "border-border hover:bg-secondary"
        }`}
      >
        <span className="grid h-10 w-10 place-items-center rounded-full bg-ember text-primary-foreground">
          <Flame className="h-5 w-5" strokeWidth={1.75} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-heading text-sm font-semibold">Chill</span>
          <span className="block text-sm text-muted-foreground">
            Ton profil @{profile?.chill_handle}. On voit ton nom.
          </span>
        </span>
        {active === "chill" ? <span className="text-xs uppercase tracking-wider text-ember">actif</span> : null}
      </button>

      <button
        type="button"
        disabled={busy}
        onClick={() => run(() => switchIdentity({ data: { mode: "mesquin" } }), "Tu parles en Mesquin.")}
        className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition-colors ${
          active === "mesquin" ? "border-mist/60 bg-mist/10" : "border-border hover:bg-secondary"
        }`}
      >
        <span className="grid h-10 w-10 place-items-center rounded-full bg-mist text-background">
          <VenetianMask className="h-5 w-5" strokeWidth={1.75} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-heading text-sm font-semibold">Mesquin</span>
          <span className="block text-sm text-muted-foreground">
            Anonyme, sous le pseudo {profile?.mesquin_alias || "Bois_XXXXX"}.
          </span>
        </span>
        {active === "mesquin" ? <span className="text-xs uppercase tracking-wider text-mist">actif</span> : null}
      </button>

      <button
        type="button"
        disabled={busy}
        onClick={() => run(() => rotateAlias({ data: {} }), "Nouveau pseudo Mesquin.")}
        className="flex w-full items-center justify-center gap-2 rounded-xl border border-border px-4 py-3 text-sm font-medium transition-colors hover:bg-secondary"
      >
        <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} strokeWidth={1.75} />
        Changer de pseudo Mesquin
      </button>

      <p className="text-xs leading-relaxed text-muted-foreground">
        Le pseudo Mesquin change à chaque connexion et reste le même pendant la session. Il protège ton nom, pas ta
        façon d’écrire. Dans une conversation en cours, ton interlocuteur peut voir que tu as changé de pseudo.
      </p>
    </div>
  );

  const footer = null;

  return (
    <ResponsiveSheet open={open} onOpenChange={onOpenChange} title="Sous quelle identité ?" footer={footer}>
      {content}
    </ResponsiveSheet>
  );
}
