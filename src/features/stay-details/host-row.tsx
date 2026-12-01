import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { StyleSheet, View } from "react-native";

import { AppText } from "@/components/app-text";
import { useThemeColors } from "@/theme";

import type { StayDetails } from "./sanity-stay-details";

// Host photo (or initial), name, and Superhost badge. It opens nothing: there is no host screen yet.
export function HostRow({ host }: { host: NonNullable<StayDetails["host"]> }) {
  const colors = useThemeColors();

  return (
    <View
      accessible
      accessibilityLabel={`Hosted by ${host.name}${host.superhost ? ", Superhost" : ""}`}
      className="min-h-17 flex-row items-center gap-3.5 border-t border-surface-container-high pt-3"
    >
      <View className="size-14 items-center justify-center overflow-hidden rounded-full bg-tertiary-fixed-dim">
        {host.photoUrl ? (
          <Image
            source={{ uri: host.photoUrl }}
            contentFit="cover"
            accessibilityLabel={host.photoAlt}
            style={StyleSheet.absoluteFill}
          />
        ) : (
          <AppText variant="headlineLg" className="text-on-tertiary-fixed">
            {host.name[0]?.toUpperCase()}
          </AppText>
        )}
      </View>
      <View className="flex-1 gap-0.5">
        <AppText variant="headlineMd">Hosted by {host.name}</AppText>
        {host.superhost ? (
          <View className="flex-row items-center gap-1">
            <Ionicons name="star" size={14} color={colors.secondaryContainer} />
            <AppText variant="bodyMd" className="text-on-surface-variant">
              Superhost
            </AppText>
          </View>
        ) : host.hostingSince ? (
          <AppText variant="bodyMd" className="text-on-surface-variant">
            Hosting since {host.hostingSince}
          </AppText>
        ) : null}
      </View>
    </View>
  );
}
