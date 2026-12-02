import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { BookOpen, Search, ShieldCheck } from "lucide-react";
import { DICTIONARY } from "@/lib/constants";

export const Route = createFileRoute("/_authed/aide")({
  component: HelpPage,
  head: () => ({ meta: [{ title: "Aide & dico — LE BOIS" }] }),
});

const RULES = [
  "Pas de nom, de numéro, d’adresse ou de photo d’une personne sans son accord.",
  "On attaque l’idée, jamais la personne. Pas d’insulte, pas de menace.",
  "Un ragot est marqué « information non vérifiée » : ne le prends pas pour un fait.",
  "Le pseudo Mesquin protège ton nom, pas tes actes. La modération garde les traces.",
  "Contenu intime, arnaque, mineur en danger : signale, ne partage pas.",
];

function HelpPage() {
  const [term, setTerm] = useState("");
  const needle = term.trim().toLowerCase();
  const entries = needle
    ? DICTIONARY.filter(
        (entry) =>
          entry.term.toLowerCase().includes(needle) || entry.meaning.toLowerCase().includes(needle),
      )
    : DICTIONARY;

  return (
    <div className="sm:px-2">
      <header className="px-4 pb-4 pt-5 sm:px-2">
        <p className="text-[11px] uppercase tracking-[0.22em] text-muted-foreground">Aide</p>
        <h1 className="mt-1 font-heading text-2xl font-bold">Le dico du bois</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Les mots du campus et les règles qui tiennent le bois debout.
        </p>
      </header>

      <div className="mx-4 relative sm:mx-2">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          placeholder="Chercher un mot"
          className="h-11 w-full rounded-xl border border-border bg-background pl-9 pr-3 text-base outline-none focus:border-ember"
        />
      </div>

      <div className="space-y-5 px-4 pb-6 pt-4 sm:px-2">
        <section className="rounded-2xl border border-border bg-card/50 p-4">
          <h2 className="flex items-center gap-2 font-heading text-sm font-semibold">
            <ShieldCheck className="h-4 w-4 text-ember" strokeWidth={1.75} /> Les règles du bois
          </h2>
          <ul className="mt-3 space-y-2 text-sm leading-relaxed text-muted-foreground">
            {RULES.map((rule) => (
              <li key={rule} className="flex gap-2">
                <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-copper" />
                {rule}
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h2 className="mb-2 flex items-center gap-2 font-heading text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            <BookOpen className="h-4 w-4" strokeWidth={1.75} /> {entries.length} mot{entries.length === 1 ? "" : "s"}
          </h2>
          <dl className="grid gap-2 sm:grid-cols-2">
            {entries.map((entry) => (
              <div key={entry.term} className="rounded-xl border border-border bg-card/40 p-3">
                <dt className="font-heading text-sm font-semibold text-ember">{entry.term}</dt>
                <dd className="mt-1 text-sm text-muted-foreground">{entry.meaning}</dd>
                <dd className="mt-1 text-xs italic text-muted-foreground">« {entry.example} »</dd>
              </div>
            ))}
          </dl>
          {!entries.length ? (
            <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
              Ce mot n’est pas encore dans le dico.
            </p>
          ) : null}
        </section>
      </div>
    </div>
  );
}
