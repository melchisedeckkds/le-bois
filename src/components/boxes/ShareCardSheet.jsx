import { useEffect, useRef, useState } from "react";
import { Copy, Download, Share2 } from "lucide-react";
import { toast } from "sonner";
import { ghostButton, primaryButton } from "@/components/boxes/Parts";
import ResponsiveSheet from "@/components/ui/responsive-sheet";
import { copyText } from "@/lib/boxes";
import { CARD_FORMATS, CARD_TEMPLATES, canvasToBlob, renderCard } from "@/lib/shareCard";

/**
 * card : { templates: [ids], category, title?, message?, reply?, stats? }  (contenu public uniquement)
 * url  : lien à partager ; vide si le partage n'est pas autorisé (pas de QR code).
 */
export default function ShareCardSheet({ open, onClose, card, url = "" }) {
  const [format, setFormat] = useState("story");
  const [template, setTemplate] = useState("");
  const [preview, setPreview] = useState({ src: "", blob: null, error: "" });
  const current = card?.templates.includes(template) ? template : card?.templates[0];
  const sequence = useRef(0);
  const key = JSON.stringify([card, url, format, current]);

  useEffect(() => {
    if (!open || !card) return;
    const mine = (sequence.current += 1);
    setPreview({ src: "", blob: null, error: "" });
    renderCard({
      ...card,
      format,
      template: current,
      title: current === "invitation" ? card.title : undefined,
      reply: current === "reponse" ? card.reply : "",
      stats: current === "discussion" ? card.stats : "",
      url,
    })
      .then(async (canvas) => {
        const blob = await canvasToBlob(canvas);
        if (mine === sequence.current) setPreview({ src: canvas.toDataURL("image/png"), blob, error: "" });
      })
      .catch((error) => mine === sequence.current && setPreview({ src: "", blob: null, error: error.message }));
  }, [open, key]); // eslint-disable-line react-hooks/exhaustive-deps

  const fileName = `le-bois-${current}-${format}.png`;
  const download = () => {
    const href = URL.createObjectURL(preview.blob);
    const a = document.createElement("a");
    a.href = href;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 2000);
  };
  const share = async () => {
    const file = new File([preview.blob], fileName, { type: "image/png" });
    const data = { files: [file], title: "LE BOIS", text: url ? `Viens participer : ${url}` : "Viens, on fend le bois." };
    if (navigator.canShare?.(data)) {
      try {
        await navigator.share(data);
      } catch { /* annulé */ }
    } else {
      download();
      toast.message("Partage direct indisponible sur cet appareil : l’image a été téléchargée.");
    }
  };

  const chip = (active) =>
    `h-9 rounded-full border px-3 text-xs ${active ? "border-ember bg-ember/15 text-ember" : "border-border text-muted-foreground"}`;

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={(value) => !value && onClose()}
      title="Partager"
      footer={
        <div className="grid grid-cols-2 gap-2">
          <button type="button" disabled={!preview.blob} onClick={download} className={`${ghostButton} h-11`}>
            <Download className="h-4 w-4" /> Télécharger
          </button>
          <button type="button" disabled={!preview.blob} onClick={share} className={primaryButton}>
            <Share2 className="h-4 w-4" /> Partager
          </button>
        </div>
      }
    >
      {card && card.templates.length > 1 ? (
        <div className="mb-2 flex flex-wrap gap-2">
          {card.templates.map((id) => (
            <button key={id} type="button" onClick={() => setTemplate(id)} className={chip(id === current)}>
              {CARD_TEMPLATES[id].label}
            </button>
          ))}
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {CARD_FORMATS.map((item) => (
          <button key={item.id} type="button" onClick={() => setFormat(item.id)} className={chip(item.id === format)}>
            {item.label}
          </button>
        ))}
      </div>
      <div className="mt-3 grid min-h-[16rem] place-items-center rounded-xl border border-border bg-secondary/30 p-3">
        {preview.src ? (
          <img src={preview.src} alt="Aperçu de la carte à partager" className="max-h-[50dvh] w-auto max-w-full rounded-lg" />
        ) : (
          <p className="text-sm text-muted-foreground">{preview.error || "Préparation de l’aperçu…"}</p>
        )}
      </div>
      {url ? (
        <button
          type="button"
          onClick={async () => ((await copyText(url)) ? toast.success("Lien copié.") : toast.message(url))}
          className={`${ghostButton} mt-3 w-full`}
        >
          <Copy className="h-3.5 w-3.5" /> Copier le lien
        </button>
      ) : (
        <p className="mt-3 text-xs text-muted-foreground">Le partage du lien est désactivé pour cette boîte.</p>
      )}
    </ResponsiveSheet>
  );
}
