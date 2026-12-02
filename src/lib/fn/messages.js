import { call } from "@/lib/api";

export const sendGroupMessage = call("bois_send_group_message");
export const startDirect = call("bois_start_direct");
export const getConversation = call("bois_get_conversation");
export const sendDirectMessage = call("bois_send_direct");
export const respondDirect = call("bois_respond_direct");
