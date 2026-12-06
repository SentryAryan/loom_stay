import { useAuth } from "@clerk/expo";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText } from "@/components/app-text";
import { Button } from "@/components/button";
import { posthog } from "@/config/posthog";
import { useStayDetails } from "@/features/stay-details/use-stay-details";
import { useThemeColors } from "@/theme";

import { AnswerCard } from "./answer-card";
import { askPolicies, type PolicyOutcome } from "./ask-policies-client";
import { BookPrompt } from "./book-prompt";
import { ChatInput } from "./chat-input";
import { replyFor, TOPICS, topicsForQuestion, type AnswerCard as Card, type TopicId } from "./answers";
import { TopicChips } from "./topic-chips";

type Message =
  | { id: number; from: "guest"; text: string }
  | { id: number; from: "assistant"; cards: Card[] }
  | { id: number; from: "assistant"; pending: true };

// Coarse buckets so the event never carries an exact timing.
function latencyBucket(ms: number): string {
  if (ms < 5_000) return "under_5s";
  if (ms < 15_000) return "5_to_15s";
  if (ms < 60_000) return "15_to_60s";
  return "over_60s";
}

function goBack(id: string) {
  if (router.canGoBack()) router.back();
  else router.navigate({ pathname: "/stay/[id]", params: { id } });
}

export function AskStayScreen({ id }: { id: string }) {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const { status, stay, retry } = useStayDetails(id);
  const { getToken } = useAuth();
  const [messages, setMessages] = useState<Message[]>([]);
  const nextId = useRef(1);
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  // One controller per pending question, so "Cut the search short" ends only that one.
  const pending = useRef(new Map<number, AbortController>());

  useEffect(() => {
    const controllers = pending.current;
    return () => controllers.forEach((controller) => controller.abort());
  }, []);

  // One event per opened chat, even with StrictMode's double effect.
  const reportedOpen = useRef(false);
  useEffect(() => {
    if (reportedOpen.current) return;
    reportedOpen.current = true;
    posthog?.capture("ask_stay_opened", { stay_id: id });
  }, [id]);

  function send(guestText: string, topics: TopicId[], source: "chip" | "typed") {
    if (!stay) return;
    const cards = replyFor(stay, topics);
    posthog?.capture("ask_stay_message_sent", { stay_id: id, source, topic_count: topics.length, answered: cards.some((c) => c.answered) });
    // Ids are taken here, not inside the updater: StrictMode runs updaters twice, which repeated keys.
    const guestId = nextId.current++;
    const replyId = nextId.current++;
    setMessages((prev) => [
      ...prev,
      { id: guestId, from: "guest", text: guestText },
      { id: replyId, from: "assistant", cards },
    ]);
  }

  function settle(replyId: number, cards: Card[]) {
    setMessages((prev) => prev.map((m) => (m.id === replyId ? { id: replyId, from: "assistant", cards } : m)));
  }

  // A typed question goes to the policies route; chips never do. Any failure uses keyword matching.
  async function askTyped(guestText: string) {
    if (!stay) return;
    const guestId = nextId.current++;
    const replyId = nextId.current++;
    const controller = new AbortController();
    pending.current.set(replyId, controller);
    setMessages((prev) => [
      ...prev,
      { id: guestId, from: "guest", text: guestText },
      { id: replyId, from: "assistant", pending: true },
    ]);

    const startedAt = Date.now();
    const result = await askPolicies(guestText, getToken, controller.signal);
    pending.current.delete(replyId);
    // The screen was left: nothing to update.
    if (controller.signal.aborted && result.outcome !== "fallback_cancelled") return;

    const cards =
      result.outcome === "kb_answered"
        ? result.cards
        : result.outcome === "kb_no_match"
          ? replyFor(stay, [])
          : replyFor(stay, topicsForQuestion(guestText));
    const outcome: PolicyOutcome = result.outcome;
    posthog?.capture("ask_stay_policies_resolved", {
      stay_id: id,
      outcome,
      entry_count: result.outcome === "kb_answered" ? result.cards.length : 0,
      latency: latencyBucket(Date.now() - startedAt),
    });
    settle(replyId, cards);
  }

  function openBooking(placement: "card" | "footer") {
    posthog?.capture("ask_stay_book_tapped", { stay_id: id, placement });
    router.push({ pathname: "/book/[id]", params: { id, from: "ask" } });
  }

  function pickTopic(topic: TopicId) {
    posthog?.capture("ask_stay_topic_tapped", { stay_id: id, topic });
    const label = TOPICS.find((t) => t.id === topic)?.label ?? "";
    send(`${label}?`, [topic], "chip");
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : Platform.OS === "android" ? "height" : undefined}
      className="flex-1 bg-surface"
    >
      <View className="flex-row items-center gap-md px-5 pb-3" style={{ paddingTop: insets.top + 12 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => goBack(id)}
          className="size-11 items-center justify-center rounded-full bg-surface-container transition-transform duration-150 active:scale-95"
        >
          <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
        </Pressable>
        <View className="flex-1">
          <AppText variant="headlineMd" accessibilityRole="header">
            Ask about this stay
          </AppText>
          {stay ? (
            <AppText variant="bodySm" numberOfLines={1} className="text-on-surface-variant">
              {stay.title}
            </AppText>
          ) : null}
        </View>
      </View>
      <View className="h-px bg-outline-variant" />

      <ScrollView
        ref={scroller}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => scroller.current?.scrollToEnd({ animated: true })}
        contentContainerClassName="gap-md px-5 py-md"
      >
        {status === "loading" ? (
          <AppText variant="bodyMd" className="py-xl text-center text-on-surface-variant">
            Loading this stay…
          </AppText>
        ) : null}
        {status === "error" || status === "not-found" ? (
          <View accessibilityLiveRegion="polite" className="items-center gap-md py-xl">
            <AppText variant="headlineMd" className="text-center">
              {status === "error" ? "Couldn't load this stay" : "We couldn't find this stay"}
            </AppText>
            <Button
              title={status === "error" ? "Try again" : "Back"}
              variant="secondary"
              onPress={status === "error" ? retry : () => goBack(id)}
            />
          </View>
        ) : null}
        {stay && messages.length === 0 ? (
          <View className="items-center gap-sm py-xl">
            <Ionicons name="chatbox-ellipses-outline" size={32} color={colors.onSurfaceVariant} />
            <AppText variant="headlineMd" className="text-center">
              What would you like to know?
            </AppText>
            <AppText variant="bodyMd" className="text-center text-on-surface-variant">
              Pick a topic or type a question. Answers show this stay&apos;s own policy text word for word, with its source.
            </AppText>
          </View>
        ) : null}
        {messages.map((m, index) =>
          "pending" in m ? (
            <View key={m.id} accessibilityLiveRegion="polite" className="gap-md rounded-2xl bg-surface-container p-md">
              <View className="flex-row items-center gap-md">
                <ActivityIndicator color={colors.onSurfaceVariant} accessibilityLabel="Looking through our policies" />
                <AppText variant="bodyMd" className="flex-1 text-on-surface-variant">
                  Looking through our policies…
                </AppText>
              </View>
              <Button
                title="Cut the search short"
                variant="secondary"
                onPress={() => pending.current.get(m.id)?.abort()}
              />
            </View>
          ) : m.from === "guest" ? (
            <View key={m.id} className="max-w-[80%] self-end rounded-[20px] rounded-br-[6px] bg-primary-container px-md py-3">
              <AppText variant="bodyMd" className="text-on-primary-container">
                {m.text}
              </AppText>
            </View>
          ) : (
            <View key={m.id} accessibilityLiveRegion="polite" className="gap-sm">
              {m.cards.map((card, i) => (
                // Two Knowledge Base entries share the topic "policy", so the position is part of the key.
                <AnswerCard key={`${card.topic}-${i}`} card={card} />
              ))}
              {index === messages.length - 1 ? <BookPrompt onBook={() => openBooking("card")} /> : null}
            </View>
          ),
        )}
      </ScrollView>

      {stay ? (
        <View className="px-5 pb-2">
          <Button title="Book this stay" variant="secondary" onPress={() => openBooking("footer")} />
        </View>
      ) : null}
      {stay ? <TopicChips onPick={pickTopic} /> : null}
      <View className="px-5 pt-1" style={{ paddingBottom: insets.bottom + 12 }}>
        {stay ? <ChatInput onSend={(text) => void askTyped(text)} /> : null}
      </View>
    </KeyboardAvoidingView>
  );
}
