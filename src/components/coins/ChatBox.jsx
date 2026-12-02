import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { fr } from "date-fns/locale";
import { Flag, Send } from "lucide-react";
import { toast } from "sonner";
import PersonaAvatar from "@/components/PersonaAvatar";
import ReportDialog from "@/components/ReportDialog";

/** Boîte de discussion partagée par les coins et les messages directs. */
export default function ChatBox({ messages = [], label, placeholder, onSend, onSent, emptyText, disabled, disabledText }) {
  const [body, setBody] = useState("");
  const [reporting, setReporting] = useState(null);
  const listRef = useRef(null);
  const lastId = messages[messages.length - 1]?.id;

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lastId]);

  const mutation = useMutation({
    mutationFn: () => onSend(body),
    onSuccess: () => {
      setBody("");
      onSent?.();
    },
    onError: (error) => toast.error(error?.message || "Message impossible."),
  });

  const submit = () => {
    if (body.trim() && !mutation.isPending) mutation.mutate();
  };

  return (
    <div className="rounded-2xl border border-border bg-card/40">
      <div ref={listRef} className="max-h-[52svh] min-h-40 space-y-3 overflow-y-auto p-4">
        {messages.length ? (
          messages.map((message) => {
            const who = {
              kind: message.author_kind,
              handle: message.author_handle,
              name: message.author_kind === "mesquin" ? "Mesquin" : message.author_handle,
              avatar: message.author_avatar,
            };
            return (
              <div key={message.id} className={`flex items-start gap-2.5 ${message.mine ? "flex-row-reverse" : ""}`}>
                <PersonaAvatar identity={who} size="sm" />
                <div
                  className={`min-w-0 max-w-[82%] rounded-2xl px-3 py-2 ${
                    message.mine ? "bg-ember/15" : "bg-secondary/50"
                  }`}
                >
                  <p className="text-[11px] text-muted-foreground">
                    <span className="font-semibold text-foreground">
                      {message.author_kind === "mesquin" ? message.author_handle : `@${message.author_handle}`}
                    </span>{" "}
                    · {formatDistanceToNow(new Date(message.created_date), { addSuffix: true, locale: fr })}
                    {!message.mine ? (
                      <button
                        type="button"
                        aria-label="Signaler ce message"
                        onClick={() => setReporting(message)}
                        className="ml-2 inline-flex align-middle text-muted-foreground hover:text-foreground"
                      >
                        <Flag className="h-3 w-3" />
                      </button>
                    ) : null}
                  </p>
                  <p className="mt-0.5 whitespace-pre-line break-words text-sm leading-relaxed">{message.body}</p>
                </div>
              </div>
            );
          })
        ) : (
          <p className="py-6 text-center text-sm text-muted-foreground">{emptyText}</p>
        )}
      </div>

      <div className="border-t border-border p-3">
        {disabled ? (
          <p className="py-2 text-center text-sm text-muted-foreground">{disabledText}</p>
        ) : (
          <>
            {label ? (
              <p className="mb-2 text-[11px] uppercase tracking-[0.16em] text-muted-foreground">{label}</p>
            ) : null}
            <div className="flex items-end gap-2">
              <textarea
                value={body}
                onChange={(event) => setBody(event.target.value.slice(0, 1000))}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey && window.matchMedia("(min-width: 1024px)").matches) {
                    event.preventDefault();
                    submit();
                  }
                }}
                rows={2}
                placeholder={placeholder}
                className="min-h-11 flex-1 resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-ember"
              />
              <button
                type="button"
                disabled={!body.trim() || mutation.isPending}
                onClick={submit}
                aria-label="Envoyer"
                className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-ember text-primary-foreground disabled:opacity-50"
              >
                <Send className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>
          </>
        )}
      </div>

      {reporting ? (
        <ReportDialog
          open
          onOpenChange={(value) => !value && setReporting(null)}
          targetType="message"
          targetId={reporting.id}
        />
      ) : null}
    </div>
  );
}
