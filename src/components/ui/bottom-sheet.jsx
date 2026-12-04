import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";

/**
 * Feuille plein écran pour les saisies sur mobile. Contrairement à un tiroir classique, sa hauteur suit la zone
 * réellement visible (clavier ouvert) : l'en-tête reste en haut, le contenu défile à l'intérieur, et le bouton
 * d'action reste toujours accessible. Fini l'écran qui glisse en laissant un vide.
 */
export function BottomSheet({ open, onOpenChange, title, children }) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/70" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => event.preventDefault()}
          className="fixed inset-x-0 z-50 flex flex-col overflow-hidden rounded-t-2xl border-t border-border bg-background outline-none"
          style={{ top: "calc(var(--vvt, 0px) + 12px)", height: "calc(var(--vvh, 100dvh) - 12px)" }}
        >
          <div className="flex shrink-0 items-center justify-between px-4 pb-1 pt-3">
            <DialogPrimitive.Title className="font-heading text-lg font-semibold">{title}</DialogPrimitive.Title>
            <DialogPrimitive.Close
              aria-label="Fermer"
              className="grid h-10 w-10 place-items-center rounded-lg text-muted-foreground active:bg-secondary"
            >
              <X className="h-5 w-5" />
            </DialogPrimitive.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[env(safe-area-inset-bottom,0px)]">
            {children}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
