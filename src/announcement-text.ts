import type { JSONContent } from "@tiptap/react";

export type AnnouncementText = string | JSONContent;
type Weight = 300 | 700;

type Run = { text: string; weight: Weight };
type Block = { runs: Run[]; heading: boolean; indent: number; marker?: string };
type Word = { runs: Run[]; space: Run | null };
type Line = {
  runs: Run[];
  size: number;
  height: number;
  inset: number;
  markerInset: number;
  marker?: string;
};

export function announcementTextDocument(value: AnnouncementText): JSONContent {
  if (typeof value !== "string") return value;
  return {
    type: "doc",
    content: value.replaceAll("\r\n", "\n").split("\n").map((text) => ({
      type: "paragraph",
      content: text ? [{ type: "text", text }] : undefined,
    })),
  };
}

function getTextBlocks(document: JSONContent) {
  const blocks: Block[] = [];
  function addNode(node: JSONContent, indent = 0, marker?: string) {
    if (node.type === "bulletList" || node.type === "orderedList") {
      const start = Number(node.attrs?.start) || 1;
      node.content?.forEach((item, index) => {
        item.content?.forEach((child, childIndex) => {
          const label = node.type === "bulletList" ? "–" : `${start + index}.`;
          addNode(child, indent + 1, childIndex === 0 ? label : undefined);
        });
      });
      return;
    }
    const heading = node.type === "heading";
    const runs = (node.content ?? []).map((inline): Run => ({
      text: inline.type === "hardBreak" ? "\n" : inline.text ?? "",
      weight: heading || inline.marks?.some((mark) => mark.type === "bold") ? 700 : 300,
    }));
    blocks.push({ runs, heading, indent, marker });
  }
  document.content?.forEach((node) => addNode(node));
  return blocks;
}

export function getPlainAnnouncementText(value: AnnouncementText): string | null {
  if (typeof value === "string") return value;
  const blocks = getTextBlocks(value);
  if (blocks.some((block) =>
    block.heading || block.indent || block.runs.some((run) => run.weight === 700)
  )) return null;
  return blocks.map((block) => block.runs.map((run) => run.text).join("")).join("\n");
}

function pushRun(target: Run[], run: Run) {
  const last = target.at(-1);
  if (last?.weight === run.weight) last.text += run.text;
  else target.push({ ...run });
}

function splitIntoWords(runs: Run[]) {
  const paragraphs: Word[][] = [[]];
  let word: Word | undefined;
  let space: Run | null = null;
  for (const run of runs) {
    for (const part of run.text.match(/\n|[^\S\n]+|\S+/g) ?? []) {
      if (part === "\n") {
        paragraphs.push([]);
        word = undefined;
        space = null;
      } else if (!part.trim()) {
        word = undefined;
        space = { text: " ", weight: run.weight };
      } else {
        if (!word) {
          word = { runs: [], space };
          paragraphs.at(-1)!.push(word);
          space = null;
        }
        pushRun(word.runs, { text: part, weight: run.weight });
      }
    }
  }
  return paragraphs;
}

function wrapRuns(runs: Run[], width: number, measure: (runs: Run[]) => number) {
  const lines: Run[][] = [];
  for (const words of splitIntoWords(runs)) {
    let line: Run[] = [];
    for (const word of words) {
      const candidate = line.map((run) => ({ ...run }));
      if (line.length && word.space) pushRun(candidate, word.space);
      word.runs.forEach((run) => pushRun(candidate, run));
      if (measure(candidate) <= width) {
        line = candidate;
        continue;
      }

      if (line.length) lines.push(line);
      line = [];
      if (measure(word.runs) <= width) {
        word.runs.forEach((run) => pushRun(line, run));
        continue;
      }

      for (const run of word.runs) {
        for (const text of Array.from(run.text)) {
          const piece = { text, weight: run.weight };
          const next = line.map((item) => ({ ...item }));
          pushRun(next, piece);
          if (line.length && measure(next) > width) {
            lines.push(line);
            line = [piece];
          } else {
            line = next;
          }
        }
      }
    }
    lines.push(line);
  }
  return lines;
}

export function layoutAnnouncementText(
  value: AnnouncementText,
  width: number,
  bodySize: number,
  headingSize: number,
  measure: (text: string, weight: Weight, size: number) => number,
) {
  const lines: Line[] = [];
  for (const block of getTextBlocks(announcementTextDocument(value))) {
    const size = block.heading ? headingSize : bodySize;
    const lineHeight = size * (block.heading ? 1.16 : 1.28);
    const markerInset = Math.min(Math.max(0, block.indent - 1) * bodySize * 2.2, width / 2);
    const listGutter = Math.max(bodySize * 2.2, measure(block.marker ?? "", 300, bodySize) + bodySize * 0.6);
    const inset = markerInset + (block.indent ? listGutter : 0);
    const runs = block.heading
      ? block.runs.map((run) => ({ ...run, text: run.text.toLocaleUpperCase("de") }))
      : block.runs;
    const wrapped = wrapRuns(runs, width - inset, (parts) =>
      parts.reduce((sum, run) => sum + measure(run.text, run.weight, size), 0)
    );
    wrapped.forEach((part, index) => lines.push({
      runs: part,
      size,
      height: part.length || block.marker ? lineHeight : lineHeight * 0.68,
      inset,
      markerInset,
      marker: index === 0 ? block.marker : undefined,
    }));
  }
  while (lines.length > 1 && !lines.at(-1)!.runs.length && !lines.at(-1)!.marker) lines.pop();
  return { lines, height: lines.reduce((sum, line) => sum + line.height, 0) };
}
