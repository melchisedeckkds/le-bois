import { Outlet, createFileRoute } from "@tanstack/react-router";
import { AuthGateError, requireSignedIn } from "@/components/auth/AuthGate";

export const Route = createFileRoute("/_onboarding")({
  beforeLoad: requireSignedIn,
  errorComponent: AuthGateError,
  component: OnboardingLayout,
});

function OnboardingLayout() {
  return <Outlet />;
}
