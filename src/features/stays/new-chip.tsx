import { View } from "react-native";

import { AppText } from "@/components/app-text";

// The "New" chip for a stay with no reviews yet. Same token and shape in the Home card, the search
// row and the details title block; the rating is hidden in its place (step 11).

/** 24 px chip for the Home card and the details title block. */
export function NewChip() {
  return (
    <View className="h-6 items-center justify-center rounded-full bg-secondary-container px-2.5">
      <AppText variant="labelSm" className="uppercase text-on-secondary-container">
        New
      </AppText>
    </View>
  );
}

/** 20 px chip for the tighter search row. */
export function NewChipSmall() {
  return (
    <View className="h-5 items-center justify-center rounded-full bg-secondary-container px-2">
      <AppText variant="labelSm" className="uppercase text-on-secondary-container">
        New
      </AppText>
    </View>
  );
}
