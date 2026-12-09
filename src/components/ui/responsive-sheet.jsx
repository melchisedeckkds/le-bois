import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";

/**
 * Fenêtre de saisie unique pour toute l'application.
 *  - mobile : feuille plein écran (BottomSheet) ;
 *  - ordinateur : boîte centrée dont l'en-tête et le pied restent en place pendant que le milieu défile.
 * `footer` = bouton d'action toujours visible, sans jamais défiler.
 */
export default function ResponsiveSheet({ open, onOpenChange, title, description, children, footer, className }) {
  const isMobile = useIsMobile();

  if (isMobile) {
    return (
      <BottomSheet open={open} onOpenChange={onOpenChange} title={title} footer={footer}>
        {description ? <p className="mb-3 text-sm text-muted-foreground">{description}</p> : null}
        {children}
      </BottomSheet>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={cn("flex max-h-[min(90dvh,46rem)] max-w-md flex-col gap-0 overflow-hidden p-0", className)}>
        <DialogHeader className="shrink-0 px-6 pb-3 pt-6 pr-12">
          <DialogTitle className="font-heading text-lg">{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-4">{children}</div>
        {footer ? <div className="shrink-0 border-t border-border px-6 py-4">{footer}</div> : null}
      </DialogContent>
    </Dialog>
  );
}
