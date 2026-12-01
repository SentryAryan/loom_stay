import { Ionicons } from "@expo/vector-icons";
import { Pressable, ScrollView, View } from "react-native";

import { AppText } from "@/components/app-text";

import { useThemeColors } from "@/theme";

import { TOPICS, type TopicId } from "./answers";
import { TOPIC_ICONS } from "./topic-icons";

export function TopicChips({ onPick }: { onPick: (id: TopicId) => void }) {
  const colors = useThemeColors();
  return (
    <View className="border-t border-outline-variant">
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
          className="h-11 flex-row items-center gap-sm rounded-full border border-outline-variant bg-surface-container px-md transition-opacity duration-150 active:opacity-70"
        >
          <Ionicons name={TOPIC_ICONS[topic.id]} size={18} color={colors.onSurfaceVariant} />
          <AppText variant="headlineSm">{topic.label}</AppText>
        </Pressable>
      ))}
    </ScrollView>
    </View>
  );
}
