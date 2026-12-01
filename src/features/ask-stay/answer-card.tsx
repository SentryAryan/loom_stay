import { View } from "react-native";

import { AppText } from "@/components/app-text";

import type { AnswerCard as Card } from "./sample-answers";

// One topic's answer: its text word for word, with the source underneath.
export function AnswerCard({ card }: { card: Card }) {
  return (
    <View className="gap-sm rounded-2xl bg-tertiary-fixed p-md">
      <AppText variant="headlineSm" className="text-on-tertiary-fixed">
        {card.title}
      </AppText>
      {card.lines.map((line) => (
        <AppText key={line} variant="bodyMd" className="text-on-tertiary-fixed">
          {line}
        </AppText>
      ))}
      <AppText variant="labelMd" className="text-on-tertiary-fixed-variant">
        {card.source}
      </AppText>
    </View>
  );
}
