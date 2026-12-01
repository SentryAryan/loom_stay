import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, Share, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText } from "@/components/app-text";
import { Button } from "@/components/button";
import { posthog } from "@/config/posthog";
import { useFavorites } from "@/features/stays/favorites";
import { useThemeColors } from "@/theme";

import { AMENITIES_SHOWN, amenityFor } from "./amenities";
import { DisclosureCard } from "./disclosure-card";
import { Gallery, HERO_HEIGHT } from "./gallery";
import { HostRow } from "./host-row";
import { PolicyText } from "./policy-text";
import { PRICE_BAR_HEIGHT, PriceBar } from "./price-bar";
import type { StayDetails } from "./sanity-stay-details";
import { useStayDetails } from "./use-stay-details";

const BOOK_MESSAGE_MS = 3000;

function goBack() {
  if (router.canGoBack()) router.back();
  else router.navigate("/home");
}

function HeroButton({ label, icon, onPress }: { label: string; icon: "chevron-back" | "share-outline" | "heart" | "heart-outline"; onPress: () => void }) {
  const colors = useThemeColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className="size-13 items-center justify-center rounded-full bg-surface-container-lowest transition-transform duration-150 active:scale-95"
    >
      <Ionicons name={icon} size={22} color={icon === "heart" ? colors.primaryContainer : colors.onSurface} />
    </Pressable>
  );
}

function Notice({ title, onRetry }: { title: string; onRetry?: () => void }) {
  return (
    <View accessibilityLiveRegion="polite" className="items-center gap-md px-5 pt-xl">
      <AppText variant="headlineMd" className="text-center">
        {title}
      </AppText>
      <Button title={onRetry ? "Try again" : "Back to stays"} variant="secondary" onPress={onRetry ?? goBack} />
    </View>
  );
}

function Skeleton() {
  return (
    <View aria-hidden className="gap-3.5 px-5 pt-lg">
      <View className="h-15 w-3/4 rounded-lg bg-surface-container-high" />
      <View className="h-5 w-1/2 rounded-lg bg-surface-container-high" />
      <View className="h-20 rounded-2xl bg-surface-container-high" />
      <View className="h-17 rounded-2xl bg-surface-container-high" />
    </View>
  );
}

export function StayDetailsScreen({ id, from }: { id: string; from?: string }) {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const { status, stay, retry } = useStayDetails(id);
  const { favorites, toggleFavorite } = useFavorites();
  const [open, setOpen] = useState<"cancellation" | "house_rules" | null>(null);
  const [bookMessage, setBookMessage] = useState(false);

  // One event per opened stay, even with StrictMode's double effect. No typed text, no personal data.
  const reportedOpen = useRef<string | null>(null);
  const reportedFailure = useRef<string | null>(null);
  useEffect(() => {
    if (status === "ready" && reportedOpen.current !== id) {
      reportedOpen.current = id;
      const source = from === "home" || from === "search" ? from : "link";
      posthog?.capture("stay_opened", { stay_id: id, source, category: stay.category });
    }
    if ((status === "error" || status === "not-found") && reportedFailure.current !== `${id}:${status}`) {
      reportedFailure.current = `${id}:${status}`;
      posthog?.capture("stay_details_failed", { reason: status === "error" ? "error" : "not_found" });
    }
  }, [from, id, stay, status]);

  useEffect(() => {
    if (!bookMessage) return;
    const timer = setTimeout(() => setBookMessage(false), BOOK_MESSAGE_MS);
    return () => clearTimeout(timer);
  }, [bookMessage]);

  const isFavorite = favorites.has(id);

  async function handleShare(details: StayDetails) {
    try {
      await Share.share({ message: `${details.title}, ${details.place}` });
    } catch {
      // Sharing is not available everywhere (web without navigator.share): nothing to do.
    }
  }

  function toggle(policy: "cancellation" | "house_rules") {
    const isOpen = open !== policy;
    posthog?.capture("stay_policy_toggled", { stay_id: id, policy, is_open: isOpen });
    setOpen(isOpen ? policy : null);
  }

  function handleBook() {
    posthog?.capture("stay_book_tapped", { stay_id: id });
    setBookMessage(true);
  }

  const amenityItems = (stay?.amenityIds ?? [])
    .map((amenityId) => ({ id: amenityId, ...amenityFor(amenityId) }))
    .filter((a): a is { id: string; label: string; icon: NonNullable<ReturnType<typeof amenityFor>>["icon"] } => !!a.label)
    .slice(0, AMENITIES_SHOWN);

  return (
    <View className="flex-1 bg-surface">
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: PRICE_BAR_HEIGHT + insets.bottom + 24 }}
      >
        <View>
          {stay ? (
            <Gallery images={stay.images} />
          ) : (
            <View style={{ height: HERO_HEIGHT }} className="bg-surface-container-high" />
          )}
          <View
            pointerEvents="box-none"
            className="absolute inset-x-5 flex-row items-center justify-between"
            style={{ top: insets.top + 20 }}
          >
            <HeroButton label="Go back" icon="chevron-back" onPress={goBack} />
            {stay ? (
              <View className="flex-row gap-2.5">
                <HeroButton label="Share" icon="share-outline" onPress={() => void handleShare(stay)} />
                <HeroButton
                  label={isFavorite ? "Remove from favorites" : "Save to favorites"}
                  icon={isFavorite ? "heart" : "heart-outline"}
                  onPress={() => toggleFavorite(id, "details")}
                />
              </View>
            ) : null}
          </View>
        </View>

        <View className="-mt-6 gap-3.5 rounded-t-xl bg-surface px-5 pt-lg">
          {status === "loading" && <Skeleton />}
          {status === "error" && <Notice title="Couldn't load this stay" onRetry={retry} />}
          {status === "not-found" && <Notice title="We couldn't find this stay" />}
          {stay ? (
            <>
              <View className="flex-row items-start justify-between gap-3">
                <View className="flex-1 gap-1.5">
                  <AppText variant="headline2xl" accessibilityRole="header">
                    {stay.title}
                  </AppText>
                  <View className="flex-row items-center gap-1.5">
                    <Ionicons name="location-outline" size={18} color={colors.onSurface} />
                    <AppText variant="headlineSm" className="font-medium">
                      {stay.place}
                    </AppText>
                  </View>
                </View>
                <View
                  accessible
                  accessibilityLabel={`Rated ${stay.rating.toFixed(1)} from ${stay.reviewCount} reviews`}
                  className="items-center rounded-lg bg-surface-container px-4 py-2"
                >
                  <View className="flex-row items-center gap-1">
                    <Ionicons name="star" size={18} color={colors.secondaryContainer} />
                    <AppText variant="priceDisplay" numeric>
                      {stay.rating.toFixed(1)}
                    </AppText>
                  </View>
                  <AppText variant="labelMd" numeric className="text-on-surface-variant">
                    ({stay.reviewCount})
                  </AppText>
                </View>
              </View>

              {amenityItems.length > 0 && (
                <View className="flex-row justify-between border-b border-surface-container-high pb-3.5 pt-1">
                  {amenityItems.map((amenity) => (
                    <View key={amenity.id} className="items-center gap-1.5">
                      <Ionicons name={amenity.icon} size={26} color={colors.onSurface} />
                      <AppText variant="labelMd">{amenity.label}</AppText>
                    </View>
                  ))}
                </View>
              )}

              {(stay.houseRules || stay.checkInOut) && (
                <DisclosureCard
                  icon="chatbox-ellipses-outline"
                  tile
                  title="Ask about policies"
                  subtitle="Cancellation, house rules, pets, check-in and more."
                  isOpen={open === "house_rules"}
                  onToggle={() => toggle("house_rules")}
                >
                  {stay.houseRules && <PolicyText policy={stay.houseRules} />}
                  {stay.checkInOut && <PolicyText policy={stay.checkInOut} />}
                </DisclosureCard>
              )}

              {stay.cancellation && (
                <DisclosureCard
                  icon="document-text-outline"
                  title={stay.cancellation.title}
                  subtitle={stay.cancellation.summary}
                  isOpen={open === "cancellation"}
                  onToggle={() => toggle("cancellation")}
                >
                  <PolicyText policy={stay.cancellation} />
                </DisclosureCard>
              )}

              {stay.host && <HostRow host={stay.host} />}

              <View className="gap-sm border-t border-surface-container-high pt-md">
                <AppText variant="headlineLg">About this stay</AppText>
                <AppText variant="bodyLg" className="text-on-surface-variant">
                  {stay.description}
                </AppText>
                {stay.facts ? <AppText variant="headlineSm">{stay.facts}</AppText> : null}
                {stay.highlights.map((highlight) => (
                  <AppText key={highlight} variant="bodyMd">
                    {"•"} {highlight}
                  </AppText>
                ))}
              </View>
            </>
          ) : null}
        </View>
      </ScrollView>

      {stay ? (
        <>
          {bookMessage && (
            <View
              accessibilityLiveRegion="polite"
              className="absolute inset-x-5 items-center"
              style={{ bottom: PRICE_BAR_HEIGHT + insets.bottom + 12 }}
            >
              <View className="rounded-full bg-inverse-surface px-5 py-3">
                <AppText variant="headlineSm" className="text-inverse-on-surface">
                  Booking is coming soon
                </AppText>
              </View>
            </View>
          )}
          <PriceBar
            pricePerNight={stay.pricePerNight}
            total={stay.total}
            minNights={stay.minNights}
            onBook={handleBook}
          />
        </>
      ) : null}
    </View>
  );
}
