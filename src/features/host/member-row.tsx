import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { AppText } from "@/components/app-text";
import { useThemeColors } from "@/theme";

import { initialsOf, roleLabel, ROLE_OPTIONS, type HostRole } from "./host-format";

const ROLE_CHIP_STYLES: Record<string, { box: string; text: string }> = {
  "org:admin": { box: "bg-primary-fixed", text: "text-on-primary-fixed" },
  "org:manager": { box: "bg-tertiary-fixed", text: "text-on-tertiary-fixed" },
};
const MEMBER_CHIP_STYLE = { box: "bg-surface-container-high", text: "text-on-surface" };

export function RoleChip({ role }: { role: string }) {
  const style = ROLE_CHIP_STYLES[role] ?? MEMBER_CHIP_STYLE;
  return (
    <View className={`h-6 justify-center rounded-full px-2.5 ${style.box}`}>
      <AppText variant="labelSm" className={style.text}>
        {roleLabel(role)}
      </AppText>
    </View>
  );
}

export interface MemberRowProps {
  name: string;
  identifier: string;
  role: string;
  isYou: boolean;
  /** An admin may change another member's role or remove them. */
  canEdit: boolean;
  isBusy: boolean;
  onChangeRole: (role: HostRole) => void;
  onRemove: () => void;
}

// One member. The "more" button opens a short panel under the row: pick a new role, or remove the
// member after a second tap (no accidental removals).
export function MemberRow({ name, identifier, role, isYou, canEdit, isBusy, onChangeRole, onRemove }: MemberRowProps) {
  const colors = useThemeColors();
  const [isOpen, setIsOpen] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);

  function closePanel() {
    setIsOpen(false);
    setIsConfirming(false);
  }

  return (
    <View>
      <View className="flex-row items-center gap-3 px-4 py-3">
        <View className="h-11 w-11 items-center justify-center rounded-full bg-surface-container-high">
          <AppText variant="headlineSm">{initialsOf(name)}</AppText>
        </View>
        <View className="flex-1 gap-0.5">
          <AppText variant="headlineSm" numberOfLines={1}>
            {name}
            {isYou ? <AppText variant="bodyMd" className="text-on-surface-variant"> (you)</AppText> : null}
          </AppText>
          <AppText variant="bodySm" className="text-on-surface-variant" numberOfLines={1}>
            {identifier}
          </AppText>
        </View>
        <RoleChip role={role} />
        {canEdit && !isYou ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Actions for ${name}`}
            accessibilityState={{ expanded: isOpen }}
            disabled={isBusy}
            onPress={() => (isOpen ? closePanel() : setIsOpen(true))}
            className="h-9 w-9 items-center justify-center rounded-full active:bg-surface-container"
          >
            <Ionicons name="ellipsis-horizontal" size={20} color={colors.onSurfaceVariant} />
          </Pressable>
        ) : null}
      </View>

      {isOpen ? (
        <View className="gap-2.5 bg-surface-container-low px-4 pb-3.5 pt-2.5">
          {isConfirming ? (
            <View className="gap-2.5">
              <AppText variant="bodyMd">Remove {name} from your company? They lose access when their session next refreshes.</AppText>
              <View className="flex-row gap-2">
                <ActionPill label="Yes, remove" tone="danger" onPress={() => { closePanel(); onRemove(); }} />
                <ActionPill label="Keep" onPress={closePanel} />
              </View>
            </View>
          ) : (
            <>
              <AppText variant="labelMd" className="text-on-surface-variant">
                Change role
              </AppText>
              <View className="flex-row flex-wrap gap-2">
                {ROLE_OPTIONS.filter((option) => option.key !== role).map((option) => (
                  <ActionPill key={option.key} label={`Make ${option.label}`} onPress={() => { closePanel(); onChangeRole(option.key); }} />
                ))}
                <ActionPill label="Remove" tone="danger" onPress={() => setIsConfirming(true)} />
              </View>
            </>
          )}
        </View>
      ) : null}
    </View>
  );
}

function ActionPill({ label, onPress, tone = "neutral" }: { label: string; onPress: () => void; tone?: "neutral" | "danger" }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className={`h-9 items-center justify-center rounded-full border px-3.5 active:opacity-70 ${tone === "danger" ? "border-error bg-error-container" : "border-outline bg-surface-container-lowest"}`}
    >
      <AppText variant="labelMd" className={tone === "danger" ? "text-on-error-container" : ""}>
        {label}
      </AppText>
    </Pressable>
  );
}
