import { test } from "node:test";
import { equal, deepEqual, ok } from "node:assert/strict";
import {
  announcementTextDocument,
  getPlainAnnouncementText,
  hasAnnouncementText,
  joinAnnouncementText,
  layoutAnnouncementText,
} from "../src/announcement-text.ts";
import type { AnnouncementText } from "../src/announcement-text.ts";

const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const measure = (text: string, weight: 300 | 700, size: number) =>
  text.length * size * (weight === 700 ? 0.6 : 0.5);

test("existing plain text and manually inserted line breaks are still plain text", () => {
  const value = "Erste Zeile\r\n\r\nZweite Zeile\nDritte Zeile";
  equal(getPlainAnnouncementText(announcementTextDocument(value)), value.replaceAll("\r\n", "\n"));
});

test("joining Flyer columns keeps their order and formatting and skips empty columns", () => {
  const left: AnnouncementText = {
    type: "doc",
    content: [{ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Zeit" }] }],
  };
  const right: AnnouncementText = {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "Anmeldung", marks: [{ type: "bold" }] }] }],
  };
  const empty = announcementTextDocument(" \n\t");
  equal(hasAnnouncementText(empty), false);
  equal(joinAnnouncementText(left, empty), left);
  equal(joinAnnouncementText(empty, right), right);
  equal(joinAnnouncementText(empty, ""), "");
  deepEqual(joinAnnouncementText(left, right), {
    type: "doc",
    content: [...left.content!, ...right.content!],
  });
});

test("body headings use the large bold type, while only selected body text becomes bold", () => {
  const document: AnnouncementText = {
    type: "doc",
    content: [
      { type: "heading", content: [{ type: "text", text: "Wann und wo" }] },
      { type: "paragraph", content: [
        { type: "text", text: "Am " },
        { type: "text", text: "Markt", marks: [{ type: "bold" }] },
        { type: "hardBreak" },
        { type: "text", text: "Ab 15 Uhr" },
      ] },
    ],
  };
  equal(getPlainAnnouncementText(document), null);
  const { lines } = layoutAnnouncementText(document, 600, 30, 76, measure);
  equal(lines[0].size, 76);
  deepEqual(lines[0].runs, [{ text: "WANN UND WO", weight: 700 }]);
  deepEqual(lines[1].runs, [{ text: "Am ", weight: 300 }, { text: "Markt", weight: 700 }]);
  deepEqual(lines[2].runs, [{ text: "Ab 15 Uhr", weight: 300 }]);
});

test("list markers are drawn once, and wrapped list text keeps the hanging indent", () => {
  const document: AnnouncementText = {
    type: "doc",
    content: [
      { type: "bulletList", content: [{ type: "listItem", content: [paragraph("Eins zwei drei vier fünf")] }] },
      { type: "orderedList", attrs: { start: 9 }, content: [
        { type: "listItem", content: [paragraph("Neun")] },
        { type: "listItem", content: [paragraph("Zehn")] },
      ] },
    ],
  };
  const { lines, height } = layoutAnnouncementText(document, 190, 30, 76, measure);
  const markerLines = lines.filter((line) => line.marker);
  deepEqual(markerLines.map((line) => line.marker), ["–", "9.", "10."]);
  ok(lines.length > markerLines.length);
  ok(height > 0);
  equal(lines[0].inset, lines[1].inset);
  equal(lines[1].marker, undefined);
  equal(markerLines[1].inset, markerLines[2].inset);
  ok(markerLines[0].inset < 30);
  ok(markerLines[1].inset < 60);
});
