export default function BrandMark({ className = "", size = "md" }) {
  const sizes = {
    sm: "text-base",
    md: "text-lg",
    lg: "text-2xl",
  };
  return (
    <span
      className={`font-heading font-bold uppercase tracking-[0.2em] leading-none ${sizes[size] ?? sizes.md} ${className}`}
    >
      Le&nbsp;Bois<span className="text-ember">.</span>
    </span>
  );
}
