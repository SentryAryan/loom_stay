import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, TextInput, View } from "react-native";

import { useThemeColors } from "@/theme";

export function ChatInput({ onSend }: { onSend: (text: string) => void }) {
  const colors = useThemeColors();
  const [text, setText] = useState("");
  const canSend = text.trim().length > 0;

  function submit() {
    if (!canSend) return;
    onSend(text.trim());
    setText("");
  }

  return (
    <View className="h-13 flex-row items-center gap-md rounded-full bg-surface-container py-xs pl-md pr-xs">
      <Ionicons name="chatbubble-outline" size={22} color={colors.onSurface} />
      <TextInput
        accessibilityLabel="Ask a question about this stay"
        placeholder="Ask about this stay"
        placeholderTextColor={colors.onSurfaceVariant}
        value={text}
        onChangeText={setText}
        onSubmitEditing={submit}
        returnKeyType="send"
        className="min-h-11 flex-1 text-on-surface type-body-md"
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Send question"
        accessibilityState={{ disabled: !canSend }}
        disabled={!canSend}
        onPress={submit}
        className={`size-11 items-center justify-center rounded-full bg-primary-container ${canSend ? "" : "opacity-40"}`}
      >
        <Ionicons name="send-outline" size={18} color={colors.onPrimaryContainer} />
      </Pressable>
    </View>
  );
}
