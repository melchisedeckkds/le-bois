import { createFileRoute } from "@tanstack/react-router";
import { MfaChallenge } from "@/components/auth/MfaChallenge";

export const Route = createFileRoute("/mfa")({
  component: () => <MfaChallenge returnTo="/bois" />,
});
