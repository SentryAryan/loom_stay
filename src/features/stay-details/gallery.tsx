import { Image } from "expo-image";
import { useState } from "react";
import { FlatList, StyleSheet, View, useWindowDimensions } from "react-native";

import { AppText } from "@/components/app-text";
import { useThemeColors } from "@/theme";

interface GalleryProps {
  images: readonly { url: string; alt: string }[];
}

export const HERO_HEIGHT = 300;

// Full-width paging photo strip with the "n / N" counter pill from the design.
export function Gallery({ images }: GalleryProps) {
  const colors = useThemeColors();
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(0);

  return (
    <View style={{ height: HERO_HEIGHT }} className="bg-surface-container-high">
      <FlatList
        horizontal
        pagingEnabled
        data={images}
        keyExtractor={(image) => image.url}
        showsHorizontalScrollIndicator={false}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        scrollEventThrottle={16}
        onScroll={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
        renderItem={({ item }) => (
          <View style={{ width, height: HERO_HEIGHT }}>
            <Image
              source={{ uri: item.url }}
              contentFit="cover"
              transition={200}
              accessibilityLabel={item.alt}
              style={StyleSheet.absoluteFill}
            />
          </View>
        )}
      />
      <View
        pointerEvents="none"
        className="opacity-40"
        style={[
          StyleSheet.absoluteFill,
          { experimental_backgroundImage: `linear-gradient(to bottom, transparent 55%, ${colors.scrim} 100%)` },
        ]}
      />
      <View
        pointerEvents="none"
        accessibilityLabel={`Photo ${index + 1} of ${images.length}`}
        className="absolute bottom-12 right-5 h-8 justify-center rounded-full bg-glass-darker px-3.5"
      >
        <AppText variant="labelMd" numeric className="text-on-scrim">
          {index + 1} / {images.length}
        </AppText>
      </View>
    </View>
  );
}
