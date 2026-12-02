import { Link } from "@tanstack/react-router";
import { Lock, ShieldCheck, Users } from "lucide-react";

const ACCESS = {
  public: { label: "Public", style: "border-emerald-400/40 bg-emerald-400/10 text-emerald-300" },
  restricted: { label: "Sur demande", style: "border-amber-400/40 bg-amber-400/10 text-amber-300" },
  private: { label: "Privé", style: "border-rose-400/40 bg-rose-400/10 text-rose-300" },
  channel: { label: "Canal", style: "border-sky-400/40 bg-sky-400/10 text-sky-300" },
};

export default function GroupCard({ group, onJoin, joining = false }) {
  const access = ACCESS[group.access] || ACCESS.public;
  const members = group.member_count || 1;
  const pending = group.membership === "pending";

  return (
    <article className="rounded-2xl border border-border bg-card/50 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate font-heading text-sm font-semibold">{group.name}</h3>
          <p className="mt-0.5 text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
            {group.category || "Campus"}
          </p>
        </div>
        <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-wider ${access.style}`}>
          {access.label}
        </span>
      </div>

      {group.description ? (
        <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-muted-foreground">{group.description}</p>
      ) : null}

      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {group.access === "private" ? (
            <Lock className="h-3.5 w-3.5" strokeWidth={1.75} />
          ) : group.access === "restricted" ? (
            <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
          ) : (
            <Users className="h-3.5 w-3.5" strokeWidth={1.75} />
          )}
          {members} membre{members === 1 ? "" : "s"}
        </span>

        {group.membership === "active" ? (
          <Link
            to="/coins/$groupId"
            params={{ groupId: group.id }}
            className="h-9 rounded-lg bg-ember px-3 text-xs font-semibold leading-9 text-primary-foreground"
          >
            Entrer
          </Link>
        ) : pending ? (
          <span className="text-xs text-amber-300">Demande envoyée</span>
        ) : onJoin ? (
          <button
            type="button"
            disabled={joining}
            onClick={() => onJoin(group)}
            className="h-9 rounded-lg border border-border px-3 text-xs font-semibold disabled:opacity-50"
          >
            {group.access === "public" ? "Rejoindre" : "Demander"}
          </button>
        ) : (
          <Link
            to="/coins/$groupId"
            params={{ groupId: group.id }}
            className="h-9 rounded-lg border border-border px-3 text-xs font-semibold leading-9"
          >
            Voir
          </Link>
        )}
      </div>
    </article>
  );
}
