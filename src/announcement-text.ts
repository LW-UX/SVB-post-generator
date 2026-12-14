import type { JSONContent } from "@tiptap/react";

export const ANNOUNCEMENT_TEXT_TOP_PADDING_RATIO = 0.1;

export type AnnouncementText = string | JSONContent;
type Weight = 300 | 700;

type Run = { text: string; weight: Weight };
type Block = { runs: Run[]; heading: boolean; indent: number; gutter: number; marker?: string };
type Word = { runs: Run[]; space: Run | null };
type Line = {
  runs: Run[];
  size: number;
  height: number;
  topPadding: number;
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

function getTextBlocks(
  document: JSONContent,
  measureGutter: (markers: string[]) => number = () => 0,
) {
  const blocks: Block[] = [];
  function addNode(node: JSONContent, indent = 0, gutter = 0, marker?: string) {
    if (node.type === "bulletList" || node.type === "orderedList") {
      const start = Number(node.attrs?.start) || 1;
      const items = node.content ?? [];
      const markers = items.map((_, index) => node.type === "bulletList" ? "–" : `${start + index}.`);
      const listGutter = measureGutter(markers);
      items.forEach((item, index) => {
        item.content?.forEach((child, childIndex) => {
          addNode(child, indent + 1, listGutter, childIndex === 0 ? markers[index] : undefined);
        });
      });
      return;
    }
    const heading = node.type === "heading";
    const runs = (node.content ?? []).map((inline): Run => ({
      text: inline.type === "hardBreak" ? "\n" : inline.text ?? "",
      weight: heading || inline.marks?.some((mark) => mark.type === "bold") ? 700 : 300,
    }));
    blocks.push({ runs, heading, indent, gutter, marker });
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

export function hasAnnouncementText(value: AnnouncementText): boolean {
  if (typeof value === "string") return Boolean(value.trim());
  return getTextBlocks(value).some((block) => block.runs.some((run) => run.text.trim()));
}

export function joinAnnouncementText(left: AnnouncementText, right: AnnouncementText): AnnouncementText {
  if (!hasAnnouncementText(right)) return hasAnnouncementText(left) ? left : "";
  if (!hasAnnouncementText(left)) return right;
  return {
    type: "doc",
    content: [
      ...(announcementTextDocument(left).content ?? []),
      ...(announcementTextDocument(right).content ?? []),
    ],
  };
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
  measureMarker = (text: string) => measure(text, 300, bodySize),
) {
  const lines: Line[] = [];
  const blocks = getTextBlocks(announcementTextDocument(value), (markers) =>
    markers.reduce((width, marker) => Math.max(width, measureMarker(marker)), 0) + bodySize * 0.28
  );
  for (const block of blocks) {
    const size = block.heading ? headingSize : bodySize;
    const topPadding = size * ANNOUNCEMENT_TEXT_TOP_PADDING_RATIO;
    const lineHeight = size * (block.heading ? 1.16 : 1.28) + topPadding;
    const markerInset = Math.min(Math.max(0, block.indent - 1) * bodySize * 2.2, width / 2);
    const inset = markerInset + block.gutter;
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
      topPadding,
      inset,
      markerInset,
      marker: index === 0 ? block.marker : undefined,
    }));
  }
  while (lines.length > 1 && !lines.at(-1)!.runs.length && !lines.at(-1)!.marker) lines.pop();
  return { lines, height: lines.reduce((sum, line) => sum + line.height, 0) };
}
