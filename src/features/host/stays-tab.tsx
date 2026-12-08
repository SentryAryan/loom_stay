import { Ionicons } from "@expo/vector-icons";
import { useOrganization } from "@clerk/expo";
import { Image } from "expo-image";
import { router } from "expo-router";
import { Fragment } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { AppText } from "@/components/app-text";
import { useThemeColors } from "@/theme";

import { canEditStays, isUpcomingBooking } from "./host-format";
import { ErrorBlock, LoadingBlock } from "./host-states";
import { STATUS_LABEL, StatusChip } from "./host-stay-status-ui";
import type { HostResource } from "./use-host-data";
import type { HostBooking, HostStayListItem } from "./types";

interface StaysTabProps {
  stays: HostResource<{ stays: HostStayListItem[] }> & { retry: () => void };
  bookings: HostResource<{ bookings: HostBooking[] }>;
  today: string;
}

/** A small "New" chip for a stay with no reviews yet (secondary-container, uppercase). */
function NewChip() {
  return (
    <View className="h-5 items-center justify-center rounded-full bg-secondary-container px-2">
      <AppText variant="labelSm" className="uppercase text-on-secondary-container">
        New
      </AppText>
    </View>
  );
}

function fixCount(issues: number): string {
  return `${issues} ${issues === 1 ? "thing" : "things"} to fix`;
}

function StayLine({
  stay,
  upcoming,
  canEdit,
}: {
  stay: HostStayListItem;
  upcoming: number;
  canEdit: boolean;
}) {
  const colors = useThemeColors();
  const place = [stay.city, stay.state].filter(Boolean).join(", ");
  const isNew = stay.reviewCount === 0;

  function open() {
    if (!canEdit) return;
    router.push({ pathname: "/host/stay/[id]", params: { id: stay.id } });
  }

  return (
    <Pressable
      accessibilityRole={canEdit ? "button" : undefined}
      accessibilityLabel={`${stay.title ?? "Stay"}, ${place}, ${STATUS_LABEL[stay.status]}`}
      disabled={!canEdit}
      onPress={open}
      className={`flex-row items-start gap-3.5 p-3 ${canEdit ? "active:opacity-70" : ""}`}
    >
      <View className="h-18 w-18 overflow-hidden rounded-xl bg-surface-container-high">
        {stay.imageUri ? (
          <Image source={{ uri: stay.imageUri }} contentFit="cover" accessibilityLabel={stay.imageAlt} style={StyleSheet.absoluteFill} />
        ) : null}
      </View>
      <View className="flex-1 gap-0.5">
        <AppText variant="headlineSm" numberOfLines={1}>
          {stay.title ?? "Untitled stay"}
        </AppText>
        <AppText variant="bodyMd" className="text-on-surface-variant" numberOfLines={1}>
          {place}
        </AppText>
        <View className="flex-row items-center gap-2.5">
          {isNew ? (
            <NewChip />
          ) : typeof stay.rating === "number" ? (
            <View className="flex-row items-center gap-1">
              <Ionicons name="star" size={14} color={colors.secondaryContainer} />
              <AppText variant="bodyMd" numeric>
                {stay.rating.toFixed(1)}
              </AppText>
            </View>
          ) : null}
          {typeof stay.pricePerNight === "number" ? (
            <AppText variant="bodyMd" numeric className="text-on-surface-variant">
              ${stay.pricePerNight} / night
            </AppText>
          ) : null}
        </View>
        <View className="mt-1 flex-row items-center gap-2">
          <StatusChip status={stay.status} />
          {stay.status === "live" && upcoming > 0 ? (
            <AppText variant="bodySm" numeric className="text-on-surface-variant">
              {upcoming} ahead
            </AppText>
          ) : stay.status === "needs_changes" && stay.issues.length > 0 ? (
            <AppText variant="bodySm" numeric className="text-on-surface-variant">
              {fixCount(stay.issues.length)}
            </AppText>
          ) : null}
        </View>
      </View>
      {canEdit ? (
        <Ionicons name="chevron-forward" size={20} color={colors.onSurfaceVariant} style={{ marginTop: 26 }} />
      ) : null}
    </Pressable>
  );
}

export function StaysTab({ stays, bookings, today }: StaysTabProps) {
  const { membership } = useOrganization();
  const colors = useThemeColors();
  const canEdit = canEditStays(membership?.role ?? "");
  const upcomingBookings = bookings.status === "ready" ? bookings.data.bookings.filter((b) => isUpcomingBooking(b, today)) : null;

  if (stays.status === "loading") return <LoadingBlock label="Loading your stays" />;
  if (stays.status === "error") return <ErrorBlock code={stays.code} onRetry={stays.retry} />;

  const list = stays.data.stays;

  if (list.length === 0) {
    return (
      <View className="items-center gap-3 rounded-2xl bg-surface-container-lowest px-5 py-8">
        <AppText variant="headlineLg" className="text-center" accessibilityRole="header">
          Add your first stay
        </AppText>
        <AppText variant="bodyMd" className="max-w-[290px] text-center text-on-surface-variant">
          Tell us about your place and add photos. We write the description and put it live when our checks pass.
        </AppText>
        {canEdit ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add your first stay"
            onPress={() => router.push("/host/stay/new")}
            className="mt-1 h-14 flex-row items-center justify-center gap-2 rounded-full bg-primary-container px-6 active:opacity-90"
          >
            <Ionicons name="add" size={18} color={colors.onPrimaryContainer} />
            <AppText variant="labelMd" className="font-bold text-on-primary-container">
              Add your first stay
            </AppText>
          </Pressable>
        ) : null}
        <AppText variant="bodySm" className="text-on-surface-variant">
          Takes about 5 minutes
        </AppText>
      </View>
    );
  }

  return (
    <View className="gap-3">
      <View className="flex-row items-center justify-between px-1">
        <AppText variant="headlineMd" accessibilityRole="header">
          Your stays
        </AppText>
        {canEdit ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add stay"
            onPress={() => router.push("/host/stay/new")}
            className="h-10 flex-row items-center gap-1.5 rounded-full bg-primary-container px-3.5 active:opacity-90"
          >
            <Ionicons name="add" size={18} color={colors.onPrimaryContainer} />
            <AppText variant="labelMd" className="font-bold text-on-primary-container">
              Add stay
            </AppText>
          </Pressable>
        ) : null}
      </View>
      <View className="overflow-hidden rounded-2xl border border-outline-variant bg-surface-container-lowest">
        {list.map((stay, index) => (
          <Fragment key={stay.id}>
            {index > 0 ? <View className="mx-3 h-px bg-outline-variant" /> : null}
            <StayLine stay={stay} upcoming={upcomingBookings?.filter((b) => b.propertyId === stay.id).length ?? 0} canEdit={canEdit} />
          </Fragment>
        ))}
      </View>
      <AppText variant="bodySm" className="px-1 text-on-surface-variant">
        {canEdit ? "Tap a stay to edit it, pause it or block dates." : "Your company's stays. You can view them but not edit them."}
      </AppText>
    </View>
  );
}
