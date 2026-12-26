import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { primaryButton, inputClass } from "@/components/boxes/Parts";
import ResponsiveSheet from "@/components/ui/responsive-sheet";
import { asVisitor, accessCode } from "@/lib/boxes";
import { REPORT_REASONS } from "@/lib/constants";
import { reportInBox } from "@/lib/fn/boxes";
import { useAuth } from "@/lib/AuthContext";

/** target : { targetType: "box" | "box_message" | "box_comment", slug, messageId?, commentId? } ou null */
export default function BoxReportDialog({ target, onClose }) {
  const { isAuthenticated } = useAuth();
  const [reason, setReason] = useState(REPORT_REASONS[0].value);
  const [details, setDetails] = useState("");
  const mutation = useMutation({
    mutationFn: () =>
      asVisitor(isAuthenticated, reportInBox, { ...target, reason, details, code: target.slug ? accessCode(target.slug) : "" }),
    onSuccess: (result) => {
      toast.success(result.duplicate ? "Tu avais déjà signalé ce contenu." : "Signalement transmis à la modération.");
      setDetails("");
      onClose();
    },
    onError: (error) => toast.error(error?.message || "Signalement impossible."),
  });
  return (
    <ResponsiveSheet
      open={Boolean(target)}
      onOpenChange={(open) => !open && onClose()}
      title="Signaler"
      footer={
        <button type="button" disabled={mutation.isPending} onClick={() => mutation.mutate()} className={`${primaryButton} w-full`}>
          {mutation.isPending ? "Envoi…" : "Envoyer le signalement"}
        </button>
      }
    >
      <p className="text-sm text-muted-foreground">
        La modération voit le contenu signalé. Le propriétaire de la boîte ne saura pas qui a signalé.
      </p>
      <select aria-label="Motif" value={reason} onChange={(e) => setReason(e.target.value)} className={`${inputClass} mt-3`}>
        {REPORT_REASONS.map((item) => (
          <option key={item.value} value={item.value}>{item.label}</option>
        ))}
      </select>
      <textarea
        value={details}
        onChange={(e) => setDetails(e.target.value.slice(0, 500))}
        rows={3}
        placeholder="Précise si tu veux (facultatif)."
        className={`${inputClass} mt-3`}
      />
    </ResponsiveSheet>
  );
}
