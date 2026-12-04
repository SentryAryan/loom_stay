import type {
  Policy,
  StayDetails,
} from "@/features/stay-details/sanity-stay-details";

export type TopicId = "house_rules" | "check_in_out" | "cancellation" | "pets";

/** A rule line (shown with a check) or a plain paragraph of policy text. */
export interface CardLine {
  text: string;
  bullet: boolean;
}

export interface AnswerCard {
  /** Topic id, "policy" for a Knowledge Base entry, or "not_found" for the notice card. */
  topic: TopicId | "policy" | "not_found";
  title: string;
  lines: readonly CardLine[];
  /** Knowledge Base entry text as Markdown (policy cards only); shown instead of `lines`. */
  markdown?: string;
  /** Full source text, kept for the accessibility label. */
  source: string;
  /** Short source shown in the chip, e.g. "House rules". */
  sourceName: string;
  /** False for the "nothing listed" and not-found cards, which carry no policy text. */
  answered: boolean;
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
    keywords: ["check in", "checkin", "check out", "checkout", "arrive", "arrival", "key", "keys"],
  },
  {
    id: "cancellation",
    label: "Cancellation",
    keywords: ["cancel", "cancels", "cancelled", "canceled", "cancelling", "canceling", "cancellation", "refund", "refunds", "change my booking"],
  },
  {
    id: "pets",
    label: "Pets",
    keywords: ["pet", "pets", "dog", "dogs", "puppy", "puppies", "cat", "cats", "kitten", "kittens", "animal", "animals"],
  },
];

const PET_WORDS = new Set(TOPICS.find((t) => t.id === "pets")?.keywords ?? []);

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

function policyLines(policy: Policy): CardLine[] {
  return [
    ...policy.rules.map((rule) => ({ text: rule, bullet: true })),
    { text: policy.body, bullet: false },
  ];
}

function fromPolicy(topic: TopicId, policy: Policy): AnswerCard {
  return {
    topic,
    title: policy.title,
    lines: policyLines(policy),
    source: `Source: ${policy.title}, Loom Stay policy`,
    sourceName: policy.title,
    answered: true,
  };
}

function missing(topic: TopicId, label: string): AnswerCard {
  return {
    topic,
    title: label,
    lines: [{ text: "This stay has nothing listed for this topic.", bullet: false }],
    source: "Source: Loom Stay support",
    sourceName: "Loom Stay support",
    answered: false,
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
        lines: lines.map((rule) => ({ text: rule, bullet: true })),
        source: `Source: ${rules.title}, Loom Stay policy`,
        sourceName: rules.title,
        answered: true,
      };
    }
  }
}

const NOT_FOUND: AnswerCard = {
  topic: "not_found",
  title: "We couldn't find that",
  lines: [
    {
      text: "Nothing in this stay's details or Loom Stay's policies answers that question.",
      bullet: false,
    },
  ],
  source: "Source: Loom Stay support",
  sourceName: "Loom Stay support",
  answered: false,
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
