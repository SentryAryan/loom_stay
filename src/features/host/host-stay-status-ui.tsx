import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";

import { AppText } from "@/components/app-text";
import { useThemeColors } from "@/theme";

import { describeIssue, type StayFormSection } from "./stay-status";
import type { StayIssue, StayStatus } from "./types";

type IconName = ComponentProps<typeof Ionicons>["name"];

// The status pill the header and the Stays tab share, and the banners the stay screen shows. Drawn from
// the approved designs with existing tokens (plus on-warning-container / on-info-container).

type ChipColorKey = "onSuccessContainer" | "onInfoContainer" | "onWarningContainer" | "onSurfaceVariant";

interface ChipStyle {
  container: string;
  text: string;
  icon?: IconName;
  spinningDot?: boolean;
  colorKey: ChipColorKey;
}

const STATUS_CHIP: Record<StayStatus, ChipStyle> = {
  live: { container: "bg-success-container", text: "text-on-success-container", icon: "checkmark", colorKey: "onSuccessContainer" },
  publishing: { container: "bg-info-container", text: "text-on-info-container", spinningDot: true, colorKey: "onInfoContainer" },
  needs_changes: { container: "bg-warning-container", text: "text-on-warning-container", icon: "warning-outline", colorKey: "onWarningContainer" },
  paused: { container: "bg-surface-container-high", text: "text-on-surface-variant", icon: "pause", colorKey: "onSurfaceVariant" },
};

export const STATUS_LABEL: Record<StayStatus, string> = {
  live: "Live",
  publishing: "Publishing…",
  needs_changes: "Needs changes",
  paused: "Paused",
};

/** 24 px status pill. */
export function StatusChip({ status }: { status: StayStatus }) {
  const colors = useThemeColors();
  const style = STATUS_CHIP[status];
  return (
    <View className={`h-6 flex-row items-center gap-1.5 rounded-full px-2.5 ${style.container}`}>
      {style.spinningDot ? (
        <ActivityIndicator size="small" color={colors[style.colorKey]} />
      ) : style.icon ? (
        <Ionicons name={style.icon} size={12} color={colors[style.colorKey]} />
      ) : null}
      <AppText variant="labelSm" className={style.text}>
        {STATUS_LABEL[status]}
      </AppText>
    </View>
  );
}

interface KindStyle {
  container: string;
  text: string;
  icon: IconName;
  colorKey: "onSuccessContainer" | "onInfoContainer" | "onWarningContainer" | "onSurface";
}

const KIND_STYLES: Record<"success" | "info" | "warning" | "neutral", KindStyle> = {
  success: { container: "bg-success-container", text: "text-on-success-container", icon: "checkmark-circle", colorKey: "onSuccessContainer" },
  info: { container: "bg-info-container", text: "text-on-info-container", icon: "information-circle", colorKey: "onInfoContainer" },
  warning: { container: "bg-warning-container", text: "text-on-warning-container", icon: "warning", colorKey: "onWarningContainer" },
  neutral: { container: "bg-surface-container-high", text: "text-on-surface", icon: "pause-circle", colorKey: "onSurface" },
};

export type BannerKind = keyof typeof KIND_STYLES;

interface BannerProps {
  kind: BannerKind;
  title: string;
  body: string;
  children?: React.ReactNode;
}

/** A rounded banner (success / info / warning / neutral) with an icon, a title and body text. */
export function Banner({ kind, title, body, children }: BannerProps) {
  const colors = useThemeColors();
  const style = KIND_STYLES[kind];
  return (
    <View role="status" className={`gap-2.5 rounded-2xl px-4 py-3.5 ${style.container}`}>
      <View className="flex-row items-start gap-3">
        <Ionicons name={style.icon} size={22} color={colors[style.colorKey]} />
        <View className="flex-1">
          <AppText variant="headlineSm" className={style.text}>
            {title}
          </AppText>
          <AppText variant="bodyMd" className={`mt-0.5 ${style.text}`}>
            {body}
          </AppText>
        </View>
      </View>
      {children}
    </View>
  );
}

const SECTION_LABEL: Record<StayFormSection, string> = {
  basics: "Basics",
  place: "Place",
  guests: "Guests",
  amenities: "Amenities",
  price: "Price",
  photos: "Photos",
};

interface IssuesBannerProps {
  issues: readonly StayIssue[];
  isLive: boolean;
  onJump: (section: StayFormSection) => void;
}

/** The "Needs changes" banner: each reason jumps to its section. */
export function IssuesBanner({ issues, isLive, onJump }: IssuesBannerProps) {
  return (
    <Banner
      kind="warning"
      title="Needs changes"
      body={isLive ? "Your live stay is unchanged. Fix these and save again:" : "Your stay is saved but not live yet. Fix these and save again:"}
    >
      <View className="gap-2">
        {issues.map((issue, index) => {
          const copy = describeIssue(issue);
          return (
            <Pressable
              key={`${issue.code}-${issue.field ?? index}`}
              accessibilityRole="button"
              accessibilityLabel={`${copy.message}. Go to ${SECTION_LABEL[copy.section]}`}
              onPress={() => onJump(copy.section)}
              className="flex-row items-center gap-2.5 rounded-md bg-surface-container-lowest/60 px-3 py-2.5 active:opacity-70"
            >
              <AppText variant="bodyMd" className="flex-1">
                {copy.message}
              </AppText>
              <AppText variant="labelMd">{SECTION_LABEL[copy.section]} ›</AppText>
            </Pressable>
          );
        })}
      </View>
    </Banner>
  );
}

/** The 40 px outline mini buttons inside the live/paused banners (Pause stay, Blocked dates, Resume stay). */
export function MiniButton({
  icon,
  label,
  onPress,
  tone = "success",
  disabled = false,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  /** `success` sits on a success banner (dark green text); `neutral` on a paused banner. */
  tone?: "success" | "neutral";
  disabled?: boolean;
}) {
  const colors = useThemeColors();
  const color = tone === "success" ? colors.onSuccessContainer : colors.onSurface;
  const textClass = tone === "success" ? "text-on-success-container" : "text-on-surface";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className={`h-10 flex-row items-center gap-1.5 rounded-full px-4 active:opacity-70 ${disabled ? "opacity-40" : ""}`}
      style={{ borderWidth: 1.5, borderColor: color }}
    >
      <Ionicons name={icon} size={16} color={color} />
      <AppText variant="labelMd" className={textClass}>
        {label}
      </AppText>
    </Pressable>
  );
}
