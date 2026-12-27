import { Link } from "@tanstack/react-router";
import { format, isToday, isYesterday } from "date-fns";
import { fr } from "date-fns/locale";
import { BellOff, Lock, ShieldCheck, Users } from "lucide-react";

/** Heure du jour, « Hier » ou date courte (comme la liste des discussions WhatsApp). */
export function shortTime(value) {
  const d = new Date(value);
  if (isToday(d)) return format(d, "HH:mm");
  if (isYesterday(d)) return "Hier";
  return format(d, "dd/MM/yy", { locale: fr });
}

/** Pastille du nombre de messages non lus (grise si la discussion est en sourdine). */
export function UnreadPill({ count, muted = false }) {
  return (
    <span
      className={`grid h-5 min-w-5 shrink-0 place-items-center rounded-full px-1.5 text-xs font-semibold ${
        muted ? "bg-muted-foreground/40 text-background" : "bg-ember text-primary-foreground"
      }`}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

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
          <p className="mt-0.5 text-xs uppercase tracking-[0.16em] text-muted-foreground">
            {group.category || "Campus"}
          </p>
        </div>
        <span className={`shrink-0 rounded-full border px-2 py-0.5 text-xs uppercase tracking-wider ${access.style}`}>
          {access.label}
        </span>
      </div>

      {group.membership === "active" && group.last_preview ? (
        <p className={`mt-2 flex items-center gap-1.5 truncate text-sm ${group.unread ? "font-semibold text-foreground" : "text-muted-foreground"}`}>
          {group.muted ? <BellOff className="h-3.5 w-3.5 shrink-0" /> : null}
          <span className="truncate">{group.last_preview}</span>
          {group.last_at ? <span className="ml-auto shrink-0 text-xs font-normal text-muted-foreground">{shortTime(group.last_at)}</span> : null}
        </p>
      ) : group.description ? (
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
          <span className="flex items-center gap-2">
            {group.unread ? <UnreadPill count={group.unread} muted={group.muted} /> : null}
            <Link
              to="/coins/$groupId"
              params={{ groupId: group.id }}
              className="h-11 rounded-lg bg-ember px-3 text-xs font-semibold leading-[2.75rem] text-primary-foreground"
            >
              Ouvrir
            </Link>
          </span>
        ) : pending ? (
          <span className="text-xs text-amber-300">Demande envoyée</span>
        ) : onJoin ? (
          <button
            type="button"
            disabled={joining}
            onClick={() => onJoin(group)}
            className="h-11 rounded-lg border border-border px-3 text-xs font-semibold disabled:opacity-50"
          >
            {group.access === "public" ? "Rejoindre ce Coin" : "Demander à entrer"}
          </button>
        ) : (
          <Link
            to="/coins/$groupId"
            params={{ groupId: group.id }}
            className="h-11 rounded-lg border border-border px-3 text-xs font-semibold leading-[2.75rem]"
          >
            Voir
          </Link>
        )}
      </div>
    </article>
  );
}
