import { Pressable, View } from "react-native";

import { AppText } from "@/components/app-text";

export type HostTabId = "stays" | "bookings" | "team";

const TABS: readonly { id: HostTabId; label: string }[] = [
  { id: "stays", label: "Stays" },
  { id: "bookings", label: "Bookings" },
  { id: "team", label: "Team" },
];

// Pill-shaped segmented control from the design system: a track with a raised white thumb.
export function HostTabs({ active, onChange }: { active: HostTabId; onChange: (id: HostTabId) => void }) {
  return (
    <View accessibilityRole="tablist" className="h-11 flex-row gap-1 rounded-full bg-surface-container p-1">
      {TABS.map((tab) => {
        const isActive = tab.id === active;
        return (
          <Pressable
            key={tab.id}
            accessibilityRole="tab"
            accessibilityLabel={tab.label}
            accessibilityState={{ selected: isActive }}
            onPress={() => onChange(tab.id)}
            className={`flex-1 items-center justify-center rounded-full ${isActive ? "bg-surface-container-lowest shadow-level-2 active:opacity-90" : "active:opacity-70"}`}
          >
            <AppText variant="labelMd" className={isActive ? "font-bold text-on-surface" : "text-on-surface-variant"}>
              {tab.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}
