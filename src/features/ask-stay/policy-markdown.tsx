import { Ionicons } from "@expo/vector-icons";
import { Text, View } from "react-native";

import { AppText } from "@/components/app-text";
import { useThemeColors } from "@/theme";

import { parseBlocks, type Block, type Run } from "./policy-blocks";

// Draws a Knowledge Base entry inside the tinted answer card. Only the block kinds the entries use
// (headings, paragraphs, lists, tables); every color and type style is a design-system token.

function Runs({ runs }: { runs: Run[] }) {
  return (
    <>
      {runs.map((run, i) => (
        <Text
          key={i}
          className={`${run.bold ? "font-jakarta-bold" : ""} ${run.italic ? "italic" : ""}`}
        >
          {run.text}
        </Text>
      ))}
    </>
  );
}

function ListRows({ block }: { block: Extract<Block, { type: "list" }> }) {
  const colors = useThemeColors();
  return (
    <View className="gap-sm">
      {block.items.map((item, i) => (
        <View key={i} className="flex-row items-start gap-2.5">
          {block.ordered ? (
            <AppText variant="labelMd" numeric className="w-4 text-on-tertiary-fixed-variant">
              {i + 1}.
            </AppText>
          ) : (
            <View className="mt-0.5">
              <Ionicons name="checkmark" size={16} color={colors.onTertiaryFixedVariant} />
            </View>
          )}
          <AppText variant="bodyMd" className="flex-1 text-on-tertiary-fixed">
            <Runs runs={item} />
          </AppText>
        </View>
      ))}
    </View>
  );
}

function TableBlock({ block }: { block: Extract<Block, { type: "table" }> }) {
  return (
    <View className="overflow-hidden rounded-xl border border-outline-variant bg-tertiary-fixed-low">
      <View className="flex-row bg-tertiary-fixed">
        {block.head.map((cell, i) => (
          <View key={i} className={`flex-1 p-sm ${i > 0 ? "border-l border-outline-variant" : ""}`}>
            <AppText variant="labelMd" className="text-on-tertiary-fixed">
              <Runs runs={cell} />
            </AppText>
          </View>
        ))}
      </View>
      {block.rows.map((row, r) => (
        <View key={r} className="flex-row border-t border-outline-variant">
          {row.map((cell, i) => (
            <View key={i} className={`flex-1 p-sm ${i > 0 ? "border-l border-outline-variant" : ""}`}>
              <AppText
                variant={i === 0 ? "labelMd" : "bodySm"}
                className={i === 0 ? "text-on-tertiary-fixed" : "text-on-tertiary-fixed-variant"}
              >
                <Runs runs={cell} />
              </AppText>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

function BlockView({ block }: { block: Block }) {
  switch (block.type) {
    case "heading":
      return (
        <AppText
          variant={block.level <= 2 ? "headlineSm" : "labelMd"}
          accessibilityRole="header"
          className="pt-sm text-on-tertiary-fixed"
        >
          <Runs runs={block.runs} />
        </AppText>
      );
    case "paragraph":
      return (
        <AppText variant="bodyMd" className="text-on-tertiary-fixed">
          <Runs runs={block.runs} />
        </AppText>
      );
    case "list":
      return <ListRows block={block} />;
    case "table":
      return <TableBlock block={block} />;
  }
}

export function PolicyMarkdown({ markdown }: { markdown: string }) {
  const blocks = parseBlocks(markdown);
  return (
    <View className="gap-sm">
      {blocks.map((block, i) => (
        <BlockView key={i} block={block} />
      ))}
    </View>
  );
}
