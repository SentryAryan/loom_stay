import { ActivityIndicator, View } from "react-native";

import { AppText } from "@/components/app-text";
import { Button } from "@/components/button";
import { useThemeColors } from "@/theme";

import { hostErrorMessage } from "./host-format";

// The three states every host list shares: loading, error with a retry, and empty.

export function LoadingBlock({ label }: { label: string }) {
  const colors = useThemeColors();
  return (
    <View accessibilityLiveRegion="polite" className="items-center gap-sm py-xl">
      <ActivityIndicator color={colors.onSurfaceVariant} />
      <AppText variant="bodyMd" className="text-on-surface-variant">
        {label}
      </AppText>
    </View>
  );
}

export function ErrorBlock({ code, onRetry }: { code: string; onRetry: () => void }) {
  return (
    <View accessibilityLiveRegion="polite" className="items-center gap-md rounded-2xl bg-surface-container-low p-lg">
      <AppText variant="bodyMd" className="text-center text-on-surface-variant">
        {hostErrorMessage(code)}
      </AppText>
      {code === "forbidden" ? null : <Button title="Try again" variant="secondary" size="sm" onPress={onRetry} />}
    </View>
  );
}

export function EmptyBlock({ title, body }: { title: string; body: string }) {
  return (
    <View className="items-center gap-xs rounded-2xl bg-surface-container-low p-lg">
      <AppText variant="headlineMd">{title}</AppText>
      <AppText variant="bodyMd" className="text-center text-on-surface-variant">
        {body}
      </AppText>
    </View>
  );
}
