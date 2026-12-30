import { createFileRoute } from "@tanstack/react-router";
import { ForgotPasswordPage } from "@/components/auth/ForgotPasswordPage";
import { RecoverPage } from "@/components/auth/RecoverPage";
import { BOIS_IDENTITY } from "@/lib/boisAuth";

export const Route = createFileRoute("/forgot-password")({
  component: BOIS_IDENTITY ? RecoverPage : ForgotPasswordPage,
});
