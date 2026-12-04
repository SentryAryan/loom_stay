import MarkdownIt from "markdown-it";

// Pure: turns a Knowledge Base entry's Markdown into the few block kinds the chat draws (headings,
// paragraphs, lists, tables with bold/italic runs). No React imports, so node --test can run it.
// Raw HTML in an entry stays plain text (`html: false`), and links are shown as their text.

export interface Run {
  text: string;
  bold: boolean;
  italic: boolean;
}

export type Block =
  | { type: "heading"; level: number; runs: Run[] }
  | { type: "paragraph"; runs: Run[] }
  | { type: "list"; ordered: boolean; items: Run[][] }
  | { type: "table"; head: Run[][]; rows: Run[][][] };

const parser = new MarkdownIt({ html: false, linkify: false });

type Token = ReturnType<typeof parser.parse>[number];

function inlineRuns(token: Token | undefined): Run[] {
  const runs: Run[] = [];
  let bold = false;
  let italic = false;
  for (const child of token?.children ?? []) {
    if (child.type === "strong_open") bold = true;
    else if (child.type === "strong_close") bold = false;
    else if (child.type === "em_open") italic = true;
    else if (child.type === "em_close") italic = false;
    else if (child.type === "softbreak" || child.type === "hardbreak") runs.push({ text: "\n", bold, italic });
    else if (child.content) runs.push({ text: child.content, bold, italic });
  }
  return runs;
}

/** Index of the token that closes the one opened at `start` (same type with `_close`). */
function closeIndex(tokens: Token[], start: number): number {
  const closeType = tokens[start].type.replace("_open", "_close");
  let depth = 0;
  for (let i = start; i < tokens.length; i++) {
    if (tokens[i].type === tokens[start].type) depth++;
    else if (tokens[i].type === closeType && --depth === 0) return i;
  }
  return tokens.length - 1;
}

function readList(tokens: Token[], start: number, end: number): Run[][] {
  const items: Run[][] = [];
  for (let i = start + 1; i < end; i++) {
    if (tokens[i].type === "list_item_open") {
      const itemEnd = closeIndex(tokens, i);
      const inline = tokens.slice(i, itemEnd).find((t) => t.type === "inline");
      items.push(inlineRuns(inline));
      i = itemEnd;
    }
  }
  return items;
}

function readTable(tokens: Token[], start: number, end: number): Block {
  const head: Run[][] = [];
  const rows: Run[][][] = [];
  let cells: Run[][] = [];
  let inHead = false;
  for (let i = start + 1; i < end; i++) {
    const type = tokens[i].type;
    if (type === "thead_open") inHead = true;
    else if (type === "thead_close") inHead = false;
    else if (type === "tr_open") cells = [];
    else if (type === "inline") cells.push(inlineRuns(tokens[i]));
    else if (type === "tr_close") {
      if (inHead) head.push(...cells);
      else rows.push(cells);
    }
  }
  return { type: "table", head, rows };
}

export function parseBlocks(markdown: string): Block[] {
  const tokens = parser.parse(markdown, {});
  const blocks: Block[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.type === "heading_open") {
      blocks.push({ type: "heading", level: Number(token.tag.slice(1)), runs: inlineRuns(tokens[i + 1]) });
      i = closeIndex(tokens, i);
    } else if (token.type === "paragraph_open") {
      blocks.push({ type: "paragraph", runs: inlineRuns(tokens[i + 1]) });
      i = closeIndex(tokens, i);
    } else if (token.type === "bullet_list_open" || token.type === "ordered_list_open") {
      const end = closeIndex(tokens, i);
      blocks.push({ type: "list", ordered: token.type === "ordered_list_open", items: readList(tokens, i, end) });
      i = end;
    } else if (token.type === "table_open") {
      const end = closeIndex(tokens, i);
      blocks.push(readTable(tokens, i, end));
      i = end;
    }
  }
  return blocks;
}
