import { z } from "zod";

import type { AnswerCard } from "./answers";

// Pure helpers for the "LoomStay guest policies" Knowledge Base (no React or React Native imports,
// so scripts/policy-entries.test.mjs can run them). The model only picks entry paths from the
// outline; the text shown to the guest is the entry itself, minus footnote markers.

export const MAX_ENTRIES = 3;
export const POLICY_SOURCE_NAME = "Loom Stay policies";

export interface PolicyOutline {
  kbId: string;
  kbTitle: string;
  paths: string[];
}

const KB_ID_LINE = /Knowledge base id:\s*`([^`]+)`/;
const KB_TITLE_LINE = /^###\s+(.+?)(?:\s+[—–-]\s+.*)?$/m;
const ENTRY_COUNT_LINE = /^\d+\s+entr(?:y|ies)\.?$/;
const ENTRY_TAG = /\s*\[(?:core|peripheral)\]\s*$/;
const ENTRY_PATH = /^[A-Za-z0-9][A-Za-z0-9_\-./]*$/;

/**
 * Reads the text `initial_context` returns: the Knowledge Base id line, its title, and the entry
 * paths listed one per line after the "N entries." line. Null when the outline has no usable entry.
 */
export function parseOutline(text: string): PolicyOutline | null {
  const kbId = KB_ID_LINE.exec(text)?.[1];
  if (!kbId) return null;
  const kbTitle = KB_TITLE_LINE.exec(text)?.[1]?.trim() ?? "LoomStay guest policies";

  const lines = text.split(/\r?\n/).map((line) => line.trim());
  const countAt = lines.findIndex((line) => ENTRY_COUNT_LINE.test(line));
  if (countAt === -1) return null;
  const paths = lines
    .slice(countAt + 1)
    .map((line) => line.replace(ENTRY_TAG, ""))
    .filter((line) => ENTRY_PATH.test(line));
  const unique = Array.from(new Set(paths));
  return unique.length > 0 ? { kbId, kbTitle, paths: unique } : null;
}

/** The only shape the model may answer with: up to MAX_ENTRIES paths that exist in the outline. */
export function pathsSchema(paths: readonly string[]) {
  const [first, ...rest] = paths;
  if (first === undefined) throw new Error("outline has no entries");
  return z.object({ paths: z.array(z.enum([first, ...rest])).max(MAX_ENTRIES) });
}

/** Removes `[^id]` markers and `[^id]: ...` definition lines; every other character is kept. */
export function stripFootnotes(markdown: string): string {
  return markdown
    .replace(/^\[\^[^\]]+\]:.*$/gm, "")
    .replace(/\[\^[^\]]+\]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Text of an MCP tool result: its text blocks joined, or null when there is none. */
export function resultText(result: unknown): string | null {
  const content = (result as { content?: unknown } | null)?.content;
  if (!Array.isArray(content)) return null;
  const texts = content
    .map((block) => (block as { type?: string; text?: unknown }))
    .filter((block) => block.type === "text" && typeof block.text === "string")
    .map((block) => block.text as string);
  return texts.length > 0 ? texts.join("\n") : null;
}

export interface PolicyEntry {
  path: string;
  title: string;
  /** Entry text without its footnotes, and without the `# Title` line (the card shows the title). */
  markdown: string;
}

/** Splits a read entry into its title and body. The title falls back to the path. */
export function toPolicyEntry(path: string, rawText: string): PolicyEntry {
  const text = stripFootnotes(rawText);
  const heading = /^#\s+(.+)$/m.exec(text);
  if (!heading) return { path, title: path, markdown: text };
  return { path, title: heading[1].trim(), markdown: text.replace(heading[0], "").trim() };
}

export function toPolicyCard(entry: PolicyEntry, kbTitle: string): AnswerCard {
  return {
    topic: "policy",
    title: entry.title,
    lines: [],
    markdown: entry.markdown,
    source: `Source: ${kbTitle}, ${entry.title}`,
    sourceName: POLICY_SOURCE_NAME,
    answered: true,
  };
}
