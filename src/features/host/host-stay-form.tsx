import { Ionicons } from "@expo/vector-icons";
import { useRef, useState } from "react";
import { Pressable, ScrollView, View, type ScrollViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText } from "@/components/app-text";
import { Button } from "@/components/button";
import { useThemeColors } from "@/theme";

import { AmenityChips, ChoiceChip, FormTextInput, LabeledField, MapPlaceholder, PhotoGrid, StaySection, Stepper, ToggleRow } from "./host-stay-fields";
import { Banner, IssuesBanner, MiniButton, StatusChip } from "./host-stay-status-ui";
import { CATEGORY_LABELS, exampleStayCost, toggleAmenity, type StayForm, type StayFormErrors } from "./stay-form";
import { saveButtonTitle, saveNote, statusBanner, type StayFormSection } from "./stay-status";
import { STAY_CATEGORIES } from "./stay-consts";
import type { StayIssue, StayStatus } from "./types";

// One screen for both host/stay/new and host/stay/[id]: the sectioned form, the status banner, and the
// sticky save bar, exactly as the approved designs show them. The controller owns the data.

interface HostStayFormProps {
  title: string;
  subtitle: string;
  status: StayStatus | "new";
  issues: readonly StayIssue[];
  isLive: boolean;
  form: StayForm;
  errors: StayFormErrors;
  isSaving: boolean;
  isPausing: boolean;
  saveError: string | null;
  isOwner: boolean;
  canEdit: boolean;
  isUploading: boolean;
  onPrivacyNote: string;
  onEdit: (patch: Partial<StayForm>) => void;
  onSave: () => void;
  onPause: () => void;
  onResume: () => void;
  onOpenBlocked: () => void;
  onAddPhoto: () => void;
  onBack: () => void;
}

export function HostStayForm({
  title,
  subtitle,
  status,
  issues,
  isLive,
  form,
  errors,
  isSaving,
  isPausing,
  saveError,
  isOwner,
  canEdit,
  isUploading,
  onPrivacyNote,
  onEdit,
  onSave,
  onPause,
  onResume,
  onOpenBlocked,
  onAddPhoto,
  onBack,
}: HostStayFormProps) {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const [sectionY, setSectionY] = useState<Partial<Record<StayFormSection, number>>>({});

  const isPublishing = status === "publishing";
  const isPaused = status === "paused";
  const disabled = !canEdit || isSaving || isPublishing;
  const cost = exampleStayCost(form);
  const banner = status !== "new" ? statusBanner(status, issues.length, isLive) : null;

  function jumpTo(section: StayFormSection) {
    const y = sectionY[section];
    if (y !== undefined) scrollRef.current?.scrollTo({ y: Math.max(0, y - 12), animated: true });
  }

  function remember(section: StayFormSection) {
    return (event: { nativeEvent: { layout: { y: number } } }) => {
      setSectionY((current) => ({ ...current, [section]: event.nativeEvent.layout.y }));
    };
  }

  return (
    <View className="flex-1 bg-surface">
      <ScrollView
        ref={scrollRef}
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
            onPress={onBack}
            className="h-12 w-12 items-center justify-center rounded-full bg-surface-container active:opacity-70"
          >
            <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
          </Pressable>
          <View className="flex-1">
            <AppText variant="headlineMd" numberOfLines={1}>
              {title}
            </AppText>
            <AppText variant="bodySm" className="text-on-surface-variant" numberOfLines={1}>
              {subtitle}
            </AppText>
          </View>
          {status !== "new" ? <StatusChip status={status} /> : null}
        </View>

        {banner ? (
          status === "needs_changes" && issues.length > 0 ? (
            <IssuesBanner issues={issues} isLive={isLive} onJump={jumpTo} />
          ) : (
            <Banner kind={banner.kind} title={banner.title} body={banner.body}>
              {status === "live" && canEdit ? (
                <View className="flex-row gap-2.5">
                  <MiniButton icon="pause" label="Pause stay" onPress={onPause} disabled={isPausing} tone="success" />
                  <MiniButton icon="calendar-clear-outline" label="Blocked dates" onPress={onOpenBlocked} tone="success" />
                </View>
              ) : status === "paused" && canEdit ? (
                <View className="flex-row">
                  <MiniButton icon="play" label="Resume stay" onPress={onResume} disabled={isSaving} tone="neutral" />
                </View>
              ) : null}
            </Banner>
          )
        ) : null}

        <View className={isPublishing ? "gap-3.5 opacity-55" : "gap-3.5"}>
          <View onLayout={remember("basics")}>
            <StaySection number={1} title="Basics" subtitle="What guests see first" error={errors.title ?? errors.category}>
              <LabeledField label="Title" error={errors.title}>
                <FormTextInput
                  value={form.title}
                  onChangeText={(title) => onEdit({ title })}
                  placeholder="Lakeside A-Frame Cabin"
                  editable={!disabled}
                  maxLength={100}
                  error={!!errors.title}
                  accessibilityLabel="Title"
                />
              </LabeledField>
              <View className="gap-2">
                <AppText variant="labelMd">Type of stay</AppText>
                <View className="flex-row flex-wrap gap-2">
                  {STAY_CATEGORIES.map((category) => (
                    <ChoiceChip
                      key={category}
                      label={CATEGORY_LABELS[category]}
                      isSelected={form.category === category}
                      disabled={disabled}
                      onPress={() => onEdit({ category })}
                    />
                  ))}
                </View>
              </View>
              <View className="flex-row items-start gap-1.5">
                <Ionicons name="information-circle-outline" size={14} color={colors.onSurfaceVariant} style={{ marginTop: 1 }} />
                <AppText variant="bodySm" className="flex-1 text-on-surface-variant">
                  We write the description and highlights from the details you enter. You do not type them.
                </AppText>
              </View>
            </StaySection>
          </View>

          <View onLayout={remember("place")}>
            <StaySection number={2} title="Place" subtitle="Where the stay is" error={errors.city ?? errors.region ?? errors.country ?? errors.location}>
              <LabeledField label="City" error={errors.city}>
                <FormTextInput
                  value={form.city}
                  onChangeText={(city) => onEdit({ city })}
                  placeholder="Lake Tahoe"
                  editable={!disabled}
                  maxLength={80}
                  error={!!errors.city}
                  accessibilityLabel="City"
                />
              </LabeledField>
              <View className="flex-row gap-2.5">
                <View className="flex-1">
                  <LabeledField label="Region" error={errors.region}>
                    <FormTextInput
                      value={form.region}
                      onChangeText={(region) => onEdit({ region })}
                      placeholder="California"
                      editable={!disabled}
                      maxLength={80}
                      error={!!errors.region}
                      accessibilityLabel="Region"
                    />
                  </LabeledField>
                </View>
                <View className="flex-1">
                  <LabeledField label="Country" error={errors.country}>
                    <FormTextInput
                      value={form.country}
                      onChangeText={(country) => onEdit({ country })}
                      placeholder="United States"
                      editable={!disabled}
                      maxLength={80}
                      error={!!errors.country}
                      accessibilityLabel="Country"
                    />
                  </LabeledField>
                </View>
              </View>
              <View className="gap-1.5">
                <AppText variant="labelMd">Pin on the map</AppText>
                <MapPlaceholder />
                <View className="flex-row gap-2.5">
                  <View className="flex-1">
                    <FormTextInput
                      value={form.latitude}
                      onChangeText={(latitude) => onEdit({ latitude })}
                      placeholder="Latitude"
                      keyboardType="decimal-pad"
                      editable={!disabled}
                      error={!!errors.location}
                      accessibilityLabel="Latitude"
                    />
                  </View>
                  <View className="flex-1">
                    <FormTextInput
                      value={form.longitude}
                      onChangeText={(longitude) => onEdit({ longitude })}
                      placeholder="Longitude"
                      keyboardType="decimal-pad"
                      editable={!disabled}
                      error={!!errors.location}
                      accessibilityLabel="Longitude"
                    />
                  </View>
                </View>
                <View className="flex-row items-center justify-end">
                  <View className="h-10 flex-row items-center gap-1.5 rounded-full border-2 border-on-surface/40 px-4 opacity-60">
                    <Ionicons name="locate-outline" size={16} color={colors.onSurface} />
                    <AppText variant="labelMd">Use my location · soon</AppText>
                  </View>
                </View>
                {errors.location ? (
                  <AppText variant="bodySm" className="text-error">
                    {errors.location}
                  </AppText>
                ) : null}
              </View>
            </StaySection>
          </View>

          <View onLayout={remember("guests")}>
            <StaySection number={3} title="Guests and rooms">
              <Stepper label="Guests" hint="Maximum" value={form.maxGuests} step={1} min={1} max={30} onChange={(maxGuests) => onEdit({ maxGuests })} disabled={disabled} />
              <View className="h-px bg-outline-variant" />
              <Stepper label="Bedrooms" value={form.bedrooms} step={1} min={0} max={20} onChange={(bedrooms) => onEdit({ bedrooms })} disabled={disabled} />
              <View className="h-px bg-outline-variant" />
              <Stepper label="Beds" value={form.beds} step={1} min={1} max={40} onChange={(beds) => onEdit({ beds })} disabled={disabled} />
              <View className="h-px bg-outline-variant" />
              <Stepper label="Bathrooms" value={form.baths} step={0.5} min={0.5} max={20} onChange={(baths) => onEdit({ baths })} disabled={disabled} isDecimal />
              <View className="h-px bg-outline-variant" />
              <ToggleRow label="Pets allowed" hint="Guests can bring pets" value={form.petsAllowed} onValueChange={(petsAllowed) => onEdit({ petsAllowed })} disabled={disabled} />
            </StaySection>
          </View>

          <View onLayout={remember("amenities")}>
            <StaySection number={4} title="Amenities" subtitle="Pick everything that is true">
              <AmenityChips selected={form.amenities} onToggle={(id) => onEdit({ amenities: toggleAmenity(form.amenities, id) })} disabled={disabled} />
            </StaySection>
          </View>

          <View onLayout={remember("price")}>
            <StaySection number={5} title="Price" error={errors.nightlyPrice ?? errors.cleaningFee ?? errors.minNights}>
              <View className="flex-row gap-2.5">
                <View className="flex-1">
                  <LabeledField label="Nightly price" error={errors.nightlyPrice}>
                    <FormTextInput
                      value={form.nightlyPrice}
                      onChangeText={(nightlyPrice) => onEdit({ nightlyPrice })}
                      placeholder="240"
                      prefix="$"
                      suffix="/ night"
                      keyboardType="decimal-pad"
                      editable={!disabled}
                      error={!!errors.nightlyPrice}
                      accessibilityLabel="Nightly price"
                    />
                  </LabeledField>
                </View>
                <View className="flex-1">
                  <LabeledField label="Cleaning fee" error={errors.cleaningFee}>
                    <FormTextInput
                      value={form.cleaningFee}
                      onChangeText={(cleaningFee) => onEdit({ cleaningFee })}
                      placeholder="60"
                      prefix="$"
                      keyboardType="decimal-pad"
                      editable={!disabled}
                      error={!!errors.cleaningFee}
                      accessibilityLabel="Cleaning fee"
                    />
                  </LabeledField>
                </View>
              </View>
              <LabeledField label="Minimum nights" error={errors.minNights}>
                <FormTextInput
                  value={form.minNights}
                  onChangeText={(minNights) => onEdit({ minNights })}
                  placeholder="2"
                  suffix="nights"
                  keyboardType="number-pad"
                  editable={!disabled}
                  error={!!errors.minNights}
                  accessibilityLabel="Minimum nights"
                />
              </LabeledField>
              <View className="flex-row items-center justify-between rounded-md bg-surface-container px-3.5 py-3">
                <AppText variant="bodyMd" className="text-on-surface-variant">
                  {cost ? `A ${cost.nights} night stay costs a guest` : "A stay costs a guest"}
                </AppText>
                <AppText variant="headlineSm" numeric>
                  {cost ? `$${cost.total.toLocaleString("en-US")}` : "–"}
                </AppText>
              </View>
            </StaySection>
          </View>

          <View onLayout={remember("photos")}>
            <StaySection number={6} title="Photos" subtitle={`${form.images.length} of 24 · the first photo is the cover`} error={errors.images}>
              <PhotoGrid
                images={form.images}
                onChange={(images) => onEdit({ images })}
                onAdd={onAddPhoto}
                disabled={disabled}
                isUploading={isUploading}
              />
              <AppText variant="bodySm" className="text-on-surface-variant">
                Helps guests who use a screen reader. Needed for every photo.
              </AppText>
            </StaySection>
          </View>
        </View>

        <AppText variant="bodySm" className="px-1 text-on-surface-variant">
          {onPrivacyNote}
        </AppText>
      </ScrollView>

      <View style={{ paddingBottom: insets.bottom + 12 }} className="gap-2 border-t border-outline-variant bg-surface px-4 pt-3">
        {saveError ? (
          <AppText variant="bodySm" className="text-center text-error" accessibilityLiveRegion="polite">
            {saveError}
          </AppText>
        ) : null}
        <AppText variant="bodySm" className="text-center text-on-surface-variant">
          {isPaused ? "Resuming runs the same checks as a new stay." : saveNote(isLive)}
        </AppText>
        {canEdit ? (
          <View className="flex-row gap-2.5">
            {isPaused ? (
              <Button title="Save changes" variant="secondary" size="lg" className="flex-1" loading={isSaving} disabled={isPublishing} onPress={onSave} />
            ) : (
              <Button
                title={saveButtonTitle(status)}
                size="lg"
                className="flex-1"
                loading={isSaving || isPublishing}
                disabled={isPublishing}
                onPress={onSave}
              />
            )}
          </View>
        ) : null}
      </View>
    </View>
  );
}
