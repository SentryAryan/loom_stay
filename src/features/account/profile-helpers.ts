// Pure helpers for the Account screen (no React, so node --test can import them).

export const LOCATION_MAX_LENGTH = 60;
export const DELETE_CONFIRM_WORD = "DELETE";

/** Up to two capital letters for the avatar: first + last name, else the email's first letter. */
export function initialsFor(firstName: string | null, lastName: string | null, email: string | null): string {
  const letters = [firstName, lastName]
    .map((part) => part?.trim().charAt(0) ?? "")
    .filter((letter) => letter !== "");
  if (letters.length > 0) return letters.join("").toUpperCase();
  return (email?.trim().charAt(0) ?? "?").toUpperCase();
}

/** The location a guest saved in Clerk's unsafeMetadata, or null when none is usable. */
export function readLocation(metadata: Record<string, unknown> | null | undefined): string | null {
  const value = metadata?.location;
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed.slice(0, LOCATION_MAX_LENGTH);
}

/** Validates the Personal info form; returns an error message per field, empty when fine. */
export function validateProfileForm(form: { firstName: string; lastName: string; location: string }): {
  firstName?: string;
  lastName?: string;
  location?: string;
} {
  const errors: { firstName?: string; lastName?: string; location?: string } = {};
  if (form.firstName.trim().length > 50) errors.firstName = "Use 50 characters or fewer.";
  if (form.lastName.trim().length > 50) errors.lastName = "Use 50 characters or fewer.";
  if (form.location.trim().length > LOCATION_MAX_LENGTH) {
    errors.location = `Use ${LOCATION_MAX_LENGTH} characters or fewer.`;
  }
  return errors;
}

export function isDeleteConfirmed(typed: string): boolean {
  return typed.trim() === DELETE_CONFIRM_WORD;
}

/** "Chrome on Windows · Mumbai", from the pieces Clerk reports about a session; missing pieces are skipped. */
export function describeSession(activity: {
  browserName?: string | null;
  deviceType?: string | null;
  city?: string | null;
  country?: string | null;
  isMobile?: boolean;
}): { device: string; place: string | null } {
  const device = activity.browserName || activity.deviceType || (activity.isMobile ? "Mobile device" : "Unknown device");
  const place = [activity.city, activity.country].filter(Boolean).join(", ");
  return { device, place: place === "" ? null : place };
}
