import { useState } from "react";
import { Check, Copy, Download, Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { passwordHint, passwordScore } from "@/lib/boisAuth";

export function PasswordInput({ id, label, value, onChange, autoComplete = "new-password", ...props }) {
  const [show, setShow] = useState(false);
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Input id={id} type={show ? "text" : "password"} autoComplete={autoComplete} value={value}
          onChange={(e) => onChange(e.target.value)} className="h-12 pr-12" autoCapitalize="none" spellCheck="false" {...props} />
        <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Masquer" : "Afficher"}
          className="absolute right-0 top-0 grid h-12 w-12 place-items-center text-muted-foreground">
          {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
    </div>
  );
}

export function Strength({ password, loginId }) {
  if (!password) return <p className="text-xs text-muted-foreground">10 caractères minimum. Une petite phrase marche très bien.</p>;
  const hint = passwordHint(password, loginId);
  const score = hint ? Math.min(1, passwordScore(password)) : Math.max(2, passwordScore(password));
  return (
    <div aria-live="polite">
      <div className="flex gap-1">
        {[1, 2, 3, 4].map((i) => (
          <span key={i} className={`h-1.5 flex-1 rounded-full ${i <= score ? (score < 2 ? "bg-destructive" : "bg-ember") : "bg-border"}`} />
        ))}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{hint || (score >= 3 ? "Solide." : "Correct. Plus long = plus sûr.")}</p>
    </div>
  );
}

/** Affiche une clé ou des codes UNE seule fois, avec copie, téléchargement et confirmation. */
export function SecretReveal({ title, help, secrets, onDone, doneLabel = "Continuer", busy }) {
  const [saved, setSaved] = useState(false);
  const text = secrets.join("\n");
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); toast.success("Copié."); }
    catch { toast.error("Copie impossible : sélectionne le texte à la main."); }
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([`LE BOIS — ${title}\n\n${text}\n`], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "le-bois-secours.txt";
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="space-y-4">
      <h2 className="font-heading text-lg font-semibold">{title}</h2>
      <p className="text-sm leading-relaxed text-muted-foreground">{help}</p>
      <ul className="select-all rounded-xl border border-ember/40 bg-ember/10 p-3 text-center font-mono text-sm leading-7">
        {secrets.map((s) => <li key={s} className="break-all">{s}</li>)}
      </ul>
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" onClick={copy}><Copy className="mr-2 h-4 w-4" />Copier</Button>
        <Button type="button" variant="outline" onClick={download}><Download className="mr-2 h-4 w-4" />Télécharger</Button>
      </div>
      <p className="text-xs text-muted-foreground">Affiché une seule fois. Le Bois ne peut pas te le redonner.</p>
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[hsl(var(--ember))]" />
        <span>Je l’ai sauvegardé dans un endroit sûr.</span>
      </label>
      <Button type="button" className="h-12 w-full" disabled={!saved || busy} onClick={onDone}>
        <Check className="mr-2 h-4 w-4" />{doneLabel}
      </Button>
    </div>
  );
}
