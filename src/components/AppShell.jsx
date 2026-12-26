import { useEffect, useState } from "react";
import { Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Bell, Bookmark, Flame, HelpCircle, LogOut, Mailbox, Menu, Scale, Search, ShieldCheck, User, Users } from "lucide-react";
import BrandMark from "@/components/BrandMark";
import IdentitySheet from "@/components/IdentitySheet";
import InstallButton from "@/components/InstallButton";
import OfflineBanner from "@/components/OfflineBanner";
import PersonaAvatar from "@/components/PersonaAvatar";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { unreadCount } from "@/lib/fn/notifications";
import { unreadMessages } from "@/lib/fn/messages";
import PushCard from "@/components/PushCard";
import { detachPush, setAppBadge, syncPush } from "@/lib/push";
import { useLiveUpdates } from "@/lib/live";
import { useAuth } from "@/lib/AuthContext";
import { activeIdentity, applyTheme } from "@/lib/session";
import { useIdentity } from "@/lib/useIdentity";

const MAIN = [
  { to: "/bois", label: "Le Bois", icon: Flame },
  { to: "/coins", label: "Les Coins", icon: Users },
  { to: "/moi", label: "Moi", icon: User },
];

const MORE = [
  { to: "/tribunaux", label: "Tribunaux", icon: Scale },
  { to: "/boites", label: "Boîtes à bois", icon: Mailbox },
  { to: "/recherche", label: "Recherche", icon: Search },
  { to: "/notifications", label: "Notifications", icon: Bell },
  { to: "/moi/favoris", label: "Mes favoris", icon: Bookmark },
  { to: "/aide", label: "Aide & dico", icon: HelpCircle },
];

function isActive(pathname, to) {
  return pathname === to || pathname.startsWith(`${to}/`);
}

export default function AppShell() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const navigate = useNavigate();
  const { logout, user } = useAuth();
  const { profile, isLoading } = useIdentity();
  const [identityOpen, setIdentityOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const identity = activeIdentity(profile);
  const more =
    user?.role === "admin" ? [...MORE, { to: "/moderation", label: "Modération", icon: ShieldCheck }] : MORE;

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

  const signOut = async () => {
    await detachPush();
    await logout();
  };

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
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              aria-label="Menu"
              className="grid h-10 w-10 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground lg:hidden"
            >
              <Menu className="h-5 w-5" strokeWidth={1.75} />
            </button>
            <Link
              to="/recherche"
              aria-label="Rechercher"
              className="grid h-10 w-10 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            >
              <Search className="h-5 w-5" strokeWidth={1.75} />
            </Link>
            <Link
              to="/notifications"
              aria-label="Notifications"
              className="relative grid h-10 w-10 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            >
              <Bell className="h-5 w-5" strokeWidth={1.75} />
              {unread > 0 ? (
                <span className="absolute right-1.5 top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-ember px-1 text-[10px] font-semibold text-primary-foreground">
                  {unread > 9 ? "9+" : unread}
                </span>
              ) : null}
            </Link>
            <button
              type="button"
              onClick={() => setIdentityOpen(true)}
              className={`flex h-10 items-center gap-2 rounded-full border px-2 pr-3 transition-colors ${
                identity.kind === "mesquin" ? "border-mist/50 bg-mist/10" : "border-ember/50 bg-ember/10"
              }`}
            >
              <PersonaAvatar identity={identity} size="sm" />
              <span className="max-w-[110px] truncate text-xs font-medium">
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
              className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                isActive(pathname, item.to)
                  ? "bg-secondary text-foreground"
                  : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
              }`}
            >
              <item.icon className="h-4 w-4" strokeWidth={1.75} />
              {item.label}
              {item.to === "/coins" && unreadMsgs > 0 ? (
                <span className="ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-ember px-1.5 text-[11px] font-semibold text-primary-foreground">
                  {unreadMsgs > 99 ? "99+" : unreadMsgs}
                </span>
              ) : null}
            </Link>
          ))}
          <div className="my-3 hairline" />
          {more.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors ${
                isActive(pathname, item.to)
                  ? "bg-secondary text-foreground"
                  : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
              }`}
            >
              <item.icon className="h-4 w-4" strokeWidth={1.75} />
              {item.label}
            </Link>
          ))}
          <InstallButton />
          <button
            type="button"
            onClick={signOut}
            className="mt-4 flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-secondary/60 hover:text-foreground"
          >
            <LogOut className="h-4 w-4" strokeWidth={1.75} />
            Se déconnecter
          </button>
        </aside>

        <main className="min-w-0 flex-1 pb-24 lg:pb-12">
          <Outlet />
        </main>
      </div>

      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 backdrop-blur lg:hidden">
        <div className="mx-auto grid max-w-md grid-cols-3">
          {MAIN.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={`flex flex-col items-center gap-1 py-2.5 text-[11px] ${
                isActive(pathname, item.to) ? "text-ember" : "text-muted-foreground"
              }`}
            >
              <span className="relative">
                <item.icon className="h-5 w-5" strokeWidth={1.75} />
                {item.to === "/coins" && unreadMsgs > 0 ? (
                  <span className="absolute -right-3 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-ember px-1 text-[10px] font-semibold text-primary-foreground">
                    {unreadMsgs > 99 ? "99+" : unreadMsgs}
                  </span>
                ) : null}
              </span>
              {item.label}
            </Link>
          ))}
        </div>
      </nav>

      <IdentitySheet open={identityOpen} onOpenChange={setIdentityOpen} />

      <Drawer open={moreOpen} onOpenChange={setMoreOpen}>
        <DrawerContent className="px-4 pb-6">
          <DrawerHeader className="px-0 text-left">
            <DrawerTitle className="font-heading text-lg">Menu</DrawerTitle>
          </DrawerHeader>
          <div data-vaul-no-drag className="max-h-[70dvh] space-y-1 overflow-y-auto overscroll-contain">
            {more.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMoreOpen(false)}
                className="flex items-center gap-3 rounded-lg px-2 py-3 text-sm text-foreground hover:bg-secondary"
              >
                <item.icon className="h-4 w-4" strokeWidth={1.75} />
                {item.label}
              </Link>
            ))}
            <InstallButton onDone={() => setMoreOpen(false)} />
            <button
              type="button"
              onClick={signOut}
              className="flex w-full items-center gap-3 rounded-lg px-2 py-3 text-sm text-muted-foreground hover:bg-secondary"
            >
              <LogOut className="h-4 w-4" strokeWidth={1.75} />
              Se déconnecter
            </button>
          </div>
        </DrawerContent>
      </Drawer>
    </div>
  );
}
