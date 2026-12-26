import { useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Send, VenetianMask } from "lucide-react";
import { ghostButton, inputClass, primaryButton } from "@/components/boxes/Parts";
import { useAuth } from "@/lib/AuthContext";
import { rememberReturnTo } from "@/lib/authFlow";
import { returnToSearch } from "@/lib/authReturnTo";
import { BODY_MAX, accessCode, asVisitor, categoryOf, draft } from "@/lib/boxes";
import { sendToBox } from "@/lib/fn/boxes";

const newNonce = () => crypto.randomUUID();

export default function BoxComposer({ box }) {
  const { isAuthenticated } = useAuth();
  const queryClient = useQueryClient();
  const available = [box.category, ...box.categories];
  const [category, setCategory] = useState(box.category);
  const [body, setBody] = useState(() => draft.get(box.slug));
  const [website, setWebsite] = useState("");
  const [sent, setSent] = useState(false);
  // Même identifiant tant que le même brouillon n'est pas parti : un nouvel essai ne crée pas de doublon
  const nonce = useRef(newNonce());
  const busy = useRef(false);

  const mutation = useMutation({
    mutationFn: () =>
      asVisitor(
        isAuthenticated,
        sendToBox,
        { slug: box.slug, code: accessCode(box.slug), body: body.trim(), category, nonce: nonce.current, website },
        { pow: true },
      ),
    onSuccess: () => {
      setBody("");
      draft.set(box.slug, "");
      nonce.current = newNonce();
      setSent(true);
      queryClient.invalidateQueries({ queryKey: ["box-sent"] });
    },
    onSettled: () => {
      busy.current = false;
    },
  });

  const submit = (event) => {
    event.preventDefault();
    if (busy.current || !body.trim()) return;
    busy.current = true;
    mutation.mutate();
  };

  const path = `/b/${box.slug}`;
  if (sent) {
    return (
      <div className="rounded-2xl border border-ember/40 bg-ember/5 p-5 text-center" role="status">
        <CheckCircle2 className="mx-auto h-8 w-8 text-ember" strokeWidth={1.5} />
        <h2 className="mt-2 font-heading text-lg font-semibold">Message envoyé</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Il reste privé tant que {box.owner.name || `@${box.owner.handle}`} ne le publie pas.
        </p>
        <button type="button" onClick={() => setSent(false)} className={`${ghostButton} mt-4`}>
          Écrire un autre message
        </button>
        {!isAuthenticated ? (
          <p className="mt-4 text-xs text-muted-foreground">
            Envie de retrouver tes messages partout ?{" "}
            <Link to="/register" search={returnToSearch(path)} onClick={() => rememberReturnTo(path)} className="text-ember underline">
              Crée un compte
            </Link>{" "}
            (facultatif).
          </p>
        ) : null}
      </div>
    );
  }

  const current = categoryOf(category);
  return (
    <form onSubmit={submit} className="rounded-2xl border border-border bg-card/50 p-4">
      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <VenetianMask className="h-4 w-4 shrink-0 text-mist" />
        <span>
          {isAuthenticated
            ? "Ici tu participes en Mesquin : le propriétaire ne voit jamais ton profil Chill. Ton réglage actuel ne change pas."
            : "Tu participes en Mesquin invité, sans compte."}
        </span>
      </p>
      {available.length > 1 ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {available.map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={id === category}
              onClick={() => setCategory(id)}
              className={`rounded-full border px-3 py-1.5 text-xs ${id === category ? "border-ember bg-ember/15 text-ember" : "border-border text-muted-foreground"}`}
            >
              {categoryOf(id).label}
            </button>
          ))}
        </div>
      ) : null}
      {box.suggestions.length ? (
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
          {box.suggestions.map((text) => (
            <button
              key={text}
              type="button"
              onClick={() => {
                const next = `${text} `;
                setBody(next);
                draft.set(box.slug, next);
              }}
              className="shrink-0 rounded-lg bg-secondary px-3 py-2 text-xs"
            >
              {text}
            </button>
          ))}
        </div>
      ) : null}
      <textarea
        aria-label="Ton message"
        rows={5}
        value={body}
        onChange={(e) => {
          const value = e.target.value.slice(0, BODY_MAX);
          setBody(value);
          draft.set(box.slug, value);
        }}
        placeholder={current.placeholder}
        className={`${inputClass} mt-3 resize-y text-base`}
      />
      {/* piège à robots : invisible pour les humains */}
      <input
        type="text"
        name="website"
        value={website}
        onChange={(e) => setWebsite(e.target.value)}
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        className="absolute -left-[9999px] h-0 w-0"
      />
      {mutation.error ? (
        <p role="alert" className="mt-2 text-sm text-destructive">{mutation.error.message}</p>
      ) : null}
      <div className="mt-3 flex items-center justify-between gap-3">
        <span className="text-xs text-muted-foreground">{body.length}/{BODY_MAX}</span>
        <button type="submit" disabled={mutation.isPending || !body.trim()} className={primaryButton}>
          <Send className="h-4 w-4" />
          {mutation.isPending ? "Envoi…" : "Envoyer"}
        </button>
      </div>
      <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
        L’anonymat n’est pas absolu : ta façon d’écrire peut te trahir, et la plateforme peut traiter des données
        techniques en cas d’abus ou d’obligation légale.
      </p>
    </form>
  );
}
