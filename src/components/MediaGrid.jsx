import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ImageIcon } from "lucide-react";
import { Image } from "@/components/ui/image";
import { signedUrl } from "@/lib/media";
import { useIdentity } from "@/lib/useIdentity";

function SignedImage({ uri }) {
  const { data } = useQuery({
    queryKey: ["signed-url", uri],
    queryFn: () => signedUrl(uri, 900),
    staleTime: 10 * 60 * 1000,
    retry: 1,
  });

  if (!data) return <div className="h-full w-full animate-pulse bg-secondary" />;
  return <Image src={data} alt="Média de la publication" className="h-full w-full" />;
}

function Tile({ uri, saver }) {
  const [shown, setShown] = useState(!saver);
  if (!shown) {
    return (
      <button
        type="button"
        onClick={() => setShown(true)}
        className="flex h-full min-h-24 w-full flex-col items-center justify-center gap-1 text-xs text-muted-foreground"
      >
        <ImageIcon className="h-5 w-5" strokeWidth={1.5} />
        Économie de données : toucher pour afficher
      </button>
    );
  }
  return <SignedImage uri={uri} />;
}

export default function MediaGrid({ uris = [] }) {
  const { profile } = useIdentity();
  if (!uris.length) return null;
  const single = uris.length === 1;
  const saver = Boolean(profile?.data_saver);

  return (
    <div className={`mt-3 grid gap-2 ${single ? "grid-cols-1" : "grid-cols-2"}`}>
      {uris.map((uri) => (
        <div
          key={uri}
          className={`overflow-hidden rounded-xl border border-border bg-secondary ${
            single ? "max-h-[420px]" : "aspect-square"
          }`}
        >
          <Tile uri={uri} saver={saver} />
        </div>
      ))}
    </div>
  );
}
