import { useUser } from "@clerk/expo";
import { Image } from "expo-image";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { AppText } from "@/components/app-text";
import { Button } from "@/components/button";
import { TextField } from "@/components/text-field";
import { posthog } from "@/config/posthog";
import { authErrorMessage } from "@/features/auth/auth-errors";

import { initialsFor, readLocation, validateProfileForm } from "./profile-helpers";

const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

// Photo, first and last name and location. Saved to Clerk (name, photo) and unsafeMetadata (location).
export function ProfileForm() {
  const { user } = useUser();
  const [firstName, setFirstName] = useState(user?.firstName ?? "");
  const [lastName, setLastName] = useState(user?.lastName ?? "");
  const [location, setLocation] = useState(readLocation(user?.unsafeMetadata) ?? "");
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const errors = validateProfileForm({ firstName, lastName, location });
  const hasErrors = Object.keys(errors).length > 0;

  if (!user) return null;

  async function handleSave() {
    if (!user || hasErrors) return;
    setIsSaving(true);
    setMessage(null);
    try {
      await user.update({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        unsafeMetadata: { ...user.unsafeMetadata, location: location.trim() },
      });
      posthog?.capture("account_profile_updated");
      setMessage({ kind: "ok", text: "Saved." });
    } catch (error) {
      setMessage({ kind: "error", text: authErrorMessage(error, "We couldn't save your changes. Try again.") });
    } finally {
      setIsSaving(false);
    }
  }

  async function handleChangePhoto() {
    if (!user) return;
    setMessage(null);
    // Loaded on demand so a build made before expo-image-picker was added still opens this screen;
    // only the photo button needs the native module.
    const ImagePicker = await import("expo-image-picker").catch(() => null);
    if (!ImagePicker) {
      setMessage({ kind: "error", text: "Photo upload needs the latest app build." });
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
      base64: true,
    }).catch(() => null);
    const asset = picked && !picked.canceled ? picked.assets[0] : null;
    if (!asset?.base64) return;
    if (asset.base64.length * 0.75 > MAX_PHOTO_BYTES) {
      setMessage({ kind: "error", text: "That photo is too large. Choose one under 8 MB." });
      return;
    }
    setIsUploading(true);
    try {
      await user.setProfileImage({ file: `data:${asset.mimeType ?? "image/jpeg"};base64,${asset.base64}` });
      posthog?.capture("account_photo_changed");
    } catch (error) {
      setMessage({ kind: "error", text: authErrorMessage(error, "We couldn't upload that photo. Try again.") });
    } finally {
      setIsUploading(false);
    }
  }

  return (
    <View className="gap-md">
      <View className="items-center gap-sm">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Change profile photo"
          onPress={handleChangePhoto}
          disabled={isUploading}
          className={`h-24 w-24 items-center justify-center overflow-hidden rounded-full bg-secondary-fixed active:opacity-80 ${isUploading ? "opacity-50" : ""}`}
        >
          {user.hasImage ? (
            <Image source={{ uri: user.imageUrl }} style={{ width: 96, height: 96 }} contentFit="cover" />
          ) : (
            <AppText variant="headlineXl" className="text-on-secondary-fixed">
              {initialsFor(user.firstName, user.lastName, user.primaryEmailAddress?.emailAddress ?? null)}
            </AppText>
          )}
        </Pressable>
        <Button
          title={isUploading ? "Uploading…" : "Change photo"}
          variant="ghost"
          size="sm"
          disabled={isUploading}
          onPress={handleChangePhoto}
        />
      </View>

      <TextField label="First name" icon="person-outline" value={firstName} onChangeText={setFirstName} error={errors.firstName} autoComplete="given-name" textContentType="givenName" />
      <TextField label="Last name" icon="person-outline" value={lastName} onChangeText={setLastName} error={errors.lastName} autoComplete="family-name" textContentType="familyName" />
      <TextField label="Location" icon="location-outline" value={location} onChangeText={setLocation} error={errors.location} placeholder="City, Country" />
      <TextField label="Email" icon="mail-outline" value={user.primaryEmailAddress?.emailAddress ?? ""} editable={false} />

      {message ? (
        <AppText
          variant="bodyMd"
          accessibilityLiveRegion="polite"
          className={message.kind === "ok" ? "text-on-surface-variant" : "text-error"}
        >
          {message.text}
        </AppText>
      ) : null}
      <Button title="Save changes" loading={isSaving} disabled={hasErrors} onPress={handleSave} />
    </View>
  );
}
