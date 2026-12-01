import { Pressable, ScrollView } from "react-native";

import { AppText } from "@/components/app-text";

import { TOPICS, type TopicId } from "./sample-answers";

export function TopicChips({ onPick }: { onPick: (id: TopicId) => void }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      className="grow-0"
      contentContainerClassName="gap-sm px-5 py-sm"
    >
      {TOPICS.map((topic) => (
        <Pressable
          key={topic.id}
          accessibilityRole="button"
          accessibilityLabel={`Ask about ${topic.label}`}
          onPress={() => onPick(topic.id)}
          className="min-h-11 justify-center rounded-full border border-outline-variant bg-surface-container px-md transition-opacity duration-150 active:opacity-70"
        >
          <AppText variant="headlineSm">{topic.label}</AppText>
        </Pressable>
      ))}
    </ScrollView>
  );
}
