import { useState } from "react";
import { X } from "lucide-react";

// Astuce courte, non bloquante : une fois fermée, elle ne revient pas sur cet appareil.
const key = (id) => `lebois:astuce:${id}`;

function seen(id) {
  try {
    return localStorage.getItem(key(id)) === "1";
  } catch {
    return false;
  }
}

export default function Hint({ id, children, className = "" }) {
  const [hidden, setHidden] = useState(() => seen(id));
  if (hidden) return null;

  const close = () => {
    setHidden(true);
    try {
      localStorage.setItem(key(id), "1");
    } catch {
      /* stockage indisponible : l'astuce reviendra à la prochaine visite */
    }
  };

  return (
    <div role="note" className={`flex items-start gap-2 rounded-xl border border-primary/30 bg-primary/10 py-1 pl-3 pr-1 text-sm ${className}`}>
      <p className="flex-1 py-2.5">{children}</p>
      <button type="button" onClick={close} aria-label="Fermer l’astuce" className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-muted-foreground hover:text-foreground">
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}
