import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import type { ComponentProps, ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Switch, TextInput, View } from "react-native";

import { AppText } from "@/components/app-text";
import { useThemeColors } from "@/theme";

import { AMENITY_LABELS, AMENITY_ORDER, type StayAmenity, type StayImage } from "./stay-form";

type IconName = ComponentProps<typeof Ionicons>["name"];

// The pieces of the host stay form that the two stay screens share, drawn from the approved designs.

interface SectionProps {
  number: number;
  title: string;
  subtitle?: string;
  children: ReactNode;
  error?: string | null;
}

/** A numbered section card (Basics, Place, ...). */
export function StaySection({ number, title, subtitle, children, error }: SectionProps) {
  const colors = useThemeColors();
  return (
    <View className="gap-3.5 rounded-2xl border border-outline-variant bg-surface-container-lowest p-4">
      <View className="flex-row items-center gap-2.5">
        <View className="h-6 w-6 items-center justify-center rounded-full bg-primary-fixed">
          <AppText variant="labelSm" className="text-on-primary-fixed font-extrabold">
            {number}
          </AppText>
        </View>
        <View className="flex-1">
          <AppText variant="headlineSm">{title}</AppText>
          {subtitle ? (
            <AppText variant="bodySm" className="text-on-surface-variant">
              {subtitle}
            </AppText>
          ) : null}
        </View>
      </View>
      {children}
      {error ? (
        <View className="flex-row items-center gap-1.5" accessibilityLiveRegion="polite">
          <Ionicons name="alert-circle-outline" size={14} color={colors.error} />
          <AppText variant="bodySm" className="flex-1 text-error">
            {error}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

interface LabeledFieldProps {
  label: string;
  children: ReactNode;
  error?: string | null;
}

/** A label above a 52 px bordered field, with an inline error under it (matches the designs). */
export function LabeledField({ label, children, error }: LabeledFieldProps) {
  const colors = useThemeColors();
  return (
    <View className="gap-1.5">
      <AppText variant="labelMd">{label}</AppText>
      {children}
      {error ? (
        <View className="flex-row items-center gap-1.5" accessibilityLiveRegion="polite">
          <Ionicons name="alert-circle-outline" size={14} color={colors.error} />
          <AppText variant="bodySm" className="flex-1 text-error">
            {error}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

interface FormTextInputProps {
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  keyboardType?: "default" | "number-pad" | "decimal-pad";
  editable?: boolean;
  error?: boolean;
  accessibilityLabel: string;
  prefix?: string;
  suffix?: string;
  maxLength?: number;
}

/** A single-line input in the design's 52 px bordered box, with optional $ prefix and unit suffix. */
export function FormTextInput({
  value,
  onChangeText,
  placeholder,
  keyboardType = "default",
  editable = true,
  error = false,
  accessibilityLabel,
  prefix,
  suffix,
  maxLength,
}: FormTextInputProps) {
  const colors = useThemeColors();
  return (
    <View
      className={`min-h-13 flex-row items-center gap-2 rounded-md border bg-surface-container-lowest px-3.5 ${error ? "border-2 border-error" : "border-outline"} ${editable ? "" : "opacity-60"}`}
    >
      {prefix ? (
        <AppText variant="bodyMd" className="text-on-surface-variant">
          {prefix}
        </AppText>
      ) : null}
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.onSurfaceVariant}
        keyboardType={keyboardType}
        editable={editable}
        maxLength={maxLength}
        accessibilityLabel={accessibilityLabel}
        selectionColor={colors.primaryContainer}
        className="type-body-md flex-1 p-0 text-on-surface"
      />
      {suffix ? (
        <AppText variant="bodyMd" className="text-on-surface-variant">
          {suffix}
        </AppText>
      ) : null}
    </View>
  );
}

interface StepperProps {
  label: string;
  hint?: string;
  value: number;
  step: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  isDecimal?: boolean;
}

/** A label with embedded minus / value / plus, e.g. Guests 6. */
export function Stepper({ label, hint, value, step, min, max, onChange, disabled = false, isDecimal = false }: StepperProps) {
  const colors = useThemeColors();
  const atMin = value <= min;
  const atMax = value >= max;
  const shown = isDecimal ? value.toFixed(value % 1 === 0 ? 0 : 1) : String(value);

  function bump(delta: number) {
    const next = Math.min(max, Math.max(min, Math.round((value + delta) * 10) / 10));
    if (next !== value) onChange(next);
  }

  return (
    <View className="flex-row items-center justify-between gap-3">
      <View className="flex-1">
        <AppText variant="headlineSm">{label}</AppText>
        {hint ? (
          <AppText variant="bodySm" className="text-on-surface-variant">
            {hint}
          </AppText>
        ) : null}
      </View>
      <View className="flex-row items-center gap-3.5">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Fewer ${label.toLowerCase()}`}
          accessibilityState={{ disabled: disabled || atMin }}
          disabled={disabled || atMin}
          onPress={() => bump(-step)}
          className={`h-10 w-10 items-center justify-center rounded-full border border-outline active:opacity-70 ${disabled || atMin ? "opacity-40" : ""}`}
        >
          <Ionicons name="remove" size={18} color={colors.onSurface} />
        </Pressable>
        <AppText variant="headlineSm" numeric className="min-w-6 text-center">
          {shown}
        </AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`More ${label.toLowerCase()}`}
          accessibilityState={{ disabled: disabled || atMax }}
          disabled={disabled || atMax}
          onPress={() => bump(step)}
          className={`h-10 w-10 items-center justify-center rounded-full border border-outline active:opacity-70 ${disabled || atMax ? "opacity-40" : ""}`}
        >
          <Ionicons name="add" size={18} color={colors.onSurface} />
        </Pressable>
      </View>
    </View>
  );
}

interface ChoiceChipProps {
  label: string;
  isSelected: boolean;
  onPress: () => void;
  icon?: IconName;
  disabled?: boolean;
}

/** A 40 px pill chip: selected uses primary-container, matching the design. */
export function ChoiceChip({ label, isSelected, onPress, icon, disabled = false }: ChoiceChipProps) {
  const colors = useThemeColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: isSelected, disabled }}
      disabled={disabled}
      onPress={onPress}
      className={`h-10 flex-row items-center gap-1.5 rounded-full px-3.5 active:opacity-80 ${isSelected ? "bg-primary-container" : "bg-surface-container"} ${disabled ? "opacity-40" : ""}`}
    >
      {icon ? <Ionicons name={icon} size={16} color={isSelected ? colors.onPrimaryContainer : colors.onSurface} /> : null}
      <AppText variant="labelMd" className={isSelected ? "text-on-primary-container" : ""}>
        {label}
      </AppText>
    </Pressable>
  );
}

/** The marked map placeholder (the design marks the map as a placeholder; no location dependency). */
export function MapPlaceholder() {
  const colors = useThemeColors();
  return (
    <View
      accessibilityRole="image"
      accessibilityLabel="Map placeholder"
      className="h-24 items-center justify-center overflow-hidden rounded-md border border-outline-variant"
    >
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { experimental_backgroundImage: `linear-gradient(135deg, ${colors.surfaceContainer}, ${colors.tertiaryFixedLow})` },
        ]}
      />
      <Ionicons name="location" size={32} color={colors.primaryContainer} />
    </View>
  );
}

interface AmenityChipsProps {
  selected: readonly StayAmenity[];
  onToggle: (id: StayAmenity) => void;
  disabled?: boolean;
}

const AMENITY_ICONS: Partial<Record<StayAmenity, IconName>> = {
  wifi: "wifi",
  fireplace: "flame-outline",
  "hot-tub": "thermometer-outline",
  pool: "water-outline",
  workspace: "laptop-outline",
  parking: "car-outline",
  kitchen: "restaurant-outline",
};

export function AmenityChips({ selected, onToggle, disabled = false }: AmenityChipsProps) {
  return (
    <View className="flex-row flex-wrap gap-2">
      {AMENITY_ORDER.map((id) => (
        <ChoiceChip
          key={id}
          label={AMENITY_LABELS[id]}
          icon={AMENITY_ICONS[id]}
          isSelected={selected.includes(id)}
          disabled={disabled}
          onPress={() => onToggle(id)}
        />
      ))}
    </View>
  );
}

interface PhotoGridProps {
  images: readonly StayImage[];
  onChange: (images: StayImage[]) => void;
  onAdd: () => void;
  disabled?: boolean;
  isUploading?: boolean;
}

/** Three-column photo grid: cover badge, remove, per-photo alt, and an add tile. */
export function PhotoGrid({ images, onChange, onAdd, disabled = false, isUploading = false }: PhotoGridProps) {
  const colors = useThemeColors();

  function removeAt(index: number) {
    onChange(images.filter((_, i) => i !== index));
  }

  function setAlt(index: number, alt: string) {
    onChange(images.map((image, i) => (i === index ? { ...image, alt } : image)));
  }

  return (
    <View className="gap-3.5">
      <View className="flex-row flex-wrap" style={{ gap: 8 }}>
        {images.map((image, index) => (
          <View key={image.assetId} style={{ width: `${100 / 3 - 2}%` }}>
            <View className="aspect-square overflow-hidden rounded-md bg-surface-container-high">
              {image.url ? (
                <Image source={{ uri: image.url }} contentFit="cover" style={StyleSheet.absoluteFill} accessibilityLabel={image.alt || undefined} />
              ) : (
                <View className="flex-1 items-center justify-center">
                  <Ionicons name="image-outline" size={26} color={colors.onSurfaceVariant} />
                </View>
              )}
              {index === 0 ? (
                <View className="absolute left-1.5 top-1.5 h-5 justify-center rounded-full bg-glass px-2">
                  <AppText variant="labelSm" className="text-on-surface">
                    Cover
                  </AppText>
                </View>
              ) : null}
              {!disabled ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove photo ${index + 1}`}
                  onPress={() => removeAt(index)}
                  className="absolute right-1.5 top-1.5 h-6 w-6 items-center justify-center rounded-full bg-glass active:opacity-70"
                >
                  <Ionicons name="close" size={14} color={colors.onSurface} />
                </Pressable>
              ) : null}
            </View>
          </View>
        ))}

        {images.length < 24 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add photos"
            disabled={disabled || isUploading}
            onPress={onAdd}
            className={`aspect-square items-center justify-center gap-1 rounded-md border-2 border-dashed border-outline active:opacity-70 ${disabled || isUploading ? "opacity-40" : ""}`}
            style={{ width: `${100 / 3 - 2}%` }}
          >
            {isUploading ? (
              <ActivityIndicator color={colors.onSurfaceVariant} />
            ) : (
              <>
                <Ionicons name="camera-outline" size={22} color={colors.onSurfaceVariant} />
                <AppText variant="bodySm" className="text-on-surface-variant">
                  Add photos
                </AppText>
              </>
            )}
          </Pressable>
        ) : null}
      </View>

      {images.map((image, index) => (
        <LabeledField key={image.assetId} label={index === 0 ? "Describe the cover photo" : `Describe photo ${index + 1}`}>
          <FormTextInput
            value={image.alt}
            onChangeText={(alt) => setAlt(index, alt)}
            placeholder="What does this photo show?"
            editable={!disabled}
            maxLength={200}
            accessibilityLabel={`Photo ${index + 1} description`}
          />
        </LabeledField>
      ))}
    </View>
  );
}

interface ToggleRowProps {
  label: string;
  hint?: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
}

/** The Pets allowed switch, tinted from the design tokens. */
export function ToggleRow({ label, hint, value, onValueChange, disabled = false }: ToggleRowProps) {
  const colors = useThemeColors();
  return (
    <View className="flex-row items-center justify-between gap-3">
      <View className="flex-1">
        <AppText variant="headlineSm">{label}</AppText>
        {hint ? (
          <AppText variant="bodySm" className="text-on-surface-variant">
            {hint}
          </AppText>
        ) : null}
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        disabled={disabled}
        accessibilityLabel={label}
        trackColor={{ false: colors.surfaceContainerHigh, true: colors.primaryContainer }}
        thumbColor={value ? colors.onPrimaryContainer : colors.surfaceContainerLowest}
        ios_backgroundColor={colors.surfaceContainerHigh}
      />
    </View>
  );
}
