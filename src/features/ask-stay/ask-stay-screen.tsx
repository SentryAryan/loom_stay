import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText } from "@/components/app-text";
import { posthog } from "@/config/posthog";
import { useStayDetails } from "@/features/stay-details/use-stay-details";
import { useThemeColors } from "@/theme";

import { AnswerCard } from "./answer-card";
import { ChatInput } from "./chat-input";
import { replyFor, TOPICS, topicsForQuestion, type AnswerCard as Card, type TopicId } from "./sample-answers";
import { TopicChips } from "./topic-chips";

type Message = { id: number; from: "guest"; text: string } | { id: number; from: "assistant"; cards: Card[] };

function goBack(id: string) {
  if (router.canGoBack()) router.back();
  else router.navigate({ pathname: "/stay/[id]", params: { id } });
}

export function AskStayScreen({ id }: { id: string }) {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const { stay } = useStayDetails(id);
  const [messages, setMessages] = useState<Message[]>([]);
  const nextId = useRef(1);
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);

  // One event per opened chat, even with StrictMode's double effect.
  const reportedOpen = useRef(false);
  useEffect(() => {
    if (reportedOpen.current) return;
    reportedOpen.current = true;
    posthog?.capture("ask_stay_opened", { stay_id: id });
  }, [id]);

  function send(guestText: string, topics: TopicId[], source: "chip" | "typed") {
    const cards = replyFor(topics);
    posthog?.capture("ask_stay_message_sent", { stay_id: id, source, topic_count: topics.length, answered: topics.length > 0 });
    setMessages((prev) => [
      ...prev,
      { id: nextId.current++, from: "guest", text: guestText },
      { id: nextId.current++, from: "assistant", cards },
    ]);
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
      <View className="flex-row items-center gap-md px-5 pb-sm" style={{ paddingTop: insets.top + 12 }}>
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

      <ScrollView
        ref={scroller}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => scroller.current?.scrollToEnd({ animated: true })}
        contentContainerClassName="gap-md px-5 py-md"
      >
        {messages.length === 0 ? (
          <View className="items-center gap-sm py-xl">
            <Ionicons name="chatbox-ellipses-outline" size={32} color={colors.onSurfaceVariant} />
            <AppText variant="headlineMd" className="text-center">
              What would you like to know?
            </AppText>
            <AppText variant="bodyMd" className="text-center text-on-surface-variant">
              Pick a topic or type a question. Answers show the stay and policy text word for word, with its source.
            </AppText>
          </View>
        ) : null}
        {messages.map((m) =>
          m.from === "guest" ? (
            <View key={m.id} className="max-w-4/5 self-end rounded-2xl bg-primary-container px-md py-sm">
              <AppText variant="bodyMd" className="text-on-primary-container">
                {m.text}
              </AppText>
            </View>
          ) : (
            <View key={m.id} accessibilityLiveRegion="polite" className="gap-sm">
              {m.cards.map((card) => (
                <AnswerCard key={card.topic} card={card} />
              ))}
            </View>
          ),
        )}
      </ScrollView>

      <TopicChips onPick={pickTopic} />
      <View className="px-5" style={{ paddingBottom: insets.bottom + 12 }}>
        <ChatInput onSend={(text) => send(text, topicsForQuestion(text), "typed")} />
      </View>
    </KeyboardAvoidingView>
  );
}
