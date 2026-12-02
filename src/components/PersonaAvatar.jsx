import { Image } from "@/components/ui/image";

const SIZES = {
  sm: "h-8 w-8 text-sm",
  md: "h-10 w-10 text-base",
  lg: "h-14 w-14 text-2xl",
};

export default function PersonaAvatar({ identity, size = "md", className = "" }) {
  const isMesquin = identity?.kind === "mesquin";
  const glyph = identity?.avatar || (isMesquin ? "🎭" : "");
  const initial = (identity?.name || identity?.handle || "?").slice(0, 1).toUpperCase();

  return (
    <span
      className={`grid shrink-0 place-items-center overflow-hidden rounded-full border ${
        isMesquin ? "border-mist/40 bg-mist/15" : "border-ember/40 bg-ember/15"
      } ${SIZES[size] || SIZES.md} ${className}`}
    >
      {isMesquin || !identity?.avatar ? (
        <span aria-hidden="true">{glyph || initial}</span>
      ) : (
        <Image src={identity.avatar} alt={identity.name || identity.handle} className="h-full w-full" />
      )}
    </span>
  );
}
