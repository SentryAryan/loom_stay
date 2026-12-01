import { router } from "expo-router";

export type StaySource = "home" | "search";

// `from` is only used to tell `stay_opened` where the guest came from; a direct link has none.
export function openStay(id: string, from: StaySource) {
  router.push({ pathname: "/stay/[id]", params: { id, from } });
}
