import { call, callNoArgs } from "@/lib/api";

export const sendGroupMessage = call("bois_send_group_message");
export const startDirect = call("bois_start_direct");
export const getConversation = call("bois_get_conversation");
export const sendDirectMessage = call("bois_send_direct");
export const respondDirect = call("bois_respond_direct");

// Messagerie « façon WhatsApp »
export const chatOpen = call("bois_chat_open");
export const chatMessages = call("bois_chat_messages");
export const chatRead = call("bois_chat_read");
export const chatMute = call("bois_chat_mute");
export const deleteMessage = call("bois_delete_message");
export const unreadMessages = callNoArgs("bois_unread_messages");
