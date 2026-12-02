import { Download } from "lucide-react";
import { toast } from "sonner";
import { usePwaInstall } from "@/lib/usePwaInstall";

/** Bouton « Installer l'application ». Variantes : "menu" (liste) et "pill" (page d'accueil). */
export default function InstallButton({ variant = "menu", onDone }) {
  const { installed, canPrompt, ios, install } = usePwaInstall();
  if (installed) return null;

  const onClick = async () => {
    if (canPrompt) {
      const outcome = await install();
      if (outcome === "accepted") toast.success("LE BOIS est installé sur ton appareil.");
    } else if (ios) {
      toast.message("Sur iPhone / iPad", {
        description: "Touche le bouton Partager dans Safari, puis « Sur l’écran d’accueil ».",
        duration: 9000,
      });
    } else {
      toast.message("Installer LE BOIS", {
        description:
          "Chrome / Edge : icône d’installation dans la barre d’adresse, ou menu ⋮ → « Installer l’application ». Firefox Android : menu ⋮ → « Installer ».",
        duration: 9000,
      });
    }
    onDone?.();
  };

  if (variant === "pill") {
    return (
      <button
        type="button"
        onClick={onClick}
        className="inline-flex h-10 items-center gap-2 rounded-lg bg-ember px-4 text-sm font-semibold text-primary-foreground"
      >
        <Download className="h-4 w-4" strokeWidth={2} /> Installer l’appli
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-ember transition-colors hover:bg-secondary/60 lg:py-2"
    >
      <Download className="h-4 w-4" strokeWidth={1.75} /> Installer l’application
    </button>
  );
}
