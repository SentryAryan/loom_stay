import type { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";

import type { AnswerCard } from "./answers";

type IconName = ComponentProps<typeof Ionicons>["name"];

export const TOPIC_ICONS: Record<AnswerCard["topic"], IconName> = {
  house_rules: "home-outline",
  check_in_out: "time-outline",
  cancellation: "close-circle-outline",
  pets: "paw",
  policy: "document-text-outline",
  not_found: "information-circle-outline",
};
