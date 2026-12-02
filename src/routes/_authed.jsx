import { createFileRoute } from "@tanstack/react-router";
import { AuthGateError, requireSignedIn } from "@/components/auth/AuthGate";
import AppShell from "@/components/AppShell";

export const Route = createFileRoute("/_authed")({
  beforeLoad: requireSignedIn,
  errorComponent: AuthGateError,
  component: AppShell,
});
