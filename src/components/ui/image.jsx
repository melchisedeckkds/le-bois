import * as React from "react";

/** Image simple (lazy-loading, repli discret si l'image est cassée). */
const Image = React.forwardRef(({ src, alt = "", className, onError, ...props }, ref) => {
  const [broken, setBroken] = React.useState(false);
  React.useEffect(() => setBroken(false), [src]);
  if (!src || broken) return <div className={`bg-secondary ${className || ""}`} aria-hidden="true" />;
  return (
    <img
      ref={ref}
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      className={`object-cover ${className || ""}`}
      onError={(event) => {
        setBroken(true);
        onError?.(event);
      }}
      {...props}
    />
  );
});
Image.displayName = "Image";

export { Image };
