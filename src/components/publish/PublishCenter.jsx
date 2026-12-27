import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { HelpCircle, Mailbox, MessageCircleWarning, PenLine, Scale, Users, VenetianMask, Vote } from "lucide-react";
import Composer from "@/components/Composer";
import CreateGroupDialog from "@/components/CreateGroupDialog";
import CreateTribunalDialog from "@/components/tribunaux/CreateTribunalDialog";
import ResponsiveSheet from "@/components/ui/responsive-sheet";
import { onCompose } from "@/lib/compose";

const CHOICES = [
  { id: "discussion", icon: PenLine, title: "Publier", hint: "Texte ou photos" },
  { id: "confession", icon: VenetianMask, title: "Confesser", hint: "Sous ton masque, sans ton nom" },
  { id: "question", icon: HelpCircle, title: "Demander", hint: "Pose une question au bois" },
  { id: "poll", icon: Vote, title: "Sonder", hint: "Fais voter : 2 à 6 réponses" },
  { id: "ragot", icon: MessageCircleWarning, title: "Ragot", hint: "Rumeur marquée « non vérifiée »" },
  { id: "tribunal", icon: Scale, title: "Débattre", hint: "Deux camps, un vote anonyme" },
  { id: "coin", icon: Users, title: "Créer un Coin", hint: "Ton propre groupe" },
  { id: "boite", icon: Mailbox, title: "Ma Boîte à Bois", hint: "Reçois des messages anonymes" },
];

export default function PublishCenter() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(null); // null | "menu" | "tribunal" | "coin" | format
  const [format, setFormat] = useState("discussion");

  const show = (kind) => {
    if (kind === "boite") {
      setOpen(null);
      navigate({ to: "/moi/boites" });
      return;
    }
    if (!["menu", "tribunal", "coin"].includes(kind)) setFormat(kind);
    setOpen(kind);
  };

  useEffect(() => onCompose(show)); // eslint-disable-line react-hooks/exhaustive-deps

  const close = (value) => !value && setOpen(null);
  const composing = open !== null && !["menu", "tribunal", "coin"].includes(open);

  return (
    <>
      <ResponsiveSheet open={open === "menu"} onOpenChange={close} title="Que veux-tu faire ?">
        <ul className="pb-2">
          {CHOICES.map((choice) => (
            <li key={choice.id}>
              <button
                type="button"
                onClick={() => show(choice.id)}
                className="flex min-h-16 w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-secondary active:bg-secondary"
              >
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-ember/15 text-ember">
                  <choice.icon className="h-5 w-5" strokeWidth={1.75} />
                </span>
                <span>
                  <span className="block font-heading text-base font-semibold">{choice.title}</span>
                  <span className="block text-sm text-muted-foreground">{choice.hint}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </ResponsiveSheet>
      <Composer open={composing} format={format} onOpenChange={close} onChangeFormat={() => setOpen("menu")} />
      <CreateTribunalDialog open={open === "tribunal"} onOpenChange={close} />
      <CreateGroupDialog open={open === "coin"} onOpenChange={close} />
    </>
  );
}
