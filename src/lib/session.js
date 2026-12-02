const KEY = "le-bois-session";

export function sessionMarker() {
  if (typeof window === "undefined") return "serveur";
  try {
    let value = window.sessionStorage.getItem(KEY);
    if (!value) {
      value = window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
      window.sessionStorage.setItem(KEY, value);
    }
    return value;
  } catch {
    return "session-sans-stockage";
  }
}

export function applyTheme(theme) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("light", theme === "light");
}

export function activeIdentity(profile) {
  if (!profile) return { kind: "chill", handle: "", name: "", avatar: "" };
  if (profile.identity_mode === "mesquin") {
    return {
      kind: "mesquin",
      handle: profile.mesquin_alias,
      name: "Mesquin",
      avatar: profile.mesquin_avatar || "🎭",
    };
  }
  return {
    kind: "chill",
    handle: profile.chill_handle,
    name: profile.display_name || profile.chill_handle,
    avatar: profile.avatar_url || "",
  };
}
