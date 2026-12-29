import { call, callNoArgs } from "@/lib/api";

export const listNotifications = callNoArgs("bois_list_notifications");
export const unreadCount = callNoArgs("bois_unread_count");
export const markRead = call("bois_mark_read");
export const deleteNotification = call("bois_notif_delete");
export const ping = call("bois_ping");
export const notifPrompt = call("bois_notif_prompt");
export const notifSettings = callNoArgs("bois_notif_settings");
export const saveNotifSettings = call("bois_notif_save");
export const pushClicked = call("bois_push_clicked");
