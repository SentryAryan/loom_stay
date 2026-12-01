import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRef, useState } from "react";
import {
  FlatList,
  type PointerEvent,
  Platform,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";

import { AppText } from "@/components/app-text";
import { useThemeColors } from "@/theme";

interface GalleryProps {
  images: readonly { url: string; alt: string }[];
  isFullScreen?: boolean;
}

export const HERO_HEIGHT = 300;

const IS_WEB = Platform.OS === "web";

const DRAG_DISTANCE = 40;
const ARROW_SIZE = 40;
const ARROW_INSET = 12;
const DOTS_BOTTOM = 36;
const PILL_BOTTOM = 16;
const PILL_BOTTOM_FULL = 40;

const styles = StyleSheet.create({
  arrow: { position: "absolute", top: "50%", marginTop: -ARROW_SIZE / 2 },
  dots: { position: "absolute", left: 0, right: 0, bottom: DOTS_BOTTOM },
});

function clamp(value: number, max: number) {
  return Math.min(Math.max(value, 0), max);
}

// Full-width paging photo strip. It fills whatever height its parent gives it (so the screen can
// grow it to full screen). Swipe is the gesture on Android and iOS; on web a mouse cannot swipe
// a paging list, so web also gets previous / next buttons. Every platform shows dots and "n / N".
export function Gallery({ images, isFullScreen = false }: GalleryProps) {
  const colors = useThemeColors();
  const { width } = useWindowDimensions();
  const listRef = useRef<FlatList>(null);
  const [index, setIndex] = useState(0);
  const [height, setHeight] = useState(HERO_HEIGHT);
  const last = images.length - 1;

  function goTo(next: number) {
    const target = clamp(next, last);
    listRef.current?.scrollToIndex({ index: target, animated: true });
    setIndex(target);
  }

  // A mouse cannot swipe a paging list, so on web a horizontal drag pages the photos (pointer events
  // cover mouse and pen; a finger on a phone browser scrolls the strip natively). Android and iOS
  // page natively with a finger.
  const dragStartX = useRef<number | null>(null);
  const dragProps = IS_WEB
    ? {
        onPointerDown: (e: PointerEvent) => {
          dragStartX.current = e.nativeEvent.clientX;
        },
        onPointerUp: (e: PointerEvent) => {
          if (dragStartX.current === null) return;
          const dx = e.nativeEvent.clientX - dragStartX.current;
          dragStartX.current = null;
          if (dx < -DRAG_DISTANCE) goTo(index + 1);
          else if (dx > DRAG_DISTANCE) goTo(index - 1);
        },
      }
    : {};

  return (
    <View className="flex-1 bg-surface-container-high" onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
      <View className="flex-1" {...dragProps}>
        <View className="flex-1">
          <FlatList
            ref={listRef}
            horizontal
            pagingEnabled
            data={images}
            keyExtractor={(image) => image.url}
            showsHorizontalScrollIndicator={false}
            getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
            scrollEventThrottle={16}
            onScroll={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
            renderItem={({ item }) => (
              <View style={{ width, height }} pointerEvents="none">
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
        </View>
      </View>
      <View
        pointerEvents="none"
        className="opacity-40"
        style={[
          StyleSheet.absoluteFill,
          { experimental_backgroundImage: `linear-gradient(to bottom, transparent 55%, ${colors.scrim} 100%)` },
        ]}
      />

      {IS_WEB && images.length > 1 ? (
        <>
          {index > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Previous photo"
              onPress={() => goTo(index - 1)}
              style={[styles.arrow, { left: ARROW_INSET }]}
              className="size-10 items-center justify-center rounded-full bg-glass-darker"
            >
              <Ionicons name="chevron-back" size={20} color={colors.onScrim} />
            </Pressable>
          ) : null}
          {index < last ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Next photo"
              onPress={() => goTo(index + 1)}
              style={[styles.arrow, { right: ARROW_INSET }]}
              className="size-10 items-center justify-center rounded-full bg-glass-darker"
            >
              <Ionicons name="chevron-forward" size={20} color={colors.onScrim} />
            </Pressable>
          ) : null}
        </>
      ) : null}

      {images.length > 1 ? (
        <View
          pointerEvents="none"
          aria-hidden
          style={styles.dots}
          className="flex-row items-center justify-center gap-1.5"
        >
          {images.map((image, i) => (
            <View
              key={image.url}
              className={`h-1.5 rounded-full bg-on-scrim ${i === index ? "w-4" : "w-1.5 opacity-50"}`}
            />
          ))}
        </View>
      ) : null}

      <View
        pointerEvents="none"
        accessibilityLabel={`Photo ${index + 1} of ${images.length}`}
        style={{ position: "absolute", right: 20, bottom: isFullScreen ? PILL_BOTTOM_FULL : PILL_BOTTOM }}
        className="h-8 justify-center rounded-full bg-glass-darker px-3.5"
      >
        <AppText variant="labelMd" numeric className="text-on-scrim">
          {index + 1} / {images.length}
        </AppText>
      </View>
    </View>
  );
}
