import ResponsiveSheet from "@/components/ui/responsive-sheet";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AtSign, ImagePlus, X } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { uploadImage } from "@/lib/media";
import IdentityChoice from "@/components/publish/IdentityChoice";
import { COMMUNITIES } from "@/lib/constants";
import { createPost, searchChill } from "@/lib/fn/posts";
import { useIdentity } from "@/lib/useIdentity";

const COPY = {
  discussion: { title: "Nouvelle publication", placeholder: "Quoi de neuf dans le bois ?" },
  confession: { title: "Confession", placeholder: "Dis ce que tu gardes pour toi." },
  question: { title: "Poser une question", placeholder: "Qu’est-ce que tu veux demander ?" },
  poll: { title: "Nouveau sondage", placeholder: "Ta question (ex. : on révise où ?)" },
  ragot: { title: "Ragot", placeholder: "Dis-le comme une rumeur, pas comme un fait." },
};

export default function Composer({ open, onOpenChange, format = "discussion", onChangeFormat }) {
  const navigate = useNavigate();
  const { profile } = useIdentity();
  const queryClient = useQueryClient();
  const [short, setShort] = useState(false);
  // Choix explicite pour cette publication seulement. Une confession part en Mesquin tant qu'on ne dit pas le contraire.
  const [chosen, setChosen] = useState(null);
  const who = chosen || (format === "confession" ? "mesquin" : profile?.identity_mode || "chill");
  useEffect(() => setChosen(null), [format]);
  const express = format === "discussion" && short;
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
  const limit = express ? 280 : 2000;

  // Fermer garde le brouillon (un geste involontaire ne doit rien effacer) ; publier le vide.
  const close = () => onOpenChange(false);
  const reset = () => {
    setBody("");
    setMedia([]);
    setOptions(["", ""]);
    setMentions([]);
    setShort(false);
    setChosen(null);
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
          kind: express ? "express" : format === "discussion" && media.length ? "media" : format,
          body: body.slice(0, limit),
          identity: who,
          community: community === "Général" ? "" : community,
          mentions: activeMentions,
          mediaUris: media.map((item) => item.uri),
          mediaBytes: media.reduce((sum, item) => sum + item.bytes, 0),
          pollOptions: format === "poll" ? options : [],
          pollMultiple: false,
        },
      }),
    onSuccess: () => {
      toast.success(who === "mesquin" ? "Publié en anonyme." : "Publié sous ton nom.");
      queryClient.invalidateQueries({ queryKey: ["feed"] });
      reset();
      close();
      // On publie depuis n’importe quel écran : on ramène au fil pour voir le résultat.
      navigate({ to: "/bois" });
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

  const content = (
    <div className="space-y-4">
      <IdentityChoice value={who} onChange={setChosen} profile={profile} />

      <textarea
        ref={textRef}
        value={body}
        onChange={(event) => {
          setBody(event.target.value.slice(0, limit));
          setCaret(event.target.selectionStart ?? event.target.value.length);
        }}
        onSelect={(event) => setCaret(event.target.selectionStart ?? 0)}
        rows={5}
        aria-label={(COPY[format] || COPY.discussion).title}
        placeholder={(COPY[format] || COPY.discussion).placeholder}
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
            <span className="text-xs font-semibold uppercase tracking-wider text-amber-300">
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
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            Les personnes taguées sont prévenues : elles pourront répondre, se retirer ou signaler.{" "}
            {who === "mesquin"
              ? "Tu publies en Mesquin : elles verront le bois, mais rien ne te relie à ton compte."
              : "Tu publies en Chill : ton nom sera visible."}
          </p>
        </div>
      ) : null}

      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>
          {format === "ragot" ? "Sera marqué « information non vérifiée »." : "Pas de numéro, pas d’e-mail, pas d’adresse."}
        </span>
        <span>
          {body.length}/{limit}
        </span>
      </div>

      {format === "poll" ? (
        <div className="space-y-2">
          {options.map((option, index) => (
            <input
              key={index}
              value={option}
              onChange={(event) =>
                setOptions((prev) => prev.map((value, position) => (position === index ? event.target.value : value)))
              }
              placeholder={`Option ${index + 1}`}
              className="h-11 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none focus:border-ember"
            />
          ))}
          {options.length < 6 ? (
            <button
              type="button"
              onClick={() => setOptions((prev) => [...prev, ""])}
              className="min-h-11 text-sm font-medium text-ember"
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
          className="flex h-11 items-center gap-2 rounded-lg border border-border px-3 text-sm disabled:opacity-50"
        >
          <ImagePlus className="h-4 w-4" strokeWidth={1.75} />
          {uploading ? "Envoi…" : "Photo"}
        </button>
        <button
          type="button"
          onClick={insertAt}
          aria-label="Taguer un Chill"
          className="flex h-11 items-center gap-1.5 rounded-lg border border-border px-3 text-sm"
        >
          <AtSign className="h-4 w-4" strokeWidth={1.75} /> Taguer
        </button>
        {format === "discussion" ? (
          <button
            type="button"
            aria-pressed={short}
            onClick={() => setShort((value) => !value)}
            className={`h-11 rounded-lg border px-3 text-sm ${short ? "border-ember bg-ember/15 text-ember" : "border-border"}`}
          >
            Format court (280)
          </button>
        ) : null}
        <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={pickFiles} />
      </div>

      <label className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
        Campus ou ville
        <select
          value={community}
          onChange={(event) => setCommunity(event.target.value)}
          className="h-11 max-w-[60%] rounded-lg border border-border bg-background px-2 text-sm text-foreground outline-none"
        >
          {COMMUNITIES.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      </label>
      {onChangeFormat ? (
        <button type="button" onClick={onChangeFormat} className="min-h-11 text-sm font-medium text-muted-foreground underline">
          Choisir un autre format
        </button>
      ) : null}
    </div>
  );

  const footer = (
    <button
      type="button"
      disabled={publish.isPending || uploading}
      onClick={() => publish.mutate()}
      className="h-12 w-full rounded-xl bg-ember font-heading text-sm font-semibold text-primary-foreground disabled:opacity-60"
    >
      {publish.isPending ? "Publication…" : who === "mesquin" ? "Publier en anonyme" : "Publier sous mon nom"}
    </button>
  );

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={(value) => (value ? onOpenChange(true) : close())}
      title={(COPY[format] || COPY.discussion).title}
      footer={footer}
    >
      {content}
    </ResponsiveSheet>
  );
}
