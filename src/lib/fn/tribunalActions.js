import { call } from "@/lib/api";

export const createTribunal = call("bois_create_tribunal");
export const getTribunal = call("bois_get_tribunal");
export const postArgument = call("bois_post_argument");
export const castTribunalVote = call("bois_cast_vote");
