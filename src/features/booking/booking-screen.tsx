import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText } from "@/components/app-text";
import { Button } from "@/components/button";
import { useStayDetails } from "@/features/stay-details/use-stay-details";
import { useThemeColors } from "@/theme";

import { formatMoney, rangeIsComplete } from "./calendar-model";
import { DatesStep } from "./dates-step";
import { DoneStep } from "./done-step";
import { nightsBetween } from "./rules";
import { ReviewStep } from "./review-step";
import { useBookingFlow } from "./use-booking-flow";
import type { StayDetails } from "@/features/stay-details/sanity-stay-details";

function leave(id: string) {
  if (router.canGoBack()) router.back();
  else router.navigate({ pathname: "/stay/[id]", params: { id } });
}

function Header({ title, subtitle, onBack }: { title: string; subtitle?: string; onBack: () => void }) {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  return (
    <View>
      <View className="flex-row items-center gap-md px-5 pb-3" style={{ paddingTop: insets.top + 12 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={onBack}
          className="size-11 items-center justify-center rounded-full bg-surface-container active:opacity-70"
        >
          <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
        </Pressable>
        <View className="flex-1">
          <AppText variant="headlineMd" accessibilityRole="header">
            {title}
          </AppText>
          {subtitle ? (
            <AppText variant="bodySm" numberOfLines={1} className="text-on-surface-variant">
              {subtitle}
            </AppText>
          ) : null}
        </View>
      </View>
      <View className="h-px bg-outline-variant" />
    </View>
  );
}

function Progress({ label }: { label: string }) {
  const colors = useThemeColors();
  return (
    <View accessibilityLiveRegion="polite" className="items-center gap-md py-xl">
      <ActivityIndicator color={colors.onSurfaceVariant} accessibilityLabel={label} />
      <AppText variant="bodyMd" className="text-center text-on-surface-variant">
        {label}
      </AppText>
    </View>
  );
}

function BookingFlow({ stay, source }: { stay: StayDetails; source: string }) {
  const insets = useSafeAreaInsets();
  const flow = useBookingFlow(stay, source);
  const { step, selection, quote, isBusy } = flow;
  const complete = rangeIsComplete(selection);
  const nights = complete ? nightsBetween(selection.checkIn, selection.checkOut) : 0;
  const canReview = complete && nights >= stay.minNights;

  // Not while a payment is being opened or confirmed: leaving would lose track of it on this screen.
  const isLocked = step === "paying" || step === "confirming";
  const onBack = () => (isLocked ? undefined : step === "review" ? flow.backToDates() : leave(stay.id));

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} className="flex-1 bg-surface">
      <Header title={step === "done" ? "Booking confirmed" : "Book your stay"} subtitle={stay.title} onBack={step === "done" ? () => leave(stay.id) : onBack} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="px-5 py-md">
        {step === "dates" ? (
          <DatesStep
            selection={selection}
            blocked={flow.blocked}
            guests={flow.guests}
            maxGuests={stay.maxGuests}
            minNights={stay.minNights}
            nightlyPrice={stay.pricePerNight}
            cleaningFee={stay.cleaningFee}
            notice={flow.notice}
            availabilityFailed={flow.availabilityFailed}
            onRetryAvailability={flow.retryAvailability}
            onTapDay={flow.tapDay}
            onChangeGuests={flow.changeGuests}
          />
        ) : null}
        {step === "review" && quote && complete ? (
          <ReviewStep title={stay.title} checkIn={selection.checkIn} checkOut={selection.checkOut} guests={flow.guests} quote={quote} notice={flow.notice} />
        ) : null}
        {step === "paying" ? <Progress label="Opening secure payment…" /> : null}
        {step === "confirming" ? (
          <View className="gap-md">
            <Progress label="Confirming your payment…" />
            {flow.hasUnconfirmedPayment && !isBusy ? (
              <View accessibilityLiveRegion="polite" className="items-center gap-md">
                <AppText variant="bodyMd" className="text-center text-on-surface-variant">
                  {flow.notice} We are still confirming your payment with our payment partner. If it went through, your booking will appear in Trips; if it cannot be confirmed, you are refunded.
                </AppText>
                <Button title="Check again" variant="secondary" onPress={flow.retryConfirmation} />
              </View>
            ) : null}
          </View>
        ) : null}
        {step === "done" && flow.booking ? <DoneStep booking={flow.booking} title={stay.title} /> : null}
      </ScrollView>

      <View className="gap-sm border-t border-surface-container-high bg-surface-container-lowest px-5 pt-3" style={{ paddingBottom: 16 + insets.bottom }}>
        {step === "dates" ? (
          <Button title="Review booking" size="lg" disabled={!canReview} loading={isBusy} onPress={() => void flow.goToReview()} />
        ) : null}
        {step === "review" && quote ? (
          <>
            <Button title={`Pay ${formatMoney(quote.charge.amountMinor, quote.charge.currency)}`} size="lg" loading={isBusy} onPress={() => void flow.pay()} />
            <Button title="Change dates" variant="ghost" disabled={isBusy} onPress={flow.backToDates} />
          </>
        ) : null}
        {step === "done" ? (
          <>
            <Button title="View my trips" size="lg" onPress={() => router.replace("/trips")} />
            <Button title="Back to the stay" variant="ghost" onPress={() => leave(stay.id)} />
          </>
        ) : null}
      </View>
    </KeyboardAvoidingView>
  );
}

export function BookingScreen({ id, source }: { id: string; source: string }) {
  const { status, stay, retry } = useStayDetails(id);

  if (status === "ready") return <BookingFlow stay={stay} source={source} />;
  return (
    <View className="flex-1 bg-surface">
      <Header title="Book your stay" onBack={() => leave(id)} />
      <View accessibilityLiveRegion="polite" className="items-center gap-md px-5 pt-xl">
        {status === "loading" ? (
          <AppText variant="bodyMd" className="text-on-surface-variant">
            Loading this stay…
          </AppText>
        ) : (
          <>
            <AppText variant="headlineMd" className="text-center">
              {status === "error" ? "Couldn't load this stay" : "We couldn't find this stay"}
            </AppText>
            <Button title={status === "error" ? "Try again" : "Back"} variant="secondary" onPress={status === "error" ? retry : () => leave(id)} />
          </>
        )}
      </View>
    </View>
  );
}
