import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Copy, CornerUpLeft, Flag, Trash2 } from "lucide-react";

/** Menu d'un message (appui long, clic droit ou flèche) : répondre, copier, signaler / supprimer pour tous. */
export default function MessageActions({ message, onClose, onReply, onCopy, onReport, onDelete }) {
  const open = Boolean(message);
  const item = "flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm active:bg-secondary hover:bg-secondary";
  return (
    <DialogPrimitive.Root open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[60] bg-black/50" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => e.preventDefault()}
          className="fixed inset-x-3 z-[61] mx-auto max-w-sm rounded-2xl border border-border bg-card p-1.5 shadow-xl outline-none"
          style={{ bottom: "max(0.75rem, env(safe-area-inset-bottom, 0px))" }}
        >
          <DialogPrimitive.Title className="sr-only">Actions du message</DialogPrimitive.Title>
          {message ? (
            <>
              {message.body ? (
                <p className="mx-3 mb-1 mt-2 line-clamp-2 break-words border-b border-border pb-2 text-xs text-muted-foreground">
                  {message.body}
                </p>
              ) : null}
              <button type="button" className={item} onClick={() => { onReply(message); onClose(); }}>
                <CornerUpLeft className="h-4 w-4" /> Répondre
              </button>
              {message.body ? (
                <button type="button" className={item} onClick={() => { onCopy(message); onClose(); }}>
                  <Copy className="h-4 w-4" /> Copier
                </button>
              ) : null}
              {message.mine ? (
                <button type="button" className={`${item} text-destructive`} onClick={() => { onDelete(message); onClose(); }}>
                  <Trash2 className="h-4 w-4" /> Supprimer pour tous
                </button>
              ) : (
                <button type="button" className={item} onClick={() => { onReport(message); onClose(); }}>
                  <Flag className="h-4 w-4" /> Signaler
                </button>
              )}
            </>
          ) : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
