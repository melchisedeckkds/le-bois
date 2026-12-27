/** Choix « sous quelle identité » pour UNE action, sans changer celle du reste de la session. */
export default function IdentityChoice({ value, onChange, profile, legend = "Tu participes en tant que" }) {
  const options = [
    { id: "chill", title: "Chill · mon nom", on: "border-ember bg-ember text-primary-foreground" },
    { id: "mesquin", title: "Mesquin · anonyme", on: "border-mist bg-mist text-background" },
  ];
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm text-muted-foreground">{legend}</legend>
      <div className="grid grid-cols-2 gap-2">
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={value === option.id}
            onClick={() => onChange(option.id)}
            className={`min-h-11 rounded-xl border px-2 text-sm font-semibold ${value === option.id ? option.on : "border-border text-muted-foreground"}`}
          >
            {option.title}
          </button>
        ))}
      </div>
      <p className="mt-1.5 text-xs text-muted-foreground" aria-live="polite">
        {value === "mesquin"
          ? `Les autres verront « ${profile?.mesquin_alias || "Bois_XXXXX"} », pas ton nom.`
          : `Les autres verront ton nom : @${profile?.chill_handle || ""}.`}
      </p>
    </fieldset>
  );
}
