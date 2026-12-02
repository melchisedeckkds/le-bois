import { Link } from "@tanstack/react-router";
import { MessageSquare, Scale, Vote } from "lucide-react";

const STATUS = {
  open: { label: "Ouvert", style: "border-emerald-400/40 bg-emerald-400/10 text-emerald-300" },
  voting: { label: "Vote", style: "border-amber-400/40 bg-amber-400/10 text-amber-300" },
  closed: { label: "Clos", style: "border-border bg-secondary text-muted-foreground" },
  removed: { label: "Retiré", style: "border-rose-400/40 bg-rose-400/10 text-rose-300" },
};

export default function TribunalCard({ tribunal }) {
  const status = STATUS[tribunal.status] || STATUS.open;

  return (
    <Link
      to="/tribunaux/$tribunalId"
      params={{ tribunalId: tribunal.id }}
      className="block rounded-2xl border border-border bg-card/50 p-4 transition-colors hover:border-copper/50"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">Tribunal</p>
          <h3 className="mt-0.5 font-heading text-base font-semibold leading-snug">{tribunal.title}</h3>
        </div>
        <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-wider ${status.style}`}>
          {status.label}
        </span>
      </div>

      <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{tribunal.question}</p>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
        <span className="rounded-full border border-sky-400/40 bg-sky-400/10 px-2 py-0.5 text-sky-300">
          {tribunal.side_a}
        </span>
        <Scale className="h-3 w-3 text-muted-foreground" strokeWidth={1.75} />
        <span className="rounded-full border border-pink-400/40 bg-pink-400/10 px-2 py-0.5 text-pink-300">
          {tribunal.side_b}
        </span>
      </div>

      <div className="mt-3 flex items-center gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <MessageSquare className="h-3.5 w-3.5" strokeWidth={1.75} /> {tribunal.argument_count || 0} plaidoirie
          {(tribunal.argument_count || 0) === 1 ? "" : "s"}
        </span>
        <span className="flex items-center gap-1.5">
          <Vote className="h-3.5 w-3.5" strokeWidth={1.75} /> {tribunal.vote_count || 0} vote
          {(tribunal.vote_count || 0) === 1 ? "" : "s"}
        </span>
      </div>
    </Link>
  );
}
