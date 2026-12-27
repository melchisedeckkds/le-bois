import { Toaster as Sonner } from "sonner";

const Toaster = (props) => (
  <Sonner
    theme="system"
    // En haut : les confirmations ne doivent jamais recouvrir la barre de navigation.
    position="top-center"
    offset={72}
    mobileOffset={{ top: 72 }}
    duration={3000}
    className="toaster group"
    toastOptions={{
      classNames: {
        toast:
          "group toast group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:shadow-lg",
        description: "group-[.toast]:text-muted-foreground",
        actionButton: "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
        cancelButton: "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
      },
    }}
    {...props}
  />
);

export { Toaster };
