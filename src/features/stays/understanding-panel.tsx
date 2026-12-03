import { ActivityIndicator, View } from "react-native";

import { AppText } from "@/components/app-text";
import { Button } from "@/components/button";
import { useThemeColors } from "@/theme";

interface UnderstandingPanelProps {
  onCancel: () => void;
}

// Shown while the model reads a sentence the code could not read on its own. It can take a while,
// so the guest is told so and can end the wait with the code's own reading.
export function UnderstandingPanel({ onCancel }: UnderstandingPanelProps) {
  const colors = useThemeColors();
  return (
    <View className="items-center gap-sm px-xl pt-2xl">
      <ActivityIndicator color={colors.onSurfaceVariant} accessibilityLabel="Finding the best matches" />
      <AppText variant="headlineMd" className="text-center" accessibilityLiveRegion="polite">
        Finding the best matches for you…
      </AppText>
      <AppText variant="bodyMd" className="text-center text-on-surface-variant">
        Your search needs a closer read, so this can take a little while. Hang tight.
      </AppText>
      <View className="pt-md">
        <Button title="Cut the search short" variant="secondary" onPress={onCancel} />
      </View>
      <AppText variant="bodyMd" className="text-center text-on-surface-variant">
        We&apos;ll use a quicker, simpler match instead.
      </AppText>
    </View>
  );
}
