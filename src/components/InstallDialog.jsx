import { useEffect, useState } from "react";
import { Download, Share, SquarePlus } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { usePwaInstall } from "@/lib/usePwaInstall";

const SNOOZE_KEY = "le-bois-install-snooze";
const SESSION_KEY = "le-bois-install-shown";
const DAY = 24 * 3600 * 1000;

const snoozed = () => {
  try {
    return Date.now() < Number(localStorage.getItem(SNOOZE_KEY) || 0);
  } catch {
    return false;
  }
};
const snooze = (days) => {
  try {
    localStorage.setItem(SNOOZE_KEY, String(Date.now() + days * DAY));
  } catch {
    /* stockage indisponible : on retentera à la prochaine session */
  }
};
const shownThisSession = () => {
  try {
    return sessionStorage.getItem(SESSION_KEY) === "1";
  } catch {
    return false;
  }
};

/** Boîte de dialogue proposant d'installer l'application, tant qu'elle n'est pas installée. */
export default function InstallDialog() {
  const { installed, canPrompt, ios, install } = usePwaInstall();
  const [open, setOpen] = useState(false);
  const eligible = !installed && (canPrompt || ios);

  useEffect(() => {
    if (!eligible || open || snoozed() || shownThisSession()) return undefined;
    const timer = setTimeout(() => {
      try {
        sessionStorage.setItem(SESSION_KEY, "1");
      } catch {
        /* ignoré */
      }
      setOpen(true);
    }, 4000);
    return () => clearTimeout(timer);
  }, [eligible, open]);

  useEffect(() => {
    if (installed) setOpen(false);
  }, [installed]);

  if (!eligible && !open) return null;

  const later = () => {
    snooze(3);
    setOpen(false);
  };

  const download = async () => {
    const outcome = await install();
    setOpen(false);
    if (outcome === "accepted") toast.success("LE BOIS s’installe sur ton appareil.");
    else snooze(7);
  };

  return (
    <Dialog open={open} onOpenChange={(value) => (value ? setOpen(true) : later())}>
      <DialogContent className="max-w-sm text-center">
        <DialogHeader className="items-center space-y-3 text-center sm:text-center">
          <img src="/icon-192.png" alt="" width={72} height={72} className="rounded-2xl" />
          <DialogTitle className="font-heading text-xl">Installe LE BOIS</DialogTitle>
          <DialogDescription className="text-sm leading-relaxed">
            Ajoute l’application à ton écran d’accueil : ouverture en un geste, plein écran, et moins de données
            consommées. Aucun store, c’est gratuit.
          </DialogDescription>
        </DialogHeader>

        {canPrompt ? (
          <button
            type="button"
            onClick={download}
            className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-ember font-heading text-sm font-semibold text-primary-foreground"
          >
            <Download className="h-4 w-4" strokeWidth={2} /> Télécharger l’application
          </button>
        ) : (
          <ol className="mt-2 space-y-2 rounded-xl border border-border bg-card/50 p-3 text-left text-sm">
            <li className="flex items-center gap-2">
              <Share className="h-4 w-4 shrink-0 text-ember" /> Touche <strong>Partager</strong> dans Safari
            </li>
            <li className="flex items-center gap-2">
              <SquarePlus className="h-4 w-4 shrink-0 text-ember" /> Choisis <strong>Sur l’écran d’accueil</strong>
            </li>
          </ol>
        )}

        <button type="button" onClick={later} className="mt-1 h-10 w-full text-sm text-muted-foreground">
          {canPrompt ? "Plus tard" : "Compris"}
        </button>
      </DialogContent>
    </Dialog>
  );
}
