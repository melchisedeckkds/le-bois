import { createFileRoute } from "@tanstack/react-router";
import { BoisRegisterPage } from "@/components/auth/BoisRegisterPage";
import { RegisterPage } from "@/components/auth/RegisterPage";
import { BOIS_IDENTITY } from "@/lib/boisAuth";

export const Route = createFileRoute("/register")({
  component: BOIS_IDENTITY ? BoisRegisterPage : RegisterPage,
});
