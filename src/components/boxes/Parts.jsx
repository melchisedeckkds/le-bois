import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Flame, VenetianMask } from "lucide-react";
import { toast } from "sonner";
import BrandMark from "@/components/BrandMark";
import PersonaAvatar from "@/components/PersonaAvatar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useAuth } from "@/lib/AuthContext";
import { REACTIONS } from "@/lib/constants";
import { switchIdentity } from "@/lib/fn/identity";
import { useIdentity } from "@/lib/useIdentity";

export const primaryButton =
  "inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-ember px-4 font-heading text-sm font-semibold text-primary-foreground disabled:opacity-60";
export const ghostButton =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-border px-3 text-xs text-muted-foreground hover:bg-secondary disabled:opacity-60";
export const inputClass = "w-full rounded-lg border border-border bg-background p-3 text-sm outline-none focus:border-ember";

export const Skeleton = () => (
  <div className="space-y-3" aria-busy="true" aria-label="Chargement">
    {[0, 1, 2].map((i) => (
      <div key={i} className="h-24 animate-pulse rounded-2xl border border-border bg-card/40" />
    ))}
  </div>
);

export function ErrorState({ error, onRetry }) {
  return (
    <div className="rounded-2xl border border-border bg-card/50 p-6 text-center">
      <p className="text-sm">{error?.message || "Une erreur est survenue."}</p>
      {onRetry ? (
        <button type="button" onClick={onRetry} className={`${ghostButton} mt-4`}>
          Réessayer
        </button>
      ) : null}
    </div>
  );
}

export const ConcerneBadge = () => (
  <span className="rounded-full bg-ember px-2 py-0.5 text-xs font-bold uppercase tracking-wider text-primary-foreground">
    Le concerné
  </span>
);

/** Page publique (hors application) : visiteurs, invités et comptes connectés. */
export function PublicShell({ children }) {
  const { isAuthenticated } = useAuth();
  return (
    <div className="min-h-[100dvh] bg-background">
      <header className="sticky top-0 z-30 border-b border-border bg-background/90 pt-[env(safe-area-inset-top,0px)] backdrop-blur">
        <div className="mx-auto flex h-14 max-w-2xl items-center justify-between px-4">
          <Link to={isAuthenticated ? "/bois" : "/"}>
            <BrandMark size="sm" />
          </Link>
          {isAuthenticated ? (
            <Link to="/bois" className={ghostButton}>
              Retour au bois
            </Link>
          ) : (
            <Link to="/login" className={ghostButton}>
              Se connecter
            </Link>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-4 pb-16 pt-5">{children}</main>
    </div>
  );
}

/** Gestion réservée au profil Chill : propose la bascule, explicitement. (Le serveur vérifie aussi.) */
export function ChillGate({ children }) {
  const { profile, isLoading, refresh } = useIdentity();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  if (isLoading || !profile) return <Skeleton />;
  if (profile.identity_mode !== "mesquin") return children;
  const toChill = async () => {
    setBusy(true);
    try {
      await switchIdentity({ data: { mode: "chill" } });
      await refresh();
      queryClient.invalidateQueries({ queryKey: ["box"] });
      toast.success("Tu parles en Chill.");
    } catch (error) {
      toast.error(error?.message || "Changement impossible.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="rounded-2xl border border-mist/40 bg-mist/5 p-6 text-center">
      <VenetianMask className="mx-auto h-7 w-7 text-mist" strokeWidth={1.5} />
      <h2 className="mt-3 font-heading text-lg font-semibold">Les boîtes se gèrent en Chill</h2>
      <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">
        En Mesquin, tu peux écrire et discuter dans les boîtes des autres, pas créer ni administrer une boîte.
      </p>
      <button type="button" onClick={toChill} disabled={busy} className={`${primaryButton} mt-4`}>
        <Flame className="h-4 w-4" /> Passer en Chill
      </button>
    </div>
  );
}

export function ReactionButton({ total, mine, onReact, disabled }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          aria-label="Réagir"
          className={`flex h-11 items-center gap-1.5 rounded-lg px-2 text-sm hover:bg-secondary disabled:opacity-60 ${mine ? "text-ember" : "text-muted-foreground"}`}
        >
          <Flame className="h-4 w-4" strokeWidth={1.75} />
          {total > 0 ? total : "Réagir"}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-56 p-1.5" align="start">
        <div className="grid grid-cols-2 gap-1">
          {REACTIONS.map((item) => (
            <button
              key={item.type}
              type="button"
              onClick={() => {
                setOpen(false);
                onReact(item.type);
              }}
              className={`rounded-md px-2 py-1.5 text-left text-xs hover:bg-secondary ${mine === item.type ? "bg-secondary text-ember" : "text-muted-foreground"}`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function Author({ comment }) {
  const owner = comment.author_type === "owner";
  const identity = {
    kind: owner ? "chill" : "mesquin",
    name: owner ? comment.author_name : comment.author_handle,
    handle: comment.author_handle,
    avatar: comment.author_avatar,
  };
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-2">
      <PersonaAvatar identity={identity} size="sm" />
      <span className="truncate font-heading text-sm font-semibold">{comment.author_name}</span>
      <span className="truncate text-xs text-muted-foreground">{owner ? `@${comment.author_handle}` : comment.author_handle}</span>
      {owner ? <ConcerneBadge /> : null}
    </span>
  );
}
