import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { REPORT_REASONS } from "@/lib/constants";
import { reportContent } from "@/lib/fn/posts";

export default function ReportDialog({ open, onOpenChange, targetType = "post", targetId, label = "", handle = "" }) {
  const [reason, setReason] = useState(REPORT_REASONS[0].value);
  const [details, setDetails] = useState("");

  const mutation = useMutation({
    mutationFn: () =>
      reportContent({ data: { targetType, targetId, reason, details, label: label.slice(0, 200), handle } }),
    onSuccess: () => {
      toast.success("Signalement transmis à la modération. Ton nom n’apparaît pas.");
      setDetails("");
      onOpenChange(false);
    },
    onError: (error) => toast.error(error?.message || "Signalement impossible."),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading text-lg">Signaler</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          La modération voit le contenu et le pseudo, jamais ton identité. Les cas graves passent en priorité.
        </p>
        <select
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          className="mt-3 h-11 w-full rounded-lg border border-border bg-background px-2 text-sm outline-none"
        >
          {REPORT_REASONS.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
        <textarea
          value={details}
          onChange={(event) => setDetails(event.target.value.slice(0, 500))}
          rows={3}
          placeholder="Précise si tu veux (facultatif)."
          className="mt-3 w-full rounded-lg border border-border bg-background p-3 text-sm outline-none focus:border-ember"
        />
        <button
          type="button"
          disabled={mutation.isPending}
          onClick={() => mutation.mutate()}
          className="mt-4 h-11 w-full rounded-xl bg-ember font-heading text-sm font-semibold text-primary-foreground disabled:opacity-60"
        >
          {mutation.isPending ? "Envoi…" : "Envoyer le signalement"}
        </button>
      </DialogContent>
    </Dialog>
  );
}
