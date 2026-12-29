import { call, callNoArgs } from "@/lib/api";

export const adminOverview = callNoArgs("bois_admin_overview");
export const adminResolveReport = call("bois_admin_resolve");
export const adminTrace = call("bois_admin_trace");
export const adminProfileAction = call("bois_admin_profile_action");
export const adminNotif = call("bois_admin_notif");
export const adminCampaigns = call("bois_admin_campaigns");
