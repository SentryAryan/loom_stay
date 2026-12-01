import type { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";

type IconName = ComponentProps<typeof Ionicons>["name"];

// Labels and icons for every amenity id Sanity can hold (the `property` schema list), plus the
// local "pets" id. Separate from `stays.ts`, whose smaller map drives the Search filters.
const amenities: Record<string, { label: string; icon: IconName }> = {
  "hot-tub": { label: "Hot Tub", icon: "thermometer-outline" },
  pets: { label: "Pet Friendly", icon: "paw-outline" },
  pool: { label: "Pool", icon: "water-outline" },
  "ocean-view": { label: "Ocean View", icon: "boat-outline" },
  fireplace: { label: "Fireplace", icon: "flame-outline" },
  "lake-view": { label: "Lake View", icon: "image-outline" },
  "city-view": { label: "City View", icon: "business-outline" },
  "mountain-view": { label: "Mountain View", icon: "triangle-outline" },
  workspace: { label: "Workspace", icon: "laptop-outline" },
  wifi: { label: "Wi-Fi", icon: "wifi-outline" },
  kitchen: { label: "Kitchen", icon: "restaurant-outline" },
  "air-conditioning": { label: "Air Conditioning", icon: "snow-outline" },
  parking: { label: "Free Parking", icon: "car-outline" },
  garden: { label: "Garden", icon: "leaf-outline" },
};

export const AMENITIES_SHOWN = 4;

export function amenityFor(id: string) {
  return amenities[id] ?? null;
}
