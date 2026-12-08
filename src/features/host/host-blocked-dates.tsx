import { Ionicons } from "@expo/vector-icons";
import { useOrganization } from "@clerk/expo";
import { router } from "expo-router";
import { Fragment } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText } from "@/components/app-text";
import { Button } from "@/components/button";
import { useThemeColors } from "@/theme";

import { formatBlockRange, nightsLabel, selectionSummary } from "./blocked-dates-model";
import { canEditStays } from "./host-format";
import { HostBlockedCalendar } from "./host-blocked-calendar";
import { ErrorBlock, LoadingBlock } from "./host-states";
import { Banner } from "./host-stay-status-ui";
import { useHostBlocks, type HostBlocksController } from "./use-host-blocks";
import type { HostBlock } from "./types";

// host/stay/[id]/blocked: pick a range on the month calendar, block the nights, and remove any current
// block. A 409 from the server lists the conflicting ranges in a warn banner (step 14).

function Legend() {
  return (
    <View className="flex-row flex-wrap gap-3.5">
      <View className="flex-row items-center gap-1.5">
        <View className="h-3 w-3 rounded-full bg-primary-container" />
        <AppText variant="bodySm" className="text-on-surface-variant">
          Selected
        </AppText>
      </View>
      <View className="flex-row items-center gap-1.5">
        <View className="h-3 w-3 rounded-[4px] bg-surface-container-high" />
        <AppText variant="bodySm" className="text-on-surface-variant">
          Blocked
        </AppText>
      </View>
      <View className="flex-row items-center gap-1.5">
        <View className="h-3 w-3 rounded-[4px] bg-tertiary-fixed" />
        <AppText variant="bodySm" className="text-on-surface-variant">
          Booked
        </AppText>
      </View>
    </View>
  );
}

function blockNights(block: HostBlock): number {
  return selectionSummary({ checkIn: block.checkIn, checkOut: block.checkOut })?.nights ?? 0;
}

function BlockRow({ block, canEdit, isRemoving, onRemove }: { block: HostBlock; canEdit: boolean; isRemoving: boolean; onRemove: () => void }) {
  const colors = useThemeColors();
  return (
    <View className="flex-row items-center gap-3 px-4 py-3">
      <View className="h-11 w-11 items-center justify-center rounded-xl bg-surface-container">
        <Ionicons name="calendar-clear-outline" size={20} color={colors.onSurface} />
      </View>
      <View className="flex-1 gap-0.5">
        <AppText variant="headlineSm" numeric numberOfLines={1}>
          {formatBlockRange(block.checkIn, block.checkOut)}
        </AppText>
        <AppText variant="bodySm" className="text-on-surface-variant">
          {nightsLabel(blockNights(block))}
        </AppText>
      </View>
      {canEdit ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Remove block"
          accessibilityState={{ disabled: isRemoving }}
          disabled={isRemoving}
          onPress={onRemove}
          className={`h-11 w-11 items-center justify-center rounded-full bg-surface-container active:opacity-70 ${isRemoving ? "opacity-40" : ""}`}
        >
          <Ionicons name="trash-outline" size={20} color={colors.onSurface} />
        </Pressable>
      ) : null}
    </View>
  );
}

function BlockedDatesBody({ controller, canEdit }: { controller: HostBlocksController; canEdit: boolean }) {
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const summary = selectionSummary(controller.selection);
  const nights = summary?.nights ?? 0;

  return (
    <View className="flex-1 bg-surface">
      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-3.5 px-4"
        contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: 24 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View className="flex-row items-center gap-3">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            onPress={() => (router.canGoBack() ? router.back() : router.replace("/host"))}
            className="h-12 w-12 items-center justify-center rounded-full bg-surface-container active:opacity-70"
          >
            <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
          </Pressable>
          <View className="flex-1">
            <AppText variant="headlineMd" numberOfLines={1}>
              Blocked dates
            </AppText>
            <AppText variant="bodySm" className="text-on-surface-variant" numberOfLines={1}>
              {controller.title}
            </AppText>
          </View>
        </View>

        <AppText variant="bodyMd" className="text-on-surface-variant">
          Pick the nights guests cannot book. Booked nights cannot be blocked.
        </AppText>

        {controller.conflict ? (
          <Banner
            kind="warning"
            title={controller.conflict.kind === "conflict" ? "Those dates are already booked" : "Those nights cannot be blocked"}
            body={controller.conflict.message}
          />
        ) : null}

        <HostBlockedCalendar
          selection={controller.selection}
          blocked={controller.blocked}
          booked={controller.booked}
          today={controller.today}
          onTapDay={controller.onTapDay}
        />

        <Legend />

        {summary ? (
          <View className="flex-row items-center gap-2.5 rounded-xl bg-surface-container px-3.5 py-3">
            <Ionicons name="calendar-outline" size={20} color={colors.onSurfaceVariant} />
            <View className="flex-1">
              <AppText variant="headlineSm" numeric>
                {summary.range}
              </AppText>
              <AppText variant="bodySm" className="text-on-surface-variant">
                {nightsLabel(summary.nights)} selected
              </AppText>
            </View>
          </View>
        ) : null}

        <AppText variant="headlineMd" className="px-1" accessibilityRole="header">
          Current blocks
        </AppText>

        {controller.removeError ? (
          <AppText variant="bodySm" className="px-1 text-error" accessibilityLiveRegion="polite">
            {controller.removeError}
          </AppText>
        ) : null}

        {controller.blocks.length === 0 ? (
          <View className="items-center gap-1 rounded-2xl bg-surface-container-low px-4 py-6">
            <AppText variant="headlineSm">No blocked dates</AppText>
            <AppText variant="bodyMd" className="text-center text-on-surface-variant">
              Blocked nights show up here.
            </AppText>
          </View>
        ) : (
          <View className="overflow-hidden rounded-2xl border border-outline-variant bg-surface-container-lowest">
            {controller.blocks.map((block, index) => (
              <Fragment key={block.id}>
                {index > 0 ? <View className="mx-4 h-px bg-outline-variant" /> : null}
                <BlockRow block={block} canEdit={canEdit} isRemoving={controller.isRemoving} onRemove={() => void controller.removeBlock(block.id)} />
              </Fragment>
            ))}
          </View>
        )}
      </ScrollView>

      {canEdit ? (
        <View style={{ paddingBottom: insets.bottom + 12 }} className="border-t border-outline-variant bg-surface px-4 pt-3">
          <Button
            title={nights > 0 ? `Block ${nightsLabel(nights)}` : "Block nights"}
            size="lg"
            loading={controller.isSaving}
            disabled={nights === 0}
            onPress={() => void controller.addBlock()}
            leading={<Ionicons name="calendar-clear-outline" size={18} color={colors.onPrimaryContainer} />}
          />
        </View>
      ) : null}
    </View>
  );
}

export function HostBlockedDatesScreen({ stayId }: { stayId: string }) {
  const { membership } = useOrganization();
  const controller = useHostBlocks(stayId);
  const canEdit = canEditStays(membership?.role ?? "");

  if (controller.phase === "loading") return <LoadingBlock label="Loading blocked dates" />;
  if (controller.phase === "not-found") return <ErrorBlock code="not_found" onRetry={() => router.back()} />;
  if (controller.phase === "error") return <ErrorBlock code={controller.errorCode ?? "unexpected"} onRetry={controller.retry} />;

  return <BlockedDatesBody controller={controller} canEdit={canEdit} />;
}
