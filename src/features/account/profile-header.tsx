import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { View } from "react-native";

import { AppText } from "@/components/app-text";
import { useThemeColors } from "@/theme";

interface ProfileHeaderProps {
  name: string;
  initials: string;
  photoUrl: string | null;
  location: string | null;
  badge: string;
}

// Avatar (Clerk photo, else initials), name, optional location and the badge pill.
export function ProfileHeader({ name, initials, photoUrl, location, badge }: ProfileHeaderProps) {
  const colors = useThemeColors();

  return (
    <View className="flex-row items-center gap-4 rounded-3xl bg-surface-container-low p-3">
      <View
        accessibilityRole="image"
        accessibilityLabel={photoUrl ? `${name}, profile photo` : `${name}, profile initials`}
        className="h-21 w-21 items-center justify-center overflow-hidden rounded-full bg-secondary-fixed"
      >
        {photoUrl ? (
          <Image source={{ uri: photoUrl }} style={{ width: 84, height: 84 }} contentFit="cover" />
        ) : (
          <AppText variant="headlineXl" className="text-on-secondary-fixed" aria-hidden>
            {initials}
          </AppText>
        )}
      </View>
      <View className="flex-1 items-start gap-1">
        <AppText variant="headlineXl" numberOfLines={2} accessibilityRole="header">
          {name}
        </AppText>
        {location ? (
          <View className="flex-row items-center gap-1">
            <Ionicons name="location-outline" size={16} color={colors.onSurfaceVariant} />
            <AppText variant="bodyMd" className="text-on-surface-variant" numberOfLines={1}>
              {location}
            </AppText>
          </View>
        ) : null}
        <View className="h-8 flex-row items-center gap-1.5 rounded-full bg-tertiary-fixed px-3.5">
          <Ionicons name="star" size={16} color={colors.secondaryContainer} />
          <AppText variant="labelMd" className="text-on-tertiary-fixed">
            {badge}
          </AppText>
        </View>
      </View>
    </View>
  );
}
