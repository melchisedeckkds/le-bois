import { useState } from "react";
import { Flame, RefreshCw, VenetianMask } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { useIsMobile } from "@/hooks/use-mobile";
import { rotateAlias, switchIdentity } from "@/lib/fn/identity";
import { useIdentity } from "@/lib/useIdentity";

export default function IdentitySheet({ open, onOpenChange }) {
  const { profile, refresh } = useIdentity();
  const isMobile = useIsMobile();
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
          <span className="block truncate text-xs text-muted-foreground">
            @{profile?.chill_handle} · ton nom public
          </span>
        </span>
        {active === "chill" ? <span className="text-[11px] uppercase tracking-wider text-ember">actif</span> : null}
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
          <span className="block truncate text-xs text-muted-foreground">
            {profile?.mesquin_alias || "Bois_XXXXX"} · ton masque de la session
          </span>
        </span>
        {active === "mesquin" ? <span className="text-[11px] uppercase tracking-wider text-mist">actif</span> : null}
      </button>

      <button
        type="button"
        disabled={busy}
        onClick={() => run(() => rotateAlias({ data: {} }), "Nouveau pseudo Mesquin.")}
        className="flex w-full items-center justify-center gap-2 rounded-xl border border-border px-4 py-3 text-sm font-medium transition-colors hover:bg-secondary"
      >
        <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} strokeWidth={1.75} />
        Renouveler mon pseudo maintenant
      </button>

      <p className="text-xs leading-relaxed text-muted-foreground">
        Le pseudo Mesquin change à chaque connexion et reste le même pendant la session. Il protège ton nom, pas ta
        façon d’écrire. Dans une conversation en cours, ton interlocuteur peut voir que tu as changé de pseudo.
      </p>
    </div>
  );

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerContent className="px-4 pb-6">
          <DrawerHeader className="px-0 text-left">
            <DrawerTitle className="font-heading text-lg">Sous quelle identité ?</DrawerTitle>
          </DrawerHeader>
          {content}
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading text-lg">Sous quelle identité ?</DialogTitle>
        </DialogHeader>
        {content}
      </DialogContent>
    </Dialog>
  );
}
