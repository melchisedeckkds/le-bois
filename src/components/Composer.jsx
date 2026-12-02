import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AtSign, ImagePlus, X } from "lucide-react";
import { toast } from "sonner";
import { uploadImage } from "@/lib/media";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { useIsMobile } from "@/hooks/use-mobile";
import { COMMUNITIES, FORMATS } from "@/lib/constants";
import { switchIdentity } from "@/lib/fn/identity";
import { createPost, searchChill } from "@/lib/fn/posts";
import { activeIdentity } from "@/lib/session";
import { useIdentity } from "@/lib/useIdentity";

export default function Composer({ open, onOpenChange }) {
  const isMobile = useIsMobile();
  const { profile, refresh } = useIdentity();
  const queryClient = useQueryClient();
  const identity = activeIdentity(profile);
  const [kind, setKind] = useState("discussion");
  const [body, setBody] = useState("");
  const [community, setCommunity] = useState(COMMUNITIES[0]);
  const [media, setMedia] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [options, setOptions] = useState(["", ""]);
  const fileRef = useRef(null);
  const textRef = useRef(null);
  const [mentions, setMentions] = useState([]);
  const [caret, setCaret] = useState(0);
  const [debounced, setDebounced] = useState("");
  const limit = kind === "express" ? 280 : 2000;

  const close = () => {
    onOpenChange(false);
    setBody("");
    setMedia([]);
    setOptions(["", ""]);
    setKind("discussion");
    setMentions([]);
  };

  // @pseudo en cours de saisie → suggestions d'identités Chill (les masques Mesquin n'apparaissent jamais)
  const token = /(?:^|\s)@([a-z0-9_]{0,20})$/i.exec(body.slice(0, caret));
  const typed = token ? token[1].toLowerCase() : "";
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(typed), 300);
    return () => clearTimeout(timer);
  }, [typed]);
  const suggestions = useQuery({
    queryKey: ["chill-search", debounced],
    queryFn: () => searchChill({ data: { q: debounced } }),
    enabled: Boolean(token) && debounced.length >= 2 && debounced === typed,
    staleTime: 60_000,
  });
  const activeMentions = mentions.filter((handle) => new RegExp(`@${handle}(?![a-z0-9_])`, "i").test(body));

  const pickMention = (user) => {
    if (!activeMentions.includes(user.handle) && activeMentions.length >= 3) {
      toast.error("3 personnes taguées au maximum.");
      return;
    }
    const start = caret - typed.length - 1;
    const next = `${body.slice(0, start)}@${user.handle} ${body.slice(caret)}`.slice(0, limit);
    setBody(next);
    setMentions((prev) => (prev.includes(user.handle) ? prev : [...prev, user.handle]));
    const position = start + user.handle.length + 2;
    setCaret(position);
    setTimeout(() => {
      textRef.current?.focus();
      textRef.current?.setSelectionRange(position, position);
    }, 0);
  };

  const insertAt = () => {
    const next = `${body.slice(0, caret)}${caret > 0 && !/\s$/.test(body.slice(0, caret)) ? " " : ""}@${body.slice(caret)}`;
    setBody(next.slice(0, limit));
    const position = next.length - body.slice(caret).length;
    setCaret(position);
    setTimeout(() => {
      textRef.current?.focus();
      textRef.current?.setSelectionRange(position, position);
    }, 0);
  };

  const publish = useMutation({
    mutationFn: () =>
      createPost({
        data: {
          kind,
          body,
          identity: identity.kind,
          community: community === "Général" ? "" : community,
          mentions: activeMentions,
          mediaUris: media.map((item) => item.uri),
          mediaBytes: media.reduce((sum, item) => sum + item.bytes, 0),
          pollOptions: kind === "poll" ? options : [],
          pollMultiple: false,
        },
      }),
    onSuccess: () => {
      toast.success(`Publié en ${identity.kind === "mesquin" ? "Mesquin" : "Chill"}.`);
      queryClient.invalidateQueries({ queryKey: ["feed"] });
      close();
    },
    onError: (error) => toast.error(error?.message || "Publication impossible."),
  });

  const pickFiles = async (event) => {
    const files = Array.from(event.target.files || []).slice(0, 4 - media.length);
    if (!files.length) return;
    setUploading(true);
    try {
      const uploaded = [];
      for (const file of files) {
        uploaded.push(await uploadImage(file));
      }
      setMedia((prev) => [...prev, ...uploaded].slice(0, 4));
    } catch (error) {
      toast.error(error?.message || "Envoi de l’image impossible.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const toggleIdentity = async () => {
    const next = identity.kind === "chill" ? "mesquin" : "chill";
    await switchIdentity({ data: { mode: next } });
    await refresh();
  };

  const content = (
    <div className="space-y-4">
      <button
        type="button"
        onClick={toggleIdentity}
        className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left ${
          identity.kind === "mesquin" ? "border-mist/50 bg-mist/10" : "border-ember/50 bg-ember/10"
        }`}
      >
        <span className="min-w-0">
          <span className="block text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
            Tu publies en {identity.kind === "mesquin" ? "Mesquin" : "Chill"}
          </span>
          <span className="block truncate font-heading text-sm font-semibold">
            {identity.kind === "mesquin" ? identity.handle : `@${identity.handle}`}
          </span>
        </span>
        <span className="shrink-0 text-xs text-muted-foreground">Basculer</span>
      </button>

      <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {FORMATS.map((format) => (
          <button
            key={format.id}
            type="button"
            onClick={() => setKind(format.id)}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
              kind === format.id
                ? "border-ember bg-ember text-primary-foreground"
                : "border-border text-muted-foreground hover:bg-secondary"
            }`}
          >
            {format.label}
          </button>
        ))}
      </div>

      <textarea
        ref={textRef}
        value={body}
        onChange={(event) => {
          setBody(event.target.value.slice(0, limit));
          setCaret(event.target.selectionStart ?? event.target.value.length);
        }}
        onSelect={(event) => setCaret(event.target.selectionStart ?? 0)}
        rows={5}
        placeholder={
          kind === "confession"
            ? "Personne ne saura que c’est toi."
            : kind === "ragot"
              ? "Dis-le comme une rumeur, pas comme un fait."
              : "Qu’est-ce qui se passe dans le bois ?"
        }
        className="w-full resize-none rounded-xl border border-border bg-background p-3 text-base leading-relaxed outline-none focus:border-ember"
      />
      {token && debounced.length >= 2 ? (
        <div className="rounded-xl border border-border bg-card p-1.5">
          {suggestions.isLoading ? (
            <p className="px-2 py-1.5 text-xs text-muted-foreground">Recherche…</p>
          ) : suggestions.data?.items?.length ? (
            suggestions.data.items.map((user) => (
              <button
                key={user.handle}
                type="button"
                onClick={() => pickMention(user)}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-secondary"
              >
                <span className="font-semibold">@{user.handle}</span>
                <span className="truncate text-xs text-muted-foreground">{user.name}</span>
              </button>
            ))
          ) : (
            <p className="px-2 py-1.5 text-xs text-muted-foreground">
              Aucun Chill trouvé. Tu peux simplement écrire son nom, sans le taguer.
            </p>
          )}
        </div>
      ) : null}

      {activeMentions.length ? (
        <div className="rounded-xl border border-amber-400/30 bg-amber-400/5 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
              Bûche · {activeMentions.length}/3
            </span>
            {activeMentions.map((handle) => (
              <span key={handle} className="flex items-center gap-1 rounded-full border border-amber-400/40 px-2 py-0.5 text-xs">
                @{handle}
                <button type="button" aria-label={`Ne plus taguer ${handle}`} onClick={() => setMentions((prev) => prev.filter((h) => h !== handle))}>
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
            Les personnes taguées sont prévenues : elles pourront répondre, se retirer ou signaler.{" "}
            {identity.kind === "mesquin"
              ? "Tu publies en Mesquin : elles verront le bois, mais rien ne te relie à ton compte."
              : "Tu publies en Chill : ton nom sera visible."}
          </p>
        </div>
      ) : null}

      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>
          {kind === "ragot" ? "Sera marqué « information non vérifiée »." : "Pas de numéro, pas d’e-mail, pas d’adresse."}
        </span>
        <span>
          {body.length}/{limit}
        </span>
      </div>

      {kind === "poll" ? (
        <div className="space-y-2">
          {options.map((option, index) => (
            <input
              key={index}
              value={option}
              onChange={(event) =>
                setOptions((prev) => prev.map((value, position) => (position === index ? event.target.value : value)))
              }
              placeholder={`Option ${index + 1}`}
              className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none focus:border-ember"
            />
          ))}
          {options.length < 6 ? (
            <button
              type="button"
              onClick={() => setOptions((prev) => [...prev, ""])}
              className="text-xs font-medium text-ember"
            >
              + Ajouter une option
            </button>
          ) : null}
        </div>
      ) : null}

      {media.length ? (
        <div className="flex flex-wrap gap-2">
          {media.map((item) => (
            <div key={item.uri} className="flex items-center gap-2 rounded-lg border border-border px-2 py-1 text-xs">
              <span className="max-w-[160px] truncate">{item.uri.split("/").pop()}</span>
              <button type="button" onClick={() => setMedia((prev) => prev.filter((row) => row.uri !== item.uri))}>
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={uploading || media.length >= 4}
          onClick={() => fileRef.current?.click()}
          className="flex h-10 items-center gap-2 rounded-lg border border-border px-3 text-sm disabled:opacity-50"
        >
          <ImagePlus className="h-4 w-4" strokeWidth={1.75} />
          {uploading ? "Envoi…" : "Image"}
        </button>
        <button
          type="button"
          onClick={insertAt}
          aria-label="Taguer un Chill"
          className="flex h-10 items-center gap-1.5 rounded-lg border border-border px-3 text-sm"
        >
          <AtSign className="h-4 w-4" strokeWidth={1.75} /> Taguer
        </button>
        <select
          value={community}
          onChange={(event) => setCommunity(event.target.value)}
          className="h-10 rounded-lg border border-border bg-background px-2 text-sm outline-none"
        >
          {COMMUNITIES.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
        <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={pickFiles} />
      </div>

      <button
        type="button"
        disabled={publish.isPending || uploading}
        onClick={() => publish.mutate()}
        className="h-11 w-full rounded-xl bg-ember font-heading text-sm font-semibold text-primary-foreground disabled:opacity-60"
      >
        {publish.isPending ? "Publication…" : "Fendre le bois"}
      </button>
    </div>
  );

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={(value) => (value ? onOpenChange(true) : close())}>
        <DrawerContent className="max-h-[92svh] overflow-y-auto px-4 pb-6">
          <DrawerHeader className="px-0 text-left">
            <DrawerTitle className="font-heading text-lg">Que veux-tu fendre ?</DrawerTitle>
          </DrawerHeader>
          {content}
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Dialog open={open} onOpenChange={(value) => (value ? onOpenChange(true) : close())}>
      <DialogContent className="max-h-[90svh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-heading text-lg">Que veux-tu fendre ?</DialogTitle>
        </DialogHeader>
        {content}
      </DialogContent>
    </Dialog>
  );
}
