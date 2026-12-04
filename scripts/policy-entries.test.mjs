// node --import ./scripts/register-ts-resolver.mjs --test scripts/policy-entries.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  MAX_ENTRIES,
  parseOutline,
  pathsSchema,
  resultText,
  stripFootnotes,
  toPolicyCard,
  toPolicyEntry,
} from "../src/features/ask-stay/policy-entries.ts";

const OUTLINE = `# loomstay_policies: Context

## Knowledge bases

### LoomStay guest policies — Answer booking and policy questions from guests.
Knowledge base id: \`kbO2Jk8X4394\`

Lead with: cancellation and refunds.
2 entries.

cancellation_and_refunds
rules_during_your_stay`;

test("reads the id, title and entry paths from the outline", () => {
  assert.deepEqual(parseOutline(OUTLINE), {
    kbId: "kbO2Jk8X4394",
    kbTitle: "LoomStay guest policies",
    paths: ["cancellation_and_refunds", "rules_during_your_stay"],
  });
});

test("drops [core] and [peripheral] tags and duplicate paths", () => {
  const text = OUTLINE.replace("cancellation_and_refunds", "cancellation_and_refunds [core]\ncancellation_and_refunds");
  assert.deepEqual(parseOutline(text)?.paths, ["cancellation_and_refunds", "rules_during_your_stay"]);
});

test("an outline without an id, a count line or entries gives null", () => {
  assert.equal(parseOutline("nothing here"), null);
  assert.equal(parseOutline(OUTLINE.replace(/Knowledge base id:.*\n/, "")), null);
  assert.equal(parseOutline(OUTLINE.replace("2 entries.", "")), null);
  assert.equal(parseOutline(OUTLINE.replace(/\n\ncancellation_and_refunds\nrules_during_your_stay/, "")), null);
});

test("the schema accepts outline paths and rejects others or too many", () => {
  const schema = pathsSchema(["a", "b", "c", "d"]);
  assert.deepEqual(schema.parse({ paths: [] }), { paths: [] });
  assert.deepEqual(schema.parse({ paths: ["a", "b"] }), { paths: ["a", "b"] });
  assert.equal(schema.safeParse({ paths: ["x"] }).success, false);
  assert.equal(schema.safeParse({ paths: ["a", "b", "c", "d"] }).success, MAX_ENTRIES >= 4);
  assert.throws(() => pathsSchema([]));
});

const ENTRY = `# Cancellation and Refunds

Guest cancellation policy tiers.

## Tiers

| Tier | Free cancellation | Cancelling later |
|---|---|---|
| Flexible | Until 24 hours before check-in: full refund | First night not refunded[^req5ofv3p2][^qhpzh7mkjg] |

Cleaning fee: refunded in full[^umz3fwb4br].

[^req5ofv3p2]: "Cancel up to 24 hours before check-in" (Flexible cancellation, line 12)

[^qhpzh7mkjg]: "first night is not refunded" (Flexible cancellation, line 12)

[^umz3fwb4br]: "The cleaning fee is refunded in full until check-in" (Moderate cancellation, line 12)
`;

test("stripFootnotes removes markers and definitions and nothing else", () => {
  const out = stripFootnotes(ENTRY);
  assert.equal(out.includes("[^"), false);
  assert.equal(out.includes("Cancel up to 24 hours before"), false);
  assert.ok(out.includes("| Flexible | Until 24 hours before check-in: full refund | First night not refunded |"));
  assert.ok(out.includes("Cleaning fee: refunded in full."));
  assert.ok(out.endsWith("Cleaning fee: refunded in full."));
});

test("toPolicyEntry takes the title from the heading and keeps the rest verbatim", () => {
  const entry = toPolicyEntry("cancellation_and_refunds", ENTRY);
  assert.equal(entry.title, "Cancellation and Refunds");
  assert.ok(entry.markdown.startsWith("Guest cancellation policy tiers."));
  assert.equal(entry.markdown.includes("# Cancellation"), false);
  assert.ok(entry.markdown.includes("## Tiers"));
});

test("an entry with no heading falls back to its path", () => {
  assert.equal(toPolicyEntry("some_path", "Just text").title, "some_path");
});

test("the card carries the markdown, the source and the answered flag", () => {
  const card = toPolicyCard(toPolicyEntry("p", ENTRY), "LoomStay guest policies");
  assert.equal(card.topic, "policy");
  assert.equal(card.answered, true);
  assert.equal(card.source, "Source: LoomStay guest policies, Cancellation and Refunds");
  assert.equal(card.sourceName, "Loom Stay policies");
  assert.deepEqual(card.lines, []);
});

test("resultText joins text blocks and gives null for anything else", () => {
  assert.equal(resultText({ content: [{ type: "text", text: "a" }, { type: "image" }, { type: "text", text: "b" }] }), "a\nb");
  assert.equal(resultText({ content: [] }), null);
  assert.equal(resultText(null), null);
  assert.equal(resultText({}), null);
});

import { parseBlocks } from "../src/features/ask-stay/policy-blocks.ts";

const RULES = `Policies once a guest arrives.

## House rules

Rules vary by stay. Common to both: **no parties**, quiet hours start at 10 pm.

| | Standard | Relaxed |
|---|---|---|
| Pets | Not allowed | Welcome; must not be left alone in the home |
| Gatherings | Not allowed | Small gatherings are fine |

- First point
- Second *point*

1. One
2. Two`;

const plain = (runs) => runs.map((r) => r.text).join("");

test("parseBlocks reads headings, paragraphs, tables and lists in order", () => {
  const blocks = parseBlocks(RULES);
  assert.deepEqual(blocks.map((b) => b.type), ["paragraph", "heading", "paragraph", "table", "list", "list"]);
  assert.equal(blocks[1].level, 2);
  assert.equal(plain(blocks[1].runs), "House rules");
});

test("parseBlocks keeps bold runs and every word of a paragraph", () => {
  const paragraph = parseBlocks(RULES)[2];
  assert.equal(plain(paragraph.runs), "Rules vary by stay. Common to both: no parties, quiet hours start at 10 pm.");
  assert.deepEqual(paragraph.runs.filter((r) => r.bold).map((r) => r.text), ["no parties"]);
});

test("parseBlocks reads table head and rows cell by cell", () => {
  const table = parseBlocks(RULES)[3];
  assert.deepEqual(table.head.map(plain), ["", "Standard", "Relaxed"]);
  assert.equal(table.rows.length, 2);
  assert.deepEqual(table.rows[0].map(plain), ["Pets", "Not allowed", "Welcome; must not be left alone in the home"]);
});

test("parseBlocks reads bullet and numbered lists", () => {
  const [, , , , bullets, numbers] = parseBlocks(RULES);
  assert.equal(bullets.ordered, false);
  assert.deepEqual(bullets.items.map(plain), ["First point", "Second point"]);
  assert.equal(numbers.ordered, true);
  assert.deepEqual(numbers.items.map(plain), ["One", "Two"]);
});

test("parseBlocks shows raw HTML as text and never as markup", () => {
  const [block] = parseBlocks("<script>alert(1)</script>");
  assert.equal(block.type, "paragraph");
  assert.ok(plain(block.runs).includes("<script>"));
});

test("a real stripped entry parses with its table intact", () => {
  const entry = toPolicyEntry("cancellation_and_refunds", ENTRY);
  const table = parseBlocks(entry.markdown).find((b) => b.type === "table");
  assert.deepEqual(table.head.map(plain), ["Tier", "Free cancellation", "Cancelling later"]);
  assert.equal(plain(table.rows[0][2]), "First night not refunded");
});
