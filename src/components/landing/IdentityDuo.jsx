import { ArrowLeftRight, Flame, VenetianMask } from "lucide-react";

function IdentityCard({ tone, icon: Icon, kicker, handle, caption, note, badge }) {
  const isChill = tone === "chill";
  return (
    <div
      className={`relative overflow-hidden rounded-2xl border p-4 ${
        isChill ? "border-ember/35 bg-ember/[0.07]" : "border-mist/35 bg-mist/[0.06]"
      }`}
    >
      <div className="flex items-center justify-between">
        <span
          className={`font-heading text-[11px] font-semibold uppercase tracking-[0.18em] ${
            isChill ? "text-ember" : "text-mist"
          }`}
        >
          {kicker}
        </span>
        <span className="rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground">{badge}</span>
      </div>
      <div className="mt-4 flex items-center gap-3">
        <span
          className={`grid h-11 w-11 shrink-0 place-items-center rounded-full ${
            isChill ? "bg-ember text-primary-foreground" : "bg-mist text-background"
          }`}
        >
          <Icon className="h-5 w-5" strokeWidth={1.75} />
        </span>
        <div className="min-w-0">
          <p className="truncate font-heading text-lg font-semibold">{handle}</p>
          <p className="truncate text-sm text-muted-foreground">{caption}</p>
        </div>
      </div>
      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{note}</p>
    </div>
  );
}

export default function IdentityDuo() {
  return (
    <div className="rounded-[22px] border border-border bg-card/80 p-4 shadow-2xl shadow-black/40 backdrop-blur">
      <p className="mb-3 text-center text-[11px] uppercase tracking-[0.2em] text-muted-foreground">
        Un compte, deux identités
      </p>
      <div className="space-y-3">
        <IdentityCard
          tone="chill"
          icon={Flame}
          kicker="Chill"
          handle="@ton_nom"
          caption="Ton nom public"
          note="Tes amis te reconnaissent. Tu publies à visage découvert, quand tu le choisis."
          badge="stable"
        />
        <div className="flex items-center gap-3">
          <div className="hairline" />
          <span className="flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-secondary px-3 py-1 text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
            <ArrowLeftRight className="h-3 w-3" strokeWidth={1.75} />
            bascule
          </span>
          <div className="hairline" />
        </div>
        <IdentityCard
          tone="mesquin"
          icon={VenetianMask}
          kicker="Mesquin"
          handle="Bois_XXXXX"
          caption="Ton masque du jour"
          note="Nouveau pseudo à chaque connexion. Il protège ton nom, pas ta façon d'écrire."
          badge="par session"
        />
      </div>
    </div>
  );
}
