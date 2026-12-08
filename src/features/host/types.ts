import type { ChargeCurrency } from "../booking/charge";

// What /api/host/stays and /api/host/bookings return. The server builds both shapes field by field.

export interface HostStay {
  id: string;
  title?: string;
  city?: string;
  state?: string;
  country?: string;
  category?: string;
  rating?: number;
  reviewCount?: number;
  pricePerNight?: number;
  imageUri?: string;
  imageAlt?: string;
}

export interface HostBooking {
  id: string;
  propertyId: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  guests: number;
  amountMinor: number;
  currency: ChargeCurrency;
  guestFirstName: string | null;
}

// `organizationId` rides along on a failed company creation whose organization already exists, so a retry finishes it.
export type HostCallResult<T> = { ok: true; data: T } | { ok: false; code: string; organizationId?: string };

export interface HostCompanyCreated {
  organizationId: string;
  hostId: string;
}
