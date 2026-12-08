import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { AppText } from "@/components/app-text";
import { useThemeColors } from "@/theme";

import { initialsOf } from "./host-format";

export interface CompanyChoice {
  id: string;
  name: string;
}

interface HostHeaderProps {
  companyName: string;
  companies: readonly CompanyChoice[];
  activeId: string | null;
  onBack: () => void;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onLeaveHosting: () => void;
}

export function CompanyAvatar({ name, size = "md" }: { name: string; size?: "md" | "lg" }) {
  const box = size === "lg" ? "h-12 w-12" : "h-9 w-9";
  return (
    <View className={`${box} items-center justify-center rounded-full bg-primary-fixed`}>
      <AppText variant={size === "lg" ? "headlineMd" : "labelMd"} className="text-on-primary-fixed font-extrabold">
        {initialsOf(name)}
      </AppText>
    </View>
  );
}

// Back button and the company switcher pill. The pill opens a short list under it: the guest's other
// companies, a new company, and a way back to the guest app.
export function HostHeader({ companyName, companies, activeId, onBack, onSelect, onCreate, onLeaveHosting }: HostHeaderProps) {
  const colors = useThemeColors();
  const [isOpen, setIsOpen] = useState(false);

  function choose(action: () => void) {
    setIsOpen(false);
    action();
  }

  return (
    <View className="gap-sm">
      <View className="flex-row items-center gap-3">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={onBack}
          className="h-12 w-12 items-center justify-center rounded-full bg-surface-container active:opacity-70"
        >
          <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${companyName}. Switch company`}
          accessibilityState={{ expanded: isOpen }}
          onPress={() => setIsOpen((open) => !open)}
          className="min-h-13 flex-1 flex-row items-center gap-2.5 rounded-full border border-outline-variant bg-surface-container-lowest py-2 pl-2 pr-3.5 active:opacity-80"
        >
          <CompanyAvatar name={companyName} />
          <View className="flex-1">
            <AppText variant="headlineSm" numberOfLines={1}>
              {companyName}
            </AppText>
            <AppText variant="bodySm" className="text-on-surface-variant">
              Host dashboard
            </AppText>
          </View>
          <Ionicons name={isOpen ? "chevron-up" : "chevron-down"} size={20} color={colors.onSurface} />
        </Pressable>
      </View>

      {isOpen ? (
        <View className="overflow-hidden rounded-2xl border border-outline-variant bg-surface-container-lowest">
          {companies.map((company) => (
            <Pressable
              key={company.id}
              accessibilityRole="button"
              accessibilityLabel={company.name}
              accessibilityState={{ selected: company.id === activeId }}
              onPress={() => choose(() => onSelect(company.id))}
              className="min-h-13 flex-row items-center gap-3 border-b border-outline-variant px-3 active:bg-surface-container"
            >
              <CompanyAvatar name={company.name} />
              <AppText variant="bodyLg" className="flex-1" numberOfLines={1}>
                {company.name}
              </AppText>
              {company.id === activeId ? <Ionicons name="checkmark" size={20} color={colors.primaryContainer} /> : null}
            </Pressable>
          ))}
          <SwitcherAction icon="add-circle-outline" label="Create another company" onPress={() => choose(onCreate)} />
          <SwitcherAction icon="person-outline" label="Switch to guest" onPress={() => choose(onLeaveHosting)} isLast />
        </View>
      ) : null}
    </View>
  );
}

function SwitcherAction({
  icon,
  label,
  onPress,
  isLast = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  isLast?: boolean;
}) {
  const colors = useThemeColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className={`min-h-13 flex-row items-center gap-3 px-3 active:bg-surface-container ${isLast ? "" : "border-b border-outline-variant"}`}
    >
      <View className="h-9 w-9 items-center justify-center rounded-full bg-surface-container">
        <Ionicons name={icon} size={20} color={colors.onSurface} />
      </View>
      <AppText variant="bodyLg">{label}</AppText>
    </Pressable>
  );
}
