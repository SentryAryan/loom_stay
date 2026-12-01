# Feature: Ask about this stay (chat screen, sample data)

Status: done

## Goal
A chat-style screen opened from the stay details screen where a guest asks about booking and policies. Each assistant reply is one **answer card per topic**, each with a "Source:" label, not a written paragraph. Topic chips send a question when tapped. This step is UI only: sample messages, no backend, no Jev, no API route, no LLM.

## Context & Docs
- Builds on `prompts/12-property-details.md` and `src/features/stay-details/` (`disclosure-card.tsx`, `policy-text.tsx`, `stay-details-screen.tsx`).
- AGENTS.md rules that apply: policy answers are word for word with a source, and say so plus point to support when nothing answers; no LLM in the app; design tokens only; no `Pressable` inside `Pressable`; web, Android and iOS; PostHog events snake_case, never typed text.
- Expo Router: new root Stack screen, signed-in only. Read `https://docs.expo.dev/versions/v<major>.0.0/` (major from `package.json`) for `KeyboardAvoidingView` / `Stack.Screen` options before building.
- **Design: none.** `assets/images/prompt-images/designs/` has Home, Search results, Profile and Property details only. No chat mockup exists. I build from the existing design system and the details screen's look (tinted `tertiary-fixed` cards, `headline*`/`body*`/`label*` type). Please attach a chat design if one exists; otherwise this is a first pass the user reviews.

## Decisions & Tradeoffs
1. **Route:** `src/app/ask/[id].tsx` (root Stack screen next to `stay/[id]`, signed-in guard, `headerShown: false`, own header row). Chosen over a sheet because Android sheets have no bounded height (see AGENTS.md) and a keyboard-driven chat needs full height. `id` is the Sanity `_id` of the stay, so the later backend step can read the same stay.
2. **Entry (needs approval):** the "Ask about policies" card on the details screen now **opens the chat** instead of expanding inline. House rules and check-in/out text moves into the chat as answer cards (topics "House rules", "Check-in and out"). The cancellation card keeps its inline disclosure. Alternative: keep the inline card and add a separate "Ask a question" button. Recommended: the first, because the card already says "Ask about policies".
3. **Answer text (revised after review):** no hardcoded sample. `src/features/ask-stay/answers.ts` builds each card from the stay's own `houseRules`, `checkInOut` and `cancellation` policies (rules + body, word for word, `Source: <title>, Loom Stay policy`). Topics: House rules, Check-in and out, Cancellation, Pets (the house-rule lines that mention pets). A topic with no text gives a card that says so and points to support. The cleaning-fee topic was dropped (no policy text for it).
4. **Matching a question to topics, in code:** a typed message is matched by whole-word keyword lists per topic (no substring hits) (pure function `topicsForQuestion(text)`), may return several topics (so one reply = several cards) or none. No match gives one notice card: "We couldn't find that in this stay's information." with "Contact Loom Stay support." (no invented answer). Jev replaces this later; it is not part of this step.
5. **Chips:** one chip per topic above the input, plus first-open suggestions in the empty state. Tapping a chip appends a guest message "<Topic>?" and the reply cards. A fake 400 ms "typing" delay is not added: sample replies appear at once (less to test, no timers to clean up).
6. **Input:** `TextInput` in a rounded `bg-surface-container` row, `Ionicons` `chatbox-ellipses-outline` as the leading icon (the same message icon the details card uses), a send `Pressable` (`send` icon) disabled when empty. Submit on Enter (`onSubmitEditing`) and the send button; keyboard handled by `KeyboardAvoidingView` (`padding` on iOS, `height` on Android, none on web).
7. **Messages are in memory** (`useReducer`/`useState` in the screen), cleared when the screen closes. No persistence.
8. **No new dependency.**

### Proposed tokens
None expected: guest bubble = `bg-primary-container` + `text-on-primary-container`, answer card = `bg-tertiary-fixed` + `on-tertiary-fixed*` (same as the details cards), chips = `bg-surface-container` with `border-outline-variant`. If a role is missing in `global.css`, I add it there first and list it in the report.

## Step-by-Step Implementation
1. `src/features/ask-stay/sample-answers.ts`: `Topic` type, `TOPICS` (id, label, keywords), `ANSWERS` (per topic: title, lines, source), `NOT_FOUND` card, `topicsForQuestion(text)`.
2. `src/features/ask-stay/messages.ts`: `Message` type (`guest` text or `assistant` cards), `replyFor(topicIds)`; keeps this logic pure and unit-checkable with a Node script.
3. Components in `src/features/ask-stay/`: `answer-card.tsx` (title, lines, "Source: ..." in `labelMd`), `message-list.tsx` (inverted-free `FlatList` or `ScrollView`, scrolls to the end on new message, empty state with intro and chips), `topic-chips.tsx` (horizontal `ScrollView`, each chip a `Pressable`), `chat-input.tsx`, `ask-stay-screen.tsx` (header with back button and stay title, list, chips, input).
4. Route `src/app/ask/[id].tsx` (`key={id}` like the stay route) and `Stack.Screen name="ask/[id]"` in `src/app/_layout.tsx` inside the signed-in guard.
5. Details screen: the "Ask about policies" `DisclosureCard` becomes a navigating card (`onPress` opens `/ask/<id>`; chevron-forward, no `expanded` state); remove the now unused `house_rules` branch of the `open` state and its toggle event. Keep the card visible for every stay (it no longer depends on `houseRules`/`checkInOut` existing).
6. Stay title for the header: reuse `useStayDetails(id)` (cached per id) so it works on a cold link; loading falls back to the plain title "Ask about this stay".
7. Analytics (events listed where they fire): `ask_stay_opened` (`stay_id`), `ask_stay_message_sent` (`stay_id`, `source` chip/typed, `topic_count`, `answered` boolean), `ask_stay_topic_tapped` (`stay_id`, `topic` id from the fixed list). Never the typed text. Existing `stay_policy_toggled` stays for cancellation only.
8. Accessibility: chips and send have labels; the reply container is a polite live region so a screen reader announces new answers; input has `accessibilityLabel`; touch targets at least 44 pt.
9. AGENTS.md update at closeout: add the route, the sample-data status and the entry change under "Property details"; drop the "Ask about policies shows house rules" wording.

## Verification
- `npx expo lint` and `npx tsc --noEmit` pass.
- Node check of `topicsForQuestion`: "can I bring my dog" gives Pets, "when is check in and what are the rules" gives two topics, "do you have a pool" gives none (not-found card).
- Web at phone viewport (`http://localhost:8081`): open a stay, tap "Ask about policies", tap a chip, type a question, back button; check no nested-button warning and no console errors.
- Android emulator (adb screenshots): same flow, keyboard does not cover the input, dark mode via `adb shell cmd uimode night yes|no`, font scale 1.3.
- iOS: not checkable on this Linux machine; the report will say so, unless native-sim is used.
- Empty, reply and not-found states each seen; PostHog events visible in code and carrying no text.
- Compare against the details screen for color, radius and type consistency (no chat design to match).

## Result
Built, then revised after review of PR #20: answers now come from the stay's real Sanity policy text, matching is whole-word, and the screen handles loading, error and not-found. `npx expo lint` clean; `tsc` shows only the existing `global.css` declaration error; `topicsForQuestion` checked in Node (dog gives Pets, check in and rules gives two topics, pool/location/coffee give none). Not run on web, Android or iOS: no `.env.local`, Metro or emulator here.

Final: rebuilt to the supplied light/dark designs (408f2b0, duplicate-key error fixed), then a temporary Appearance switcher was added on Profile (1f920e8). `npx expo lint` and `npx tsc --noEmit` clean. The user tested the chat and switcher on web and Android locally and confirmed they work; iOS not checked.
