import { call, callNoArgs } from "@/lib/api";

export const listNotifications = callNoArgs("bois_list_notifications");
export const unreadCount = callNoArgs("bois_unread_count");
export const markRead = call("bois_mark_read");
