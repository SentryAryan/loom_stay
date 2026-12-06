import { Ionicons } from "@expo/vector-icons";
import { View } from "react-native";

import { AppText } from "@/components/app-text";
import { Button } from "@/components/button";
import { useThemeColors } from "@/theme";

// Shown under the latest answer in the Ask chat: the guest has read the policy, so the next step is one tap away.
export function BookPrompt({ onBook }: { onBook: () => void }) {
  const colors = useThemeColors();
  return (
    <View className="flex-row items-center gap-md rounded-2xl bg-primary-fixed p-md">
      <Ionicons name="calendar-outline" size={24} color={colors.primary} />
      <AppText variant="bodyMd" className="flex-1 text-on-primary-fixed">
        Happy with the policies? Pick your dates.
      </AppText>
      <Button title="Book this stay" size="sm" onPress={onBook} />
    </View>
  );
}
