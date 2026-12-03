import { HeadContent, Outlet, createRootRouteWithContext } from "@tanstack/react-router";
import { DefaultCatchBoundary } from "@/components/DefaultCatchBoundary";
import { NotFound } from "@/components/NotFound";
import InstallDialog from "@/components/InstallDialog";
import { Toaster } from "@/components/ui/sonner";

export const Route = createRootRouteWithContext()({
  errorComponent: DefaultCatchBoundary,
  notFoundComponent: () => <NotFound />,
  component: () => (
    <>
      <HeadContent />
      <Outlet />
      <InstallDialog />
      <Toaster />
    </>
  ),
});
