import { useEffect } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useAuth } from "@/lib/AuthContext";

// Une adresse inconnue n'affiche plus jamais d'erreur : on emmène directement le visiteur au bon endroit
// (le fil s'il est connecté, la page d'accueil sinon).
export function NotFound() {
  const navigate = useNavigate();
  const { isAuthenticated, isLoadingAuth } = useAuth();
  useEffect(() => {
    if (isLoadingAuth) return;
    navigate({ to: isAuthenticated ? "/bois" : "/", replace: true });
  }, [isLoadingAuth, isAuthenticated, navigate]);
  return <div className="min-h-[100dvh] bg-background" />;
}
