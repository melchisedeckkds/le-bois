import { useEffect, useState } from "react";
import PublishCenter from "@/components/publish/PublishCenter";
import { openCompose } from "@/lib/compose";
import { Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Bell, Compass, Home, MessageCircle, Plus, Search, User } from "lucide-react";
import BrandMark from "@/components/BrandMark";
import IdentitySheet from "@/components/IdentitySheet";
import OfflineBanner from "@/components/OfflineBanner";
import PersonaAvatar from "@/components/PersonaAvatar";
import { unreadCount } from "@/lib/fn/notifications";
import { unreadMessages } from "@/lib/fn/messages";
import PushCard from "@/components/PushCard";
import { setAppBadge, syncPush } from "@/lib/push";
import { useLiveUpdates } from "@/lib/live";
import { activeIdentity, applyTheme } from "@/lib/session";
import { useIdentity } from "@/lib/useIdentity";

const MAIN = [
  { to: "/bois", label: "Accueil", icon: Home, match: ["/bois"] },
  { to: "/decouvrir", label: "Découvrir", icon: Compass, match: ["/decouvrir", "/coins", "/tribunaux", "/boites", "/recherche"] },
  { to: "/messages", label: "Messages", icon: MessageCircle, match: ["/messages", "/coins/messages"] },
  { to: "/moi", label: "Moi", icon: User, match: ["/moi"] },
];

const under = (pathname, base) => pathname === base || pathname.startsWith(`${base}/`);

function isActive(pathname, item) {
  // une conversation privée vit sous /coins/messages : elle appartient à « Messages », pas à « Découvrir »
  if (item.to === "/decouvrir" && under(pathname, "/coins/messages")) return false;
  return item.match.some((base) => under(pathname, base));
}

function Badge({ count, className = "" }) {
  if (!count) return null;
  return (
    <span className={`grid h-5 min-w-5 place-items-center rounded-full bg-ember px-1 text-xs font-semibold text-primary-foreground ${className}`}>
      {count > 99 ? "99+" : count}
    </span>
  );
}

export default function AppShell() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const navigate = useNavigate();
  const { profile, isLoading } = useIdentity();
  const [identityOpen, setIdentityOpen] = useState(false);
  const identity = activeIdentity(profile);

  useEffect(() => {
    applyTheme(profile?.theme || "dark");
  }, [profile?.theme]);

  useEffect(() => {
    if (!isLoading && !profile) navigate({ to: "/onboarding", replace: true });
  }, [isLoading, profile, navigate]);

  useLiveUpdates(!!profile);

  const { data: unread = 0 } = useQuery({
    queryKey: ["notifications", "unread"],
    queryFn: async () => (await unreadCount())?.count ?? 0,
    refetchInterval: 60000,
    enabled: !!profile,
  });

  const { data: unreadMsgs = 0 } = useQuery({
    queryKey: ["unread-messages"],
    queryFn: async () => (await unreadMessages())?.count ?? 0,
    refetchInterval: 45000,
    enabled: !!profile,
  });

  // Pastille sur l'icône de l'application = notifications + messages non lus
  useEffect(() => {
    setAppBadge((unread || 0) + (unreadMsgs || 0));
  }, [unread, unreadMsgs]);

  // Appareil déjà autorisé : on le réenregistre à chaque ouverture ; un clic sur une notification ouvre la bonne page
  useEffect(() => {
    if (!profile) return undefined;
    syncPush();
    const onMessage = (event) => {
      if (event.data?.type === "open-url" && typeof event.data.url === "string" && event.data.url.startsWith("/")) {
        navigate({ to: event.data.url });
      }
    };
    navigator.serviceWorker?.addEventListener("message", onMessage);
    return () => navigator.serviceWorker?.removeEventListener("message", onMessage);
  }, [profile, navigate]);

  return (
    <div className="min-h-[100dvh] bg-background">
      <header className="sticky top-0 z-30 border-b border-border bg-background/90 pt-[env(safe-area-inset-top,0px)] backdrop-blur">
        <OfflineBanner />
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center gap-3 px-4">
          <Link to="/bois" className="lg:hidden">
            <BrandMark size="sm" />
          </Link>
          <div className="hidden flex-1 lg:block" />
          <div className="flex flex-1 items-center justify-end gap-1.5">
            <Link
              to="/recherche"
              aria-label="Rechercher"
              className="grid h-11 w-11 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            >
              <Search className="h-5 w-5" strokeWidth={1.75} />
            </Link>
            <Link
              to="/notifications"
              aria-label="Notifications"
              className="relative grid h-11 w-11 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            >
              <Bell className="h-5 w-5" strokeWidth={1.75} />
              <Badge count={unread} className="absolute right-0 top-0" />
            </Link>
            <button
              type="button"
              onClick={() => setIdentityOpen(true)}
              aria-label={`Identité active : ${identity.kind === "mesquin" ? "Mesquin, anonyme" : "Chill"}. Changer`}
              className={`flex h-11 items-center gap-2 rounded-full border px-2 transition-colors min-[360px]:pr-3 ${
                identity.kind === "mesquin" ? "border-mist/50 bg-mist/10" : "border-ember/50 bg-ember/10"
              }`}
            >
              <PersonaAvatar identity={identity} size="sm" />
              <span className="hidden max-w-[110px] truncate text-xs font-medium min-[360px]:inline">
                {identity.kind === "mesquin" ? identity.handle : `@${identity.handle}`}
              </span>
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-6xl gap-6 px-0 sm:px-4">
        <aside className="hidden w-56 shrink-0 flex-col gap-1 py-6 lg:flex">
          <Link to="/bois" className="mb-4 px-2">
            <BrandMark />
          </Link>
          {MAIN.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              aria-current={isActive(pathname, item) ? "page" : undefined}
              className={`flex min-h-11 items-center gap-3 rounded-lg px-3 text-base font-medium transition-colors ${
                isActive(pathname, item) ? "bg-secondary text-foreground" : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
              }`}
            >
              <item.icon className="h-5 w-5" strokeWidth={1.75} />
              {item.label}
              {item.to === "/messages" ? <Badge count={unreadMsgs} className="ml-auto" /> : null}
            </Link>
          ))}
          <button
            type="button"
            onClick={() => openCompose()}
            className="mt-4 flex h-12 items-center justify-center gap-2 rounded-xl bg-ember font-heading text-base font-semibold text-primary-foreground"
          >
            <Plus className="h-5 w-5" /> Publier
          </button>
        </aside>

        <main className="min-w-0 flex-1 pb-28 lg:pb-12">
          <div className="mx-auto w-full max-w-2xl">
            <Outlet />
          </div>
        </main>
      </div>

      <nav aria-label="Navigation principale" className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 backdrop-blur lg:hidden">
        <div className="mx-auto grid max-w-md grid-cols-5">
          {[...MAIN.slice(0, 2), null, ...MAIN.slice(2)].map((item) =>
            item ? (
              <Link
                key={item.to}
                to={item.to}
                aria-current={isActive(pathname, item) ? "page" : undefined}
                className={`flex min-h-14 flex-col items-center justify-center gap-1 text-xs ${isActive(pathname, item) ? "text-ember" : "text-muted-foreground"}`}
              >
                <span className="relative">
                  <item.icon className="h-6 w-6" strokeWidth={1.75} />
                  {item.to === "/messages" ? <Badge count={unreadMsgs} className="absolute -right-3 -top-2" /> : null}
                </span>
                {item.label}
              </Link>
            ) : (
              <button
                key="publier"
                type="button"
                onClick={() => openCompose()}
                className="flex min-h-14 flex-col items-center justify-center gap-1 text-xs font-semibold text-foreground"
              >
                <span className="-mt-5 grid h-12 w-12 place-items-center rounded-full bg-ember text-primary-foreground">
                  <Plus className="h-6 w-6" strokeWidth={2.25} />
                </span>
                Publier
              </button>
            ),
          )}
        </div>
      </nav>

      <IdentitySheet open={identityOpen} onOpenChange={setIdentityOpen} />
      <PublishCenter />
    </div>
  );
}
