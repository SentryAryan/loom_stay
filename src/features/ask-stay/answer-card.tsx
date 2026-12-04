import { Ionicons } from "@expo/vector-icons";
import { Pressable, View } from "react-native";

import { AppText } from "@/components/app-text";
import { useThemeColors } from "@/theme";

import type { AnswerCard as Card } from "./answers";
import { PolicyMarkdown } from "./policy-markdown";
import { TOPIC_ICONS } from "./topic-icons";

// One topic's answer: its text word for word, with the source in a chip beside the title.
export function AnswerCard({ card }: { card: Card }) {
  const colors = useThemeColors();
  return card.answered ? (
    <View className="gap-md rounded-2xl bg-tertiary-fixed p-md">
      <View className="flex-row items-center gap-md">
        <View className="size-9 items-center justify-center rounded-xl bg-tertiary-fixed-low">
          <Ionicons name={TOPIC_ICONS[card.topic]} size={22} color={colors.onTertiaryFixed} />
        </View>
        <AppText variant="headlineSm" numberOfLines={2} className="shrink text-on-tertiary-fixed">
          {card.title}
        </AppText>
        <View
          accessible
          accessibilityLabel={card.source}
          className="ml-auto shrink-0 flex-row items-center gap-1.5 rounded-full bg-tertiary-fixed-low px-2.5 py-1.5"
        >
          <Ionicons name="document-text-outline" size={14} color={colors.onTertiaryFixedVariant} />
          <AppText variant="labelSm" className="text-on-tertiary-fixed-variant">
            {card.sourceName}
          </AppText>
        </View>
      </View>
      {card.markdown !== undefined ? (
        <PolicyMarkdown markdown={card.markdown} />
      ) : (
        <View className="gap-sm">
          {card.lines.map((line, i) =>
            line.bullet ? (
              <View key={i} className="flex-row items-start gap-2.5">
                <View className="mt-0.5">
                  <Ionicons name="checkmark" size={16} color={colors.onTertiaryFixedVariant} />
                </View>
                <AppText variant="bodyMd" className="flex-1 text-on-tertiary-fixed">
                  {line.text}
                </AppText>
              </View>
            ) : (
              <AppText key={i} variant="bodyMd" className="text-on-tertiary-fixed">
                {line.text}
              </AppText>
            ),
          )}
        </View>
      )}
    </View>
  ) : (
    <View className="flex-row items-start gap-md rounded-2xl border border-outline-variant bg-surface-container p-md">
      <View className="size-9 items-center justify-center rounded-xl bg-surface-container-high">
        <Ionicons name={TOPIC_ICONS[card.topic]} size={22} color={colors.onSurfaceVariant} />
      </View>
      <View className="flex-1 items-start gap-1">
        <AppText variant="headlineSm" accessibilityLabel={`${card.title}. ${card.source}`}>
          {card.title}
        </AppText>
        {card.lines.map((line, i) => (
          <AppText key={i} variant="bodyMd" className="text-on-surface-variant">
            {line.text}
          </AppText>
        ))}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Contact support"
          // Opens nothing yet, like the host row on the details screen.
          onPress={() => undefined}
          className="mt-sm h-9 flex-row items-center gap-1.5 rounded-full border border-outline bg-surface-container-lowest px-3.5 transition-opacity duration-150 active:opacity-70"
        >
          <Ionicons name="chatbubble-outline" size={16} color={colors.onSurface} />
          <AppText variant="labelMd">Contact support</AppText>
        </Pressable>
      </View>
    </View>
  );
}
