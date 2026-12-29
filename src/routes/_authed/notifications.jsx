import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { fr } from "date-fns/locale";
import { AtSign, Bell, Flame, Mailbox, MailPlus, Megaphone, MessageSquare, Scale, Settings, ShieldAlert, Sparkles, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import Rendezvous from "@/components/Rendezvous";
import EmptyState from "@/components/EmptyState";
import PushCard from "@/components/PushCard";
import { deleteNotification, listNotifications, markRead, saveNotifSettings } from "@/lib/fn/notifications";

export const Route = createFileRoute("/_authed/notifications")({
  component: NotificationsPage,
  head: () => ({ meta: [{ title: "Notifications — LE BOIS" }] }),
});

const ICONS = {
  comment: MessageSquare,
  reply: MessageSquare,
  reaction: Flame,
  sanction: ShieldAlert,
  welcome: Sparkles,
  mention: AtSign,
  mention_msg: AtSign,
  dm: MailPlus,
  dm_accepted: MailPlus,
  join_request: Users,
  join_accepted: Users,
  join_rejected: Users,
  group_removed: Users,
  box_message: Mailbox,
  box_comment: MessageSquare,
  box_reply: MessageSquare,
  box_reaction: Flame,
  box_owner_reply: Mailbox,
  box_moderation: ShieldAlert,
  box_invite: Mailbox,
  tribunal: Scale,
  discover: Flame,
  news: Megaphone,
  return: Sparkles,
};

// réglage coupé par « Ne plus recevoir ce type »
const PREF_OF = { dm: "push_dm", replies: "push_replies", reactions: "push_reactions", boxes: "push_boxes", groups: "push_groups", discover: "push_discover", return: "push_return", news: "push_news" };

function NotificationsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["notifications", "list"],
    queryFn: () => listNotifications(),
  });
  const rows = data?.items || [];
  const otherMask = data?.mode === "mesquin" ? "Chill" : "Mesquin";

  const remove = useMutation({
    mutationFn: (id) => deleteNotification({ data: { id } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications"] }),
    onError: (error) => toast.error(error?.message || "Suppression impossible."),
  });

  const mute = useMutation({
    mutationFn: (key) => saveNotifSettings({ data: { [key]: false } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notif-settings"] });
      toast.success("Ce type ne sonnera plus sur ton téléphone. Tu peux le réactiver dans les réglages.");
    },
    onError: (error) => toast.error(error?.message || "Réglage non enregistré."),
  });

  const markAll = useMutation({
    mutationFn: () => markRead({ data: {} }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications"] }),
  });

  const open = async (row) => {
    if (!row.read) {
      await markRead({ data: { id: row.id } });
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
    }
    if (row.link) navigate({ to: row.link });
  };

  const unread = rows.filter((row) => !row.read).length;

  return (
    <div className="sm:px-2">
      <header className="flex items-start justify-between gap-3 px-4 pb-4 pt-5 sm:px-2">
        <div>
          <p className="text-xs uppercase tracking-[0.22em] text-muted-foreground">Notifications</p>
          <h1 className="mt-1 font-heading text-2xl font-bold">Ce qui t’attend</h1>
        </div>
        <div className="flex shrink-0 gap-2">
        {unread > 0 ? (
          <button
            type="button"
            onClick={() => markAll.mutate()}
            disabled={markAll.isPending}
            className="shrink-0 rounded-lg border border-border px-3 py-2 text-xs font-medium text-muted-foreground disabled:opacity-50"
          >
            Tout lire
          </button>
        ) : null}
          <Link to="/moi/notifications" aria-label="Réglages des notifications" className="grid h-9 w-9 place-items-center rounded-lg border border-border text-muted-foreground">
            <Settings className="h-4 w-4" />
          </Link>
        </div>
      </header>

      <div className="px-4 pb-6 sm:px-2">
        <PushCard className="mb-4" />
        {data?.other > 0 ? (
          <p className="mb-3 rounded-xl border border-border bg-card/40 px-3 py-2 text-xs text-muted-foreground">
            {data.other} non lue{data.other > 1 ? "s" : ""} sous ton identité {otherMask}. Change de masque pour les voir.
          </p>
        ) : null}
        <Rendezvous />
        {isLoading ? (
          <div className="space-y-2">
            {[0, 1, 2, 3].map((row) => (
              <div key={row} className="h-16 animate-pulse rounded-xl border border-border bg-card/40" />
            ))}
          </div>
        ) : rows.length ? (
          <ul className="space-y-2">
            {rows.map((row) => {
              const Icon = ICONS[row.type] || Bell;
              return (
                <li key={row.id}>
                  <button
                    type="button"
                    onClick={() => open(row)}
                    className={`flex w-full items-start gap-3 rounded-xl border px-3 py-3 text-left transition-colors ${
                      row.read ? "border-border bg-card/30" : "border-ember/40 bg-ember/5"
                    }`}
                  >
                    <span
                      className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${
                        row.persona_kind === "mesquin"
                          ? "bg-mist/15 text-mist"
                          : row.persona_kind === "chill"
                            ? "bg-ember/15 text-ember"
                            : "bg-secondary text-muted-foreground"
                      }`}
                    >
                      <Icon className="h-4 w-4" strokeWidth={1.75} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm leading-relaxed">{row.text}</span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        {formatDistanceToNow(new Date(row.created_date), { addSuffix: true, locale: fr })}
                      </span>
                    </span>
                    {!row.read ? <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-ember" /> : null}
                  </button>
                  <div className="flex justify-end gap-1">
                    {PREF_OF[row.category] ? (
                      <button type="button" onClick={() => mute.mutate(PREF_OF[row.category])} className="min-h-8 px-2 text-xs text-muted-foreground">
                        Ne plus recevoir ce type
                      </button>
                    ) : null}
                    <button type="button" aria-label="Supprimer la notification" onClick={() => remove.mutate(row.id)} className="grid h-8 w-8 place-items-center rounded-lg text-muted-foreground">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState
            icon={Bell}
            title="Rien pour l’instant"
            description="Les réponses, réactions et nouvelles de la modération arriveront ici."
          />
        )}
      </div>
    </div>
  );
}
