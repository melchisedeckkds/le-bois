import { useRef, useState } from "react";
import { Camera, Trash2 } from "lucide-react";
import { toast } from "sonner";
import PersonaAvatar from "@/components/PersonaAvatar";
import { removeAvatar, uploadAvatar } from "@/lib/media";

/** Choix de la photo Chill depuis la galerie (ou l'appareil photo). Enregistre tout de suite via onChange(url). */
export default function AvatarPicker({ value, name, handle, onChange }) {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);

  const pick = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setBusy(true);
    try {
      const url = await uploadAvatar(file);
      await onChange(url);
      if (value && value !== url) removeAvatar(value);
    } catch (error) {
      toast.error(error?.message || "Photo impossible à envoyer.");
    } finally {
      setBusy(false);
    }
  };

  const clear = async () => {
    setBusy(true);
    try {
      await onChange("");
      removeAvatar(value);
    } catch (error) {
      toast.error(error?.message || "Suppression impossible.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-3 flex items-center gap-4">
      <PersonaAvatar identity={{ kind: "chill", handle, name, avatar: value }} size="lg" className="!h-20 !w-20 !text-3xl" />
      <div className="flex flex-col gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => input.current?.click()}
          className="flex h-10 items-center gap-2 rounded-lg border border-border px-3 text-sm active:scale-95 disabled:opacity-60"
        >
          <Camera className="h-4 w-4" strokeWidth={1.75} />
          {busy ? "Envoi…" : value ? "Changer la photo" : "Choisir une photo"}
        </button>
        {value ? (
          <button
            type="button"
            disabled={busy}
            onClick={clear}
            className="flex h-9 items-center gap-2 rounded-lg px-3 text-xs text-muted-foreground disabled:opacity-60"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} /> Retirer
          </button>
        ) : null}
        <input ref={input} type="file" accept="image/*" hidden onChange={pick} />
      </div>
    </div>
  );
}
