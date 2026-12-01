import type {
  Policy,
  StayDetails,
} from "@/features/stay-details/sanity-stay-details";

export type TopicId = "house_rules" | "check_in_out" | "cancellation" | "pets";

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
  /** Whole words or phrases, lower case, no punctuation (hyphens count as spaces). */
  keywords: readonly string[];
}

export const TOPICS: readonly Topic[] = [
  {
    id: "house_rules",
    label: "House rules",
    keywords: ["rule", "rules", "smoke", "smoking", "party", "parties", "quiet", "noise", "visitor", "visitors"],
  },
  {
    id: "check_in_out",
    label: "Check-in and out",
    keywords: ["check in", "checkin", "check out", "checkout", "arrive", "arrival", "key", "keys", "late"],
  },
  {
    id: "cancellation",
    label: "Cancellation",
    keywords: ["cancel", "cancels", "cancelling", "canceling", "cancellation", "refund", "refunds", "change my booking"],
  },
  {
    id: "pets",
    label: "Pets",
    keywords: ["pet", "pets", "dog", "dogs", "cat", "cats", "animal", "animals"],
  },
];

const PET_WORDS = new Set(["pet", "pets", "dog", "dogs", "cat", "cats", "animal", "animals"]);

function words(text: string): string[] {
  return text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
}

/** Topics whose keywords appear in the question as whole words, in `TOPICS` order. */
export function topicsForQuestion(text: string): TopicId[] {
  const padded = ` ${words(text).join(" ")} `;
  return TOPICS.filter((t) =>
    t.keywords.some((k) => padded.includes(` ${k} `)),
  ).map((t) => t.id);
}

function policyLines(policy: Policy): string[] {
  return [...policy.rules.map((rule) => `• ${rule}`), policy.body];
}

function fromPolicy(topic: TopicId, policy: Policy): AnswerCard {
  return {
    topic,
    title: policy.title,
    lines: policyLines(policy),
    source: `Source: ${policy.title}, Loom Stay policy`,
  };
}

function missing(topic: TopicId, label: string): AnswerCard {
  return {
    topic,
    title: label,
    lines: [
      "This stay has nothing listed for this topic.",
      "Contact Loom Stay support and they will help.",
    ],
    source: "Source: Loom Stay support",
  };
}

// Only the stay's own policy text, word for word. Pets are answered with the house-rule lines that
// mention them; when none do, the topic says so instead of guessing.
function answerFor(stay: StayDetails, topic: TopicId): AnswerCard {
  const label = TOPICS.find((t) => t.id === topic)?.label ?? "";
  switch (topic) {
    case "house_rules":
      return stay.houseRules
        ? fromPolicy(topic, stay.houseRules)
        : missing(topic, label);
    case "check_in_out":
      return stay.checkInOut
        ? fromPolicy(topic, stay.checkInOut)
        : missing(topic, label);
    case "cancellation":
      return stay.cancellation
        ? fromPolicy(topic, stay.cancellation)
        : missing(topic, label);
    case "pets": {
      const rules = stay.houseRules;
      const lines = rules
        ? rules.rules.filter((rule) =>
            words(rule).some((w) => PET_WORDS.has(w)),
          )
        : [];
      if (!rules || lines.length === 0) return missing(topic, label);
      return {
        topic,
        title: label,
        lines: lines.map((rule) => `• ${rule}`),
        source: `Source: ${rules.title}, Loom Stay policy`,
      };
    }
  }
}

const NOT_FOUND: AnswerCard = {
  topic: "not_found",
  title: "We couldn't find that",
  lines: [
    "Nothing in this stay's information or Loom Stay's policies answers that question.",
    "Contact Loom Stay support and they will help.",
  ],
  source: "Source: Loom Stay support",
};

/** One card per topic, in the order given; no topics gives the single not-found card. */
export function replyFor(
  stay: StayDetails,
  topics: readonly TopicId[],
): AnswerCard[] {
  return topics.length > 0
    ? topics.map((id) => answerFor(stay, id))
    : [NOT_FOUND];
}
