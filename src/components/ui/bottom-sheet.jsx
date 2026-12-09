import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useScrollLock } from "@/hooks/use-scroll-lock";

/**
 * Feuille plein écran pour les saisies sur mobile.
 *  - l'en-tête reste en haut, le contenu défile À L'INTÉRIEUR, le pied (bouton d'action) reste toujours visible ;
 *  - la page derrière est figée : la feuille ne bouge pas quand on fait défiler ;
 *  - la hauteur suit la zone réellement visible (clavier ouvert), voir --vvh / --vvt dans lib/appFeel.js.
 */
export function BottomSheet({ open, onOpenChange, title, children, footer }) {
  useScrollLock(open);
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
          <div
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4 [-webkit-overflow-scrolling:touch]"
            style={footer ? undefined : { paddingBottom: "max(1rem, env(safe-area-inset-bottom, 0px))" }}
          >
            {children}
          </div>
          {footer ? (
            <div
              className="shrink-0 border-t border-border bg-background px-4 pt-3"
              style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom, 0px))" }}
            >
              {footer}
            </div>
          ) : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
