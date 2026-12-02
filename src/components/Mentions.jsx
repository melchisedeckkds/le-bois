/** Badges et rendu des tags @ : « Bûcheron » = celui qui tague, « Bûche » = la personne taguée (Chill uniquement). */

export function BucheronBadge() {
  return (
    <span
      title="Ce bois tague quelqu’un"
      className="rounded-full border border-ember/50 bg-ember/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-ember"
    >
      Bûcheron
    </span>
  );
}

export function BucheBadge({ title = "Personne taguée dans ce bois" }) {
  return (
    <span
      title={title}
      className="rounded-full border border-amber-400/50 bg-amber-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-300"
    >
      Bûche
    </span>
  );
}

/** Met en valeur les @pseudo réellement tagués (les autres @ restent du simple texte). */
export function renderWithMentions(text, mentions = []) {
  if (!text || !mentions.length) return text;
  const re = new RegExp(`(@(?:${mentions.join("|")})(?![a-z0-9_]))`, "gi");
  return text.split(re).map((part, index) =>
    index % 2 === 1 ? (
      <span key={index} className="font-semibold text-amber-300">
        {part}
      </span>
    ) : (
      part
    ),
  );
}
