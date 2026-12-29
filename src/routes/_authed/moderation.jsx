import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { fr } from "date-fns/locale";
import { ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import AdminNotifications from "@/components/AdminNotifications";
import EmptyState from "@/components/EmptyState";
import { adminOverview, adminProfileAction, adminResolveReport, adminTrace } from "@/lib/fn/admin";
import { REPORT_REASONS } from "@/lib/constants";
import { useAuth } from "@/lib/AuthContext";

export const Route = createFileRoute("/_authed/moderation")({
  component: ModerationPage,
  head: () => ({ meta: [{ title: "Modération — LE BOIS" }] }),
});

const TARGET_LABEL = { box: "Boîte à bois", box_message: "Message de boîte", box_comment: "Commentaire de boîte" };
const REASON_LABEL = Object.fromEntries(REPORT_REASONS.map((item) => [item.value, item.label]));

function ModerationPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["admin"],
    queryFn: () => adminOverview({ data: {} }),
    enabled: isAdmin,
  });

  const resolve = useMutation({
    mutationFn: ({ reportId, action }) => adminResolveReport({ data: { reportId, action } }),
    onSuccess: () => {
      toast.success("Signalement traité.");
      queryClient.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (error) => toast.error(error?.message || "Action impossible."),
  });

  const trace = useMutation({
    mutationFn: ({ reportId, reason }) => adminTrace({ data: { reportId, reason } }),
    onSuccess: (result) =>
      window.alert(
        result?.found
          ? `Compte Chill lié : @${result.chill_handle}\n\nCette consultation est enregistrée dans le journal d’audit.`
          : "Aucun compte retrouvé pour ce contenu (consultation enregistrée).",
      ),
    onError: (error) => toast.error(error?.message || "Levée du masque refusée."),
  });

  const profileAction = useMutation({
    mutationFn: ({ handle, action }) => adminProfileAction({ data: { handle, action } }),
    onSuccess: () => {
      toast.success("Profil mis à jour.");
      queryClient.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (error) => toast.error(error?.message || "Action impossible."),
  });

  const askTrace = (reportId) => {
    const reason = window.prompt("Motif de la levée du masque (10 caractères minimum, consigné dans le journal d’audit) :");
    if (reason) trace.mutate({ reportId, reason });
  };

  if (!isAdmin) {
    return (
      <div className="px-4 py-10 text-center">
        <ShieldAlert className="mx-auto h-6 w-6 text-muted-foreground" strokeWidth={1.5} />
        <p className="mt-3 font-heading text-lg">Console réservée à la modération</p>
        <p className="mt-1 text-sm text-muted-foreground">Ton compte n’a pas les droits de modération.</p>
      </div>
    );
  }

  const stats = data?.stats;
  const reports = data?.reports || [];
  const resolved = data?.resolved || [];

  return (
    <div className="sm:px-2">
      <header className="px-4 pb-4 pt-5 sm:px-2">
        <p className="text-xs uppercase tracking-[0.22em] text-muted-foreground">Modération</p>
        <h1 className="mt-1 font-heading text-2xl font-bold">Tenir le bois</h1>
      </header>

      {isLoading ? (
        <div className="mx-4 h-40 animate-pulse rounded-2xl border border-border bg-card/40 sm:mx-2" />
      ) : (
        <div className="space-y-5 px-4 pb-6 sm:px-2">
          {stats ? (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {[
                { label: "Publications", value: stats.posts },
                { label: "Masquées", value: stats.hidden },
                { label: "Coins", value: stats.groups },
                { label: "Tribunaux", value: stats.tribunals },
                { label: "Profils", value: stats.profiles },
                { label: "Suspendus", value: stats.suspended },
              ].map((item) => (
                <div key={item.label} className="rounded-xl border border-border bg-card/40 p-3">
                  <p className="font-heading text-xl font-bold">{item.value}</p>
                  <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">{item.label}</p>
                </div>
              ))}
            </div>
          ) : null}

          <section>
            <h2 className="mb-2 font-heading text-sm font-semibold uppercase tracking-wider text-muted-foreground">
              Signalements ouverts · {reports.length}
            </h2>
            {reports.length ? (
              <ul className="space-y-2">
                {reports.map((report) => (
                  <li key={report.id} className="rounded-xl border border-border bg-card/40 p-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <span className="rounded-full border border-rose-400/40 bg-rose-400/10 px-2 py-0.5 text-rose-300">
                        {REASON_LABEL[report.reason] || report.reason}
                      </span>
                      <span className="uppercase tracking-wider">{TARGET_LABEL[report.target_type] || report.target_type}</span>
                      {report.priority > 1 ? (
                        <span className="rounded-full border border-amber-400/40 px-2 py-0.5 text-amber-300">
                          priorité haute
                        </span>
                      ) : null}
                      <span>{formatDistanceToNow(new Date(report.created_date), { addSuffix: true, locale: fr })}</span>
                    </div>
                    {report.target_label ? (
                      <p className="mt-2 line-clamp-3 text-sm leading-relaxed">{report.target_label}</p>
                    ) : null}
                    {report.details ? (
                      <p className="mt-1 text-xs text-muted-foreground">Motif détaillé : {report.details}</p>
                    ) : null}
                    <div className="mt-3 flex flex-wrap gap-2">
                      {[
                        { action: "dismiss", label: "Classer" },
                        { action: "remove", label: "Retirer" },
                        { action: "restore", label: "Restaurer" },
                        { action: "suspend", label: "Suspendre 7 j" },
                      ].map((item) => (
                        <button
                          key={item.action}
                          type="button"
                          disabled={resolve.isPending}
                          onClick={() => resolve.mutate({ reportId: report.id, action: item.action })}
                          className="h-8 rounded-lg border border-border px-3 text-xs font-medium text-muted-foreground disabled:opacity-50"
                        >
                          {item.label}
                        </button>
                      ))}
                      {report.priority >= 3 ? (
                        <button
                          type="button"
                          disabled={trace.isPending}
                          onClick={() => askTrace(report.id)}
                          className="h-8 rounded-lg border border-amber-400/40 px-3 text-xs font-medium text-amber-300 disabled:opacity-50"
                        >
                          Lever le masque
                        </button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState icon={ShieldAlert} title="Aucun signalement ouvert" description="Le bois est calme aujourd’hui." />
            )}
          </section>

          <AdminNotifications />

          {(data?.suspended || []).length ? (
            <section>
              <h2 className="mb-2 font-heading text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                Comptes suspendus ou bannis
              </h2>
              <ul className="space-y-2 text-sm">
                {data.suspended.map((item) => (
                  <li key={item.handle} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card/30 px-3 py-2">
                    <span className="truncate">@{item.handle} · {item.status === "banned" ? "banni" : "suspendu"}</span>
                    <button
                      type="button"
                      disabled={profileAction.isPending}
                      onClick={() => profileAction.mutate({ handle: item.handle, action: "unsuspend" })}
                      className="h-8 shrink-0 rounded-lg border border-border px-3 text-xs text-muted-foreground"
                    >
                      Rétablir
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {resolved.length ? (
            <section>
              <h2 className="mb-2 font-heading text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                Traités récemment
              </h2>
              <ul className="space-y-2 text-sm">
                {resolved.map((report) => (
                  <li key={report.id} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card/30 px-3 py-2">
                    <span className="truncate text-muted-foreground">
                      {REASON_LABEL[report.reason] || report.reason} · {TARGET_LABEL[report.target_type] || report.target_type}
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">{report.resolution || report.status}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}
