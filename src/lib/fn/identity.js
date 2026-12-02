import { call, callNoArgs } from "@/lib/api";

export const bootstrapIdentity = call("bois_bootstrap");
export const completeOnboarding = call("bois_onboarding");
export const switchIdentity = call("bois_switch_identity");
export const rotateAlias = callNoArgs("bois_rotate_alias");
export const updateChill = call("bois_update_chill");
export const setPreferences = call("bois_set_preferences");
export const exportMyData = callNoArgs("bois_export");
export const deleteMyAccount = callNoArgs("bois_delete_account");
export const whoami = callNoArgs("bois_whoami");
