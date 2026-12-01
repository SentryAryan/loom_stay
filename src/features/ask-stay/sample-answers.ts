export type TopicId = "house_rules" | "check_in_out" | "cancellation" | "pets" | "cleaning_fee";

export interface AnswerCard {
  /** Topic id, or "not_found" for the notice card. */
  topic: TopicId | "not_found";
  title: string;
  lines: readonly string[];
  source: string;
}

interface Topic {
  id: TopicId;
  label: string;
  keywords: readonly string[];
}

export const TOPICS: readonly Topic[] = [
  { id: "house_rules", label: "House rules", keywords: ["rule", "smok", "party", "parties", "quiet", "noise", "visitor"] },
  { id: "check_in_out", label: "Check-in and out", keywords: ["check in", "check-in", "checkin", "check out", "check-out", "checkout", "arrive", "arrival", "key", "late"] },
  { id: "cancellation", label: "Cancellation", keywords: ["cancel", "refund", "change my booking"] },
  { id: "pets", label: "Pets", keywords: ["pet", "dog", "cat", "animal"] },
  { id: "cleaning_fee", label: "Cleaning fee", keywords: ["clean", "fee", "extra charge"] },
];

// SAMPLE: replaced by the Context endpoint in the backend step. The same text is shown for every
// stay; it is written to look like stay and policy text (shown word for word, with its source).
const ANSWERS: Record<TopicId, AnswerCard> = {
  house_rules: {
    topic: "house_rules",
    title: "House rules",
    lines: ["No smoking inside the property.", "No parties or events.", "Quiet hours are 10 pm to 8 am."],
    source: "Source: House rules, this stay",
  },
  check_in_out: {
    topic: "check_in_out",
    title: "Check-in and check-out",
    lines: ["Check-in is from 3 pm.", "Check-out is by 11 am.", "Self check-in with a keypad lock; the code is sent the day before arrival."],
    source: "Source: Check-in and check-out, this stay",
  },
  cancellation: {
    topic: "cancellation",
    title: "Cancellation policy",
    lines: ["Free cancellation up to 5 days before check-in.", "After that, the first night is not refunded."],
    source: "Source: Cancellation, Loom Stay policy",
  },
  pets: {
    topic: "pets",
    title: "Pets",
    lines: ["Well-behaved pets are welcome.", "Please tell the host before you arrive."],
    source: "Source: House rules, this stay",
  },
  cleaning_fee: {
    topic: "cleaning_fee",
    title: "Cleaning fee",
    lines: ["A one-time cleaning fee is added to the total.", "It is shown in the price details before you book."],
    source: "Source: Pricing, Loom Stay policy",
  },
};

const NOT_FOUND: AnswerCard = {
  topic: "not_found",
  title: "We couldn't find that",
  lines: ["Nothing in this stay's information or Loom Stay's policies answers that question.", "Contact Loom Stay support and they will help."],
  source: "Source: Loom Stay support",
};

export function topicsForQuestion(text: string): TopicId[] {
  const q = text.toLowerCase();
  return TOPICS.filter((t) => t.keywords.some((k) => q.includes(k))).map((t) => t.id);
}

/** One card per topic, in the order given; no topics gives the single not-found card. */
export function replyFor(topics: readonly TopicId[]): AnswerCard[] {
  return topics.length > 0 ? topics.map((id) => ANSWERS[id]) : [NOT_FOUND];
}
