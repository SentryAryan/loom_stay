import { useAuth, useOrganization } from "@clerk/expo";
import { router } from "expo-router";
import { useCallback, useMemo, useState } from "react";

import { posthog } from "@/config/posthog";

import { canEditStays } from "./host-format";
import { hostClient } from "./host-client";
import { HostStayForm } from "./host-stay-form";
import { ErrorBlock, LoadingBlock } from "./host-states";
import { readPhotoBytes, type PickedPhoto } from "./image-upload";
import type { StayImage } from "./stay-form";
import { fieldErrorsFrom } from "./stay-status";
import { useHostStay } from "./use-host-stay";

// The host/stay/new and host/stay/[id] screens share everything here: the controller, photo picking and
// upload, role gating (a member sees the form read-only), and the merge of the server's issue codes into
// inline field errors. `id` is null for a new stay.

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

interface HostStayScreenProps {
  id: string | null;
}

export function HostStayScreen({ id }: HostStayScreenProps) {
  const { getToken } = useAuth();
  const { membership, organization } = useOrganization();
  const controller = useHostStay(id);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const canEdit = canEditStays(membership?.role ?? "");
  const token = useCallback(() => getToken({ skipCache: true }), [getToken]);

  // Server issues (price range, alt text, ...) merge into the field errors so a field shows its reason.
  const errors = useMemo(() => fieldErrorsFrom(controller.issues), [controller.issues]);

  const addPhoto = useCallback(async () => {
    setUploadError(null);
    const ImagePicker = await import("expo-image-picker").catch(() => null);
    if (!ImagePicker) {
      setUploadError("Photo upload needs the latest app build.");
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsMultipleSelection: true,
      quality: 0.8,
    }).catch(() => null);
    if (!picked || picked.canceled) return;

    setIsUploading(true);
    try {
      const stayId = controller.stayId;
      const added: StayImage[] = [];
      for (const asset of picked.assets) {
        const read = await readPhotoBytes(asset as unknown as PickedPhoto).catch(() => null);
        if (!read) {
          setUploadError("That photo could not be read. Try another.");
          continue;
        }
        if (read.bytes.byteLength > MAX_UPLOAD_BYTES) {
          setUploadError("Each photo must be under 10 MB.");
          continue;
        }
        const result = await hostClient.uploadStayImage(token, { stayId, bytes: read.bytes, contentType: read.contentType });
        if (!result.ok) {
          setUploadError(result.code === "too_many_photos" ? "You can add up to 24 photos." : "We couldn't upload that photo. Try again.");
          continue;
        }
        added.push({ assetId: result.data.assetId, url: result.data.url ?? undefined, alt: "" });
      }
      if (added.length > 0) {
        const existing = new Set(controller.form.images.map((image) => image.assetId));
        const fresh = added.filter((image) => {
          if (existing.has(image.assetId)) return false;
          existing.add(image.assetId);
          return true;
        });
        controller.editForm({ images: [...controller.form.images, ...fresh].slice(0, 24) });
        posthog?.capture("host_stay_photo_added");
      }
    } finally {
      setIsUploading(false);
    }
  }, [controller, token]);

  if (controller.phase === "loading") return <LoadingBlock label="Loading your stay" />;
  if (controller.phase === "not-found") return <ErrorBlock code="not_found" onRetry={() => router.back()} />;
  if (controller.phase === "error") return <ErrorBlock code={controller.errorCode ?? "unexpected"} onRetry={controller.retry} />;

  const isNew = id === null;
  const title = isNew ? "New stay" : controller.form.title || "Edit stay";
  const subtitle = isNew ? organization?.name ?? "Your company" : "Edit stay";

  return (
    <HostStayForm
      title={title}
      subtitle={subtitle}
      status={controller.status}
      issues={controller.issues}
      isLive={controller.isLive}
      form={controller.form}
      errors={errors}
      isSaving={controller.isSaving}
      isPausing={controller.isPausing}
      saveError={controller.saveError ?? uploadError}
      isOwner={canEdit}
      canEdit={canEdit}
      isUploading={isUploading}
      onPrivacyNote={isNew ? "Your stay goes live when our checks pass. This can take a minute." : ""}
      onEdit={controller.editForm}
      onSave={() => void controller.save()}
      onPause={() => void controller.pause()}
      onResume={() => void controller.resume()}
      onOpenBlocked={() => controller.stayId && router.push({ pathname: "/host/stay/[id]/blocked", params: { id: controller.stayId } })}
      onAddPhoto={() => void addPhoto()}
      onBack={() => (router.canGoBack() ? router.back() : router.replace("/host"))}
    />
  );
}

