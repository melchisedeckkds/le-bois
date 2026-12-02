import { call } from "@/lib/api";

export const createGroup = call("bois_create_group");
export const joinGroup = call("bois_join_group");
export const leaveGroup = call("bois_leave_group");
export const getGroupRoom = call("bois_group_room");
export const groupModerate = call("bois_group_moderate");
export const groupUpdate = call("bois_group_update");
