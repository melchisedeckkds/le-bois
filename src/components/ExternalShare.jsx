import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Copy, Facebook, MessageCircle, Send, Share2, Twitter } from "lucide-react";
import { toast } from "sonner";
import { createShareLink } from "@/lib/fn/share";
import { linkFor, networkUrls, shareText } from "@/lib/shareLinks";

// type : "post" | "tribunal" | "group" ; kind : format du contenu (discussion, poll, confession…) ; id : identifiant
export default function ExternalShare({ type, id, kind }) {
  const [link, setLink] = useState(null);
  const text = shareText(type === "post" ? kind : type);

  const mutation = useMutation({
    mutationFn: async () => {
      if (link) return link;
      const res = await createShareLink({ data: { targetType: type, targetId: id } });
      const url = linkFor(res.token);
      setLink(url);
      return url;
    },
    onError: (error) => toast.error(error?.message || "Lien impossible à créer."),
  });

  const open = async (network) => {
    const url = await mutation.mutateAsync().catch(() => null);
    if (!url) return;
    if (network === "copy") {
      try {
        await navigator.clipboard.writeText(url);
        toast.success("Lien copié.");
      } catch {
        toast.message(url);
      }
      return;
    }
    if (network === "native") {
      try {
        await navigator.share({ title: "LE BOIS", text, url });
      } catch { /* annulé */ }
      return;
    }
    window.open(networkUrls(url, text)[network], "_blank", "noopener,noreferrer");
  };

  const items = [
    ...(typeof navigator !== "undefined" && navigator.share ? [{ k: "native", label: "Autres…", icon: Share2 }] : []),
    { k: "whatsapp", label: "WhatsApp", icon: MessageCircle },
    { k: "facebook", label: "Facebook", icon: Facebook },
    { k: "x", label: "X", icon: Twitter },
    { k: "telegram", label: "Telegram", icon: Send },
    { k: "copy", label: "Copier", icon: Copy },
  ];

  return (
    <div>
      <p className="text-xs uppercase tracking-wider text-muted-foreground">Partager hors de LE BOIS</p>
      <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6">
        {items.map((item) => (
          <button
            key={item.k}
            type="button"
            disabled={mutation.isPending}
            onClick={() => open(item.k)}
            className="flex flex-col items-center gap-1 rounded-xl border border-border bg-secondary/40 py-2.5 text-[11px] text-muted-foreground active:scale-95 disabled:opacity-60"
          >
            <item.icon className="h-5 w-5 text-foreground" strokeWidth={1.75} />
            {item.label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-muted-foreground">
        L’aperçu ne montre jamais ton nom ni ton masque. Confessions et ragots n’affichent aucun texte.
      </p>
    </div>
  );
}
