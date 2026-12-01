import { View } from "react-native";

import { AppText } from "@/components/app-text";

import type { Policy } from "./sanity-stay-details";

// A policy shown word for word, with its source underneath (AGENTS.md: answers quote policy text).
export function PolicyText({ policy }: { policy: Policy }) {
  return (
    <View className="gap-sm">
      <AppText variant="headlineSm" className="text-on-tertiary-fixed">
        {policy.title}
      </AppText>
      {policy.rules.map((rule, i) => (
        <AppText key={i} variant="bodyMd" className="text-on-tertiary-fixed">
          {"•"} {rule}
        </AppText>
      ))}
      <AppText variant="bodyMd" className="text-on-tertiary-fixed">
        {policy.body}
      </AppText>
      <AppText variant="labelMd" className="text-on-tertiary-fixed-variant">
        Source: {policy.title}, Loom Stay policy
      </AppText>
    </View>
  );
}
