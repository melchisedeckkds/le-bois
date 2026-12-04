import { useState } from "react";
import { Share2 } from "lucide-react";
import ExternalShare from "@/components/ExternalShare";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** Bouton « Partager » + fenêtre de partage vers WhatsApp, Facebook, X, Telegram… */
export default function ShareLinkButton({ type, id, kind, label = "Partager", className = "" }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Partager"
        className={`flex h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-xs text-muted-foreground active:scale-95 ${className}`}
      >
        <Share2 className="h-3.5 w-3.5" strokeWidth={1.75} />
        {label}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="font-heading text-lg">Partager</DialogTitle>
          </DialogHeader>
          <ExternalShare type={type} id={id} kind={kind} />
        </DialogContent>
      </Dialog>
    </>
  );
}
