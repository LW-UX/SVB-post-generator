import type { ChangeEvent, KeyboardEvent } from "react";
import { lazy, Suspense, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import ImageEditorDialog from "./ImageEditorDialog";
import {
  ANNOUNCEMENT_TEXT_TOP_PADDING_RATIO,
  getPlainAnnouncementText,
  hasAnnouncementText,
  joinAnnouncementText,
  layoutAnnouncementText,
} from "./announcement-text";
import type { AnnouncementText } from "./announcement-text";
import {
  cloneEditableBackground,
  drawEditableBackground,
  loadEditableBackground,
} from "./image-editor";
import type { BackgroundFormatKey, EditableBackgroundImage } from "./image-editor";
import {
  findFixture,
  getFixtureEditableValues,
} from "./fixtures";
import { getClubByLogoId } from "./club-database";
import {
  CERTIFICATE_FORMAT,
  INITIAL_CERTIFICATE_FORM,
  certificateFileName,
  createCertificatePdf,
  getCertificatePreviewUrl,
  renderCertificateGraphic,
} from "./certificate";
import type { CertificateFormState } from "./certificate";
import {
  certificateUsesLongStandingWording,
  certificateYearLabel,
  normalizeCertificateYears,
} from "./certificate-logic";
import type {
  FixtureEditableValues,
  FixtureHomeAway,
  FixtureOverrides,
} from "./fixtures";
import {
  encodeDraftImage,
  readDraftPhoto,
  readSessionDraft,
  writeDraftPhoto,
  writeSessionDraft,
} from "./session-draft";

const AnnouncementTextEditor = lazy(() => import("./AnnouncementTextEditor"));

type PostType = "matchday" | "result";
type FormatKey = BackgroundFormatKey;
type HomeAway = "home" | "away";
type TeamDesign = "first" | "second";
type MatchdayDesign = "classic" | "photo";
type PhotoEdge = "top" | "bottom";
type DateDisplay = "date-time" | "day-date" | "custom";
type Department = "football" | "general" | "certificate";
type AnnouncementPageCount = 1 | 2;
type AnnouncementPage = 1 | 2;
type AnnouncementDesign = "classic" | "photo";
type FlyerColumns = 1 | 2;

type OpponentCatalogEntry = {
  id: string;
  clubId?: string;
  name: string;
  searchVariants: string[];
  src: string;
  negativeSrc?: string;
};

type OpponentLogo = {
  positive: HTMLImageElement;
  negative?: HTMLImageElement;
};

type FormState = {
  clubName: string;
  opponentName: string;
  competition: string;
  competitionRegion: string;
  round: string;
  date: string;
  time: string;
  dateDisplay: DateDisplay;
  customDateUpperLine: string;
  customDateLargeLine: string;
  venue: string;
  venueAddress: string;
  headline: string;
  clubScore: string;
  opponentScore: string;
  halfTime: string;
  footer: string;
  homeAway: HomeAway;
};

function isFixtureEditableKey(
  key: keyof FormState,
): key is keyof FixtureEditableValues {
  return key === "opponentName" ||
    key === "round" ||
    key === "date" ||
    key === "time" ||
    key === "venue" ||
    key === "venueAddress";
}

type Assets = {
  clubLogo: HTMLImageElement | null;
  colorClubLogo: HTMLImageElement | null;
  opponentLogo: OpponentLogo | null;
  matchdayWordmark: HTMLImageElement | null;
  backgroundImage: EditableBackgroundImage | null;
};

type PhotoMatchdayState = {
  edge: PhotoEdge;
  textPosition: number;
};

const SVB_LOGOS = {
  blue: "./assets/svb-logo-blau-1906.svg",
  white: "./assets/svb-logo-weiss-1906.svg",
  color: "./assets/svb-logo-farbe-1906.svg",
};

const OPPONENT_LOGO_FILES = import.meta.glob<string>(
  "./assets/opponents/*.png",
  { eager: true, query: "?url", import: "default" },
);

const OPPONENT_NEGATIVE_LOGO_FILES = import.meta.glob<string>(
  "./assets/opponents/negative/*.png",
  { eager: true, query: "?url", import: "default" },
);

function germanTransliteration(value: string) {
  return value
    .replaceAll("ä", "ae")
    .replaceAll("ö", "oe")
    .replaceAll("ü", "ue")
    .replaceAll("ß", "ss");
}

function basicSearchValue(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replaceAll("ß", "ss")
    .toLocaleLowerCase("de")
    .trim();
}

function createSearchVariants(value: string) {
  const normalized = value.normalize("NFC").toLocaleLowerCase("de").trim();
  return Array.from(new Set([
    normalized,
    basicSearchValue(normalized),
    germanTransliteration(normalized),
  ]));
}

function createOpponentCatalog(): OpponentCatalogEntry[] {
  const negativeSources = new Map(
    Object.entries(OPPONENT_NEGATIVE_LOGO_FILES).map(([path, src]) => [
      path.slice(path.lastIndexOf("/") + 1).normalize("NFC"),
      src,
    ]),
  );
  return Object.entries(OPPONENT_LOGO_FILES)
    .map(([path, src]) => {
      const fileName = path.slice(path.lastIndexOf("/") + 1).normalize("NFC");
      const name = fileName.replace(/\.png$/i, "");
      const id = germanTransliteration(basicSearchValue(name))
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      const club = getClubByLogoId(id);
      const displayName = club?.name ?? name;
      const isSvb = id === "sv-bergheim";
      return {
        id,
        clubId: club?.id,
        name: displayName,
        searchVariants: Array.from(new Set([
          ...createSearchVariants(displayName),
          ...createSearchVariants(name),
        ])),
        src: isSvb ? SVB_LOGOS.blue : src,
        negativeSrc: isSvb ? SVB_LOGOS.white : negativeSources.get(fileName),
      };
    })
    .sort((left, right) => left.name.localeCompare(right.name, "de", { sensitivity: "base" }));
}

const OPPONENT_CATALOG = createOpponentCatalog();

type AnnouncementFormState = {
  design: AnnouncementDesign;
  image: EditableBackgroundImage | null;
  photoPageCount: AnnouncementPageCount;
  flyer: {
    columns: FlyerColumns;
    singleText: AnnouncementText | null;
    left: AnnouncementText;
    right: AnnouncementText;
  };
  title: string;
  subtitleBold: string;
  subtitleLight: string;
  secondHeadline: string;
  body: AnnouncementText;
  disclaimer: string;
};

type SessionForm = {
  department: Department;
  postType: PostType;
  teamDesign: TeamDesign;
  matchdayDesign: MatchdayDesign;
  photoMatchdayState: PhotoMatchdayState;
  formatKey: FormatKey;
  form: FormState;
  announcementForm: Omit<AnnouncementFormState, "image">;
  certificateForm: CertificateFormState;
  announcementPageCount: AnnouncementPageCount;
  announcementPage: AnnouncementPage;
  selectedOpponentId: string | null;
  activeFixtureId: string | null;
  fixtureOverrides: FixtureOverrides;
};

const FORMATS: Record<
  FormatKey,
  { label: string; short: string; width: number; height: number; exportScale: 1 | 2 }
> = {
  post: { label: "Instagram Post", short: "4:5", width: 1080, height: 1350, exportScale: 2 },
  story: { label: "Instagram Story", short: "9:16", width: 1080, height: 1920, exportScale: 2 },
  landscape: { label: "Querformat", short: "3:2", width: 1500, height: 1000, exportScale: 1 },
  widescreen: { label: "16:9 Querformat", short: "16:9", width: 1920, height: 1080, exportScale: 1 },
};

const RESULT_POST_FORMAT = {
  label: "Instagram Post",
  short: "4:5",
  width: 1080,
  height: 1350,
  exportScale: 2 as const,
};

const FORMAT_FILE_NAMES: Record<FormatKey, string> = {
  post: "Post",
  story: "Story",
  landscape: "Querformat",
  widescreen: "16-9",
};

const EMBED_ORIGINS = [
  "https://fussball.sportverein-bergheim.de",
  "https://www.sportverein-bergheim.de",
];

const MATCHDAY_ANGLE_DEGREES = 52;
const IMAGE_PLACEHOLDER_COLOR = "#e6ecf3"; // 10 % Vereinsblau (#00448a) auf Weiß

const TEAM_DESIGNS: Record<
  TeamDesign,
  { label: string; clubName: string; competition: string; competitionRegion: string }
> = {
  first: {
    label: "1. Mannschaft",
    clubName: "SV Bergheim",
    competition: "Kreisklasse",
    competitionRegion: "Augsburg Süd",
  },
  second: {
    label: "2. Mannschaft",
    clubName: "SV Bergheim II",
    competition: "A-Klasse",
    competitionRegion: "Augsburg Mitte",
  },
};

const INITIAL_FORM: FormState = {
  clubName: "SV Bergheim",
  opponentName: "TSV Schwabmünchen II",
  competition: "Kreisklasse",
  competitionRegion: "Augsburg Süd",
  round: "1. Spieltag",
  date: "2026-08-16",
  time: "15:00",
  dateDisplay: "date-time",
  customDateUpperLine: "",
  customDateLargeLine: "",
  venue: "Mößmann Sportanlage Hauptfeld",
  venueAddress: "Am Langen Berg 5, 86199 Augsburg",
  headline: "MATCHDAY",
  clubScore: "2",
  opponentScore: "0",
  halfTime: "1:0",
  footer: "",
  homeAway: "home",
};

const INITIAL_PHOTO_MATCHDAY_STATE: PhotoMatchdayState = {
  edge: "top",
  textPosition: 50,
};

const INITIAL_ANNOUNCEMENT_FORM: AnnouncementFormState = {
  design: "classic",
  image: null,
  photoPageCount: 2,
  flyer: { columns: 1, singleText: null, left: "", right: "" },
  title: "",
  subtitleBold: "",
  subtitleLight: "",
  secondHeadline: "",
  body: "",
  disclaimer: "",
};

const ANNOUNCEMENT_BODY_SIZE = 32;
const ANNOUNCEMENT_MIN_CAROUSEL_BODY_SIZE = 24;

const ANNOUNCEMENT_PLACEHOLDERS = {
  title: "Überschrift",
  subtitleBold: "Untere Zeile Bold",
  subtitleLight: "Untere Zeile Light",
  secondHeadline: "Überschrift",
  body: "Fließtext kann auch lange sein und mit mehreren Absätzen beginnen. Aber der Text ist immer zentriert auf der Seite. Der Text wächst also aus der Mitte heraus nach oben.",
};

const ANNOUNCEMENT_FIELD_PLACEHOLDERS = {
  subtitleBold: "z.B.: Datum",
  subtitleLight: "z.B.: Ort",
};

type AnnouncementTitleLayout = {
  cornerTopX: number;
  logoX: number;
  logoY: number;
  logoMaxWidth: number;
  logoMaxHeight: number;
  titleX: number;
  titleTopY: number;
  titleMaxWidth: number;
  lowerX: number;
  lowerBoldY: number;
  lowerLightY: number;
  lowerMaxWidth: number;
};

const ANNOUNCEMENT_TITLE_LAYOUTS: Record<FormatKey, AnnouncementTitleLayout> = {
  post: {
    cornerTopX: 0.27,
    logoX: 0.5,
    logoY: 0.36,
    logoMaxWidth: 0.19,
    logoMaxHeight: 0.235,
    titleX: 0.5,
    titleTopY: 0.505,
    titleMaxWidth: 0.94,
    lowerX: 0.5,
    lowerBoldY: 0.797,
    lowerLightY: 0.842,
    lowerMaxWidth: 0.86,
  },
  story: {
    cornerTopX: 0.18,
    logoX: 0.5,
    logoY: 0.31,
    logoMaxWidth: 0.2,
    logoMaxHeight: 0.19,
    titleX: 0.5,
    titleTopY: 0.47,
    titleMaxWidth: 0.9,
    lowerX: 0.5,
    lowerBoldY: 0.79,
    lowerLightY: 0.83,
    lowerMaxWidth: 0.84,
  },
  landscape: {
    cornerTopX: 0.21,
    logoX: 0.5,
    logoY: 0.26,
    logoMaxWidth: 0.14,
    logoMaxHeight: 0.25,
    titleX: 0.5,
    titleTopY: 0.43,
    titleMaxWidth: 0.82,
    lowerX: 0.5,
    lowerBoldY: 0.74,
    lowerLightY: 0.8,
    lowerMaxWidth: 0.76,
  },
  widescreen: {
    cornerTopX: 0.17,
    logoX: 0.5,
    logoY: 0.24,
    logoMaxWidth: 0.12,
    logoMaxHeight: 0.27,
    titleX: 0.5,
    titleTopY: 0.42,
    titleMaxWidth: 0.78,
    lowerX: 0.5,
    lowerBoldY: 0.72,
    lowerLightY: 0.79,
    lowerMaxWidth: 0.7,
  },
};

type MatchdayLayout = {
  cornerTopX: number;
  bottomCornerStartX?: number;
  bottomCornerRightY?: number;
  headerX: number;
  roundY: number;
  competitionY: number;
  regionY: number;
  leftLogoX: number;
  rightLogoX: number;
  logoY: number;
  logoMaxWidth: number;
  logoMaxHeight: number;
  largeTextSize?: number;
  smallTextSize?: number;
  versusY?: number;
  dateY: number;
  timeY: number;
  venueY?: number;
  addressY?: number;
};

const MATCHDAY_LAYOUTS: Record<FormatKey, MatchdayLayout> = {
  story: {
    cornerTopX: 0.18,
    headerX: 0.5,
    roundY: 0.214,
    competitionY: 0.274,
    regionY: 0.325,
    leftLogoX: 0.26,
    rightLogoX: 0.74,
    logoY: 0.51,
    logoMaxWidth: 0.34,
    logoMaxHeight: 0.245,
    versusY: 0.52,
    dateY: 0.725,
    timeY: 0.775,
    venueY: 0.86,
    addressY: 0.887,
  },
  post: {
    cornerTopX: 0.27,
    headerX: 0.5,
    roundY: 0.16,
    competitionY: 0.235,
    regionY: 0.295,
    leftLogoX: 0.255,
    rightLogoX: 0.745,
    logoY: 0.49,
    logoMaxWidth: 0.3,
    logoMaxHeight: 0.28,
    versusY: 0.505,
    dateY: 0.69,
    timeY: 0.77,
    venueY: 0.895,
    addressY: 0.93,
  },
  landscape: {
    cornerTopX: 0.21,
    headerX: 0.5,
    roundY: 0.12,
    competitionY: 0.205,
    regionY: 0.3,
    leftLogoX: 0.31,
    rightLogoX: 0.69,
    logoY: 0.55,
    logoMaxWidth: 0.24,
    logoMaxHeight: 0.36,
    versusY: 0.55,
    dateY: 0.77,
    timeY: 0.86,
  },
  widescreen: {
    cornerTopX: 0.17,
    bottomCornerStartX: 0.834375,
    bottomCornerRightY: 0.621778,
    headerX: 0.5,
    roundY: 0.245,
    competitionY: 0.345,
    regionY: 0.42,
    leftLogoX: 0.195,
    rightLogoX: 0.805,
    logoY: 0.455,
    logoMaxWidth: 0.2,
    logoMaxHeight: 0.46,
    dateY: 0.61,
    timeY: 0.71,
    venueY: 0.855,
    addressY: 0.905,
  },
};

const MONTHS = [
  "JAN",
  "FEB",
  "MÄR",
  "APR",
  "MAI",
  "JUN",
  "JUL",
  "AUG",
  "SEP",
  "OKT",
  "NOV",
  "DEZ",
];

const FULL_MONTHS = [
  "JANUAR",
  "FEBRUAR",
  "MÄRZ",
  "APRIL",
  "MAI",
  "JUNI",
  "JULI",
  "AUGUST",
  "SEPTEMBER",
  "OKTOBER",
  "NOVEMBER",
  "DEZEMBER",
];

const PHOTO_MONTHS = [
  "Jan",
  "Feb",
  "Mär",
  "Apr",
  "Mai",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Okt",
  "Nov",
  "Dez",
];

const WEEKDAYS = [
  "SONNTAG",
  "MONTAG",
  "DIENSTAG",
  "MITTWOCH",
  "DONNERSTAG",
  "FREITAG",
  "SAMSTAG",
];

function formatDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return value || "DATUM";
  return `${String(day).padStart(2, "0")} ${MONTHS[month - 1]} ${year}`;
}

function formatMatchdayDate(value: string) {
  const { weekday, dayMonth } = formatMatchdayDateParts(value);
  return `${weekday}, ${dayMonth}`;
}

function formatMatchdayDateParts(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) {
    return { weekday: "TAG", dayMonth: value.toUpperCase() || "DATUM" };
  }
  const date = new Date(year, month - 1, day, 12);
  return {
    weekday: WEEKDAYS[date.getDay()],
    dayMonth: `${day}. ${FULL_MONTHS[month - 1]}`,
  };
}

function formatPhotoDateParts(value: string) {
  const [, month, day] = value.split("-").map(Number);
  if (!month || !day) return { day: "", month: "" };
  return { day: String(day).padStart(2, "0"), month: PHOTO_MONTHS[month - 1] ?? "" };
}

function formatRound(value: string) {
  const trimmed = value.trim();
  const conventional = trimmed.match(/^spieltag\s+(\d+)$/i);
  if (conventional) return `${conventional[1]}. SPIELTAG`;
  if (/^\d+$/.test(trimmed)) return `${trimmed}. SPIELTAG`;
  return trimmed.toUpperCase();
}

function roundFilePart(value: string) {
  return value.replaceAll(".", "").trim() || "ohne Angabe";
}

function isFirefoxOnAndroid() {
  if (typeof navigator === "undefined") return false;
  return /Android/i.test(navigator.userAgent) && /Firefox\/\d+/i.test(navigator.userAgent);
}

function downloadFile(file: File) {
  // Firefox für Android öffnet darstellbare blob:-Dateien teilweise in einer
  // Einzelansicht und ignoriert dabei den vorgegebenen Downloadnamen. Ein
  // binärer MIME-Typ erzwingt dort den Download; die .png-Endung bleibt erhalten.
  const downloadableFile = isFirefoxOnAndroid()
    ? new Blob([file], { type: "application/x-binary" })
    : file;
  const url = URL.createObjectURL(downloadableFile);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = file.name;
  anchor.hidden = true;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function DownloadButton({ label, onClick, disabled }: { label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      className="primary-button preview-download-button"
      type="button"
      aria-label={`${label} herunterladen`}
      onClick={onClick}
      disabled={disabled}
    >
      <svg
        aria-hidden="true"
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4" />
      </svg>
      {label}
    </button>
  );
}

// Titel der Ankündigung als Dateinamen-Teil: Zeilenumbrüche zu Leerzeichen,
// im Dateisystem unzulässige Zeichen entfernen und die Länge begrenzen.
function announcementFileTitle(title: string) {
  const cleaned = title
    .replace(/[\\/:*?"<>|\p{Cc}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "Ankuendigung";
  if (cleaned.length <= 60) return cleaned;
  const cut = cleaned.slice(0, 60);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > 30 ? cut.slice(0, lastSpace) : cut).trim();
}

function fitFont(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxSize: number,
  minSize: number,
  weight = 800,
) {
  let size = maxSize;
  do {
    context.font = `${weight} ${size}px Arial, Helvetica, sans-serif`;
    if (context.measureText(text).width <= maxWidth) return size;
    size -= 2;
  } while (size > minSize);
  return minSize;
}

function createAngledGradient(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  degrees: number,
) {
  const angle = ((degrees - 90) * Math.PI) / 180;
  const directionX = Math.cos(angle);
  const directionY = Math.sin(angle);
  const length = Math.abs(width * directionX) + Math.abs(height * directionY);
  const centerX = width / 2;
  const centerY = height / 2;

  return context.createLinearGradient(
    centerX - (directionX * length) / 2,
    centerY - (directionY * length) / 2,
    centerX + (directionX * length) / 2,
    centerY + (directionY * length) / 2,
  );
}

function drawImageContained(
  context: CanvasRenderingContext2D,
  image: HTMLImageElement,
  centerX: number,
  centerY: number,
  maxWidth: number,
  maxHeight: number,
  tintColor?: string,
) {
  const sourceWidth = image.naturalWidth || image.width;
  const sourceHeight = image.naturalHeight || image.height;
  if (sourceWidth <= 0 || sourceHeight <= 0) return false;

  const scale = Math.min(maxWidth / sourceWidth, maxHeight / sourceHeight);
  const width = sourceWidth * scale;
  const height = sourceHeight * scale;

  if (!tintColor) {
    context.drawImage(image, centerX - width / 2, centerY - height / 2, width, height);
    return true;
  }

  const transform = context.getTransform();
  const renderScale = Math.max(
    Math.hypot(transform.a, transform.b),
    Math.hypot(transform.c, transform.d),
    1,
  );
  const tintedCanvas = document.createElement("canvas");
  tintedCanvas.width = Math.max(1, Math.ceil(width * renderScale));
  tintedCanvas.height = Math.max(1, Math.ceil(height * renderScale));
  const tintedContext = tintedCanvas.getContext("2d");
  if (!tintedContext) return false;

  tintedContext.drawImage(image, 0, 0, tintedCanvas.width, tintedCanvas.height);
  tintedContext.globalCompositeOperation = "source-in";
  tintedContext.fillStyle = tintColor;
  tintedContext.fillRect(0, 0, tintedCanvas.width, tintedCanvas.height);
  context.drawImage(tintedCanvas, centerX - width / 2, centerY - height / 2, width, height);
  return true;
}

function loadImageSource(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Das Bild konnte nicht geladen werden."));
    image.src = src;
  });
}

function canvasToImage(canvas: HTMLCanvasElement) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("Die Bildmaske konnte nicht erstellt werden."));
        return;
      }

      const url = URL.createObjectURL(blob);
      const image = new Image();
      image.onload = () => {
        URL.revokeObjectURL(url);
        resolve(image);
      };
      image.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("Die Bildmaske konnte nicht gelesen werden."));
      };
      image.src = url;
    }, "image/png");
  });
}

function estimateOpaqueBackground(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
) {
  const buckets = new Map<string, { count: number; red: number; green: number; blue: number }>();
  const sample = (x: number, y: number) => {
    const index = (y * width + x) * 4;
    if (pixels[index + 3] < 128) return;
    const red = pixels[index];
    const green = pixels[index + 1];
    const blue = pixels[index + 2];
    const key = `${red >> 4}-${green >> 4}-${blue >> 4}`;
    const bucket = buckets.get(key) ?? { count: 0, red: 0, green: 0, blue: 0 };
    bucket.count += 1;
    bucket.red += red;
    bucket.green += green;
    bucket.blue += blue;
    buckets.set(key, bucket);
  };
  const step = Math.max(1, Math.floor((width + height) / 400));
  const inset = Math.min(
    Math.max(1, Math.round(Math.min(width, height) * 0.025)),
    Math.floor((Math.min(width, height) - 1) / 2),
  );

  for (const edgeInset of Array.from(new Set([0, inset]))) {
    for (let x = edgeInset; x < width - edgeInset; x += step) {
      sample(x, edgeInset);
      sample(x, height - 1 - edgeInset);
    }
    for (let y = edgeInset; y < height - edgeInset; y += step) {
      sample(edgeInset, y);
      sample(width - 1 - edgeInset, y);
    }
  }

  const background = Array.from(buckets.values())
    .sort((left, right) => right.count - left.count)[0];
  if (!background) return { red: 255, green: 255, blue: 255 };
  return {
    red: background.red / background.count,
    green: background.green / background.count,
    blue: background.blue / background.count,
  };
}

function shouldRemoveLightLogoAreas(pixels: Uint8ClampedArray) {
  let visiblePixelCount = 0;
  let coloredOrDarkPixelCount = 0;

  for (let index = 0; index < pixels.length; index += 4) {
    if (pixels[index + 3] < 16) continue;
    visiblePixelCount += 1;
    const red = pixels[index];
    const green = pixels[index + 1];
    const blue = pixels[index + 2];
    const brightness = (red + green + blue) / 3;
    const chroma = Math.max(red, green, blue) - Math.min(red, green, blue);
    if (brightness < 225 || chroma > 20) coloredOrDarkPixelCount += 1;
  }

  return visiblePixelCount > 0
    && coloredOrDarkPixelCount / visiblePixelCount >= 0.15;
}

function normalizeOpponentLogo(image: HTMLImageElement) {
  const sourceWidth = image.naturalWidth || image.width;
  const sourceHeight = image.naturalHeight || image.height;
  if (sourceWidth <= 0 || sourceHeight <= 0) {
    throw new Error("Das Gegnerlogo besitzt keine lesbare Größe.");
  }

  const maximumDimension = 2048;
  const scale = Math.min(1, maximumDimension / Math.max(sourceWidth, sourceHeight));
  const width = Math.max(1, Math.round(sourceWidth * scale));
  const height = Math.max(1, Math.round(sourceHeight * scale));
  const sourceCanvas = document.createElement("canvas");
  sourceCanvas.width = width;
  sourceCanvas.height = height;
  const context = sourceCanvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Das Gegnerlogo konnte nicht verarbeitet werden.");
  context.drawImage(image, 0, 0, width, height);

  const imageData = context.getImageData(0, 0, width, height);
  const pixels = imageData.data;
  let transparentPixelCount = 0;
  for (let index = 3; index < pixels.length; index += 4) {
    if (pixels[index] < 16) transparentPixelCount += 1;
  }
  const transparentPixelRatio = transparentPixelCount / (pixels.length / 4);
  const hasTransparentBackground = transparentPixelRatio >= 0.05;
  const background = hasTransparentBackground
    ? null
    : estimateOpaqueBackground(pixels, width, height);
  const removeLightLogoAreas = hasTransparentBackground
    && shouldRemoveLightLogoAreas(pixels);
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;

  for (let index = 0; index < pixels.length; index += 4) {
    const pixelIndex = index / 4;
    const x = pixelIndex % width;
    const y = Math.floor(pixelIndex / width);
    const sourceAlpha = pixels[index + 3];
    let alpha = sourceAlpha;

    if (background) {
      const redDistance = pixels[index] - background.red;
      const greenDistance = pixels[index + 1] - background.green;
      const blueDistance = pixels[index + 2] - background.blue;
      const distance = Math.sqrt(
        redDistance * redDistance
        + greenDistance * greenDistance
        + blueDistance * blueDistance,
      );
      const foregroundOpacity = Math.min(1, Math.max(0, (distance - 12) / 52));
      alpha = Math.round(sourceAlpha * foregroundOpacity);
    } else if (removeLightLogoAreas) {
      const distanceFromWhite = Math.max(
        255 - pixels[index],
        255 - pixels[index + 1],
        255 - pixels[index + 2],
      );
      const foregroundOpacity = Math.min(1, Math.max(0, (distanceFromWhite - 10) / 42));
      alpha = Math.round(sourceAlpha * foregroundOpacity);
    }

    pixels[index] = 0;
    pixels[index + 1] = 0;
    pixels[index + 2] = 0;
    pixels[index + 3] = alpha;

    if (alpha > 8) {
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
  }

  if (right < left || bottom < top) {
    throw new Error("Im Gegnerlogo wurde kein sichtbares Motiv erkannt.");
  }

  context.putImageData(imageData, 0, 0);
  const padding = Math.max(2, Math.round(Math.max(width, height) * 0.008));
  left = Math.max(0, left - padding);
  top = Math.max(0, top - padding);
  right = Math.min(width - 1, right + padding);
  bottom = Math.min(height - 1, bottom + padding);
  const output = document.createElement("canvas");
  output.width = right - left + 1;
  output.height = bottom - top + 1;
  const outputContext = output.getContext("2d");
  if (!outputContext) throw new Error("Das Gegnerlogo konnte nicht zugeschnitten werden.");
  outputContext.drawImage(
    sourceCanvas,
    left,
    top,
    output.width,
    output.height,
    0,
    0,
    output.width,
    output.height,
  );
  return output;
}

async function loadCatalogOpponentLogo(entry: OpponentCatalogEntry): Promise<OpponentLogo> {
  const [source, negative] = await Promise.all([
    loadImageSource(entry.src),
    entry.negativeSrc ? loadImageSource(entry.negativeSrc).catch(() => undefined) : undefined,
  ]);
  // Prepared pairs already share the same canvas. Cropping each one could change its position.
  const positive = negative ? source : await canvasToImage(normalizeOpponentLogo(source));
  return { positive, negative };
}

export async function restoreGeneratorSession() {
  let draft: SessionForm | null;
  try {
    draft = readSessionDraft<SessionForm>("form");
  } catch {
    return { draft: null, announcementImage: null, backgroundImage: null, opponentLogo: null, storageFailed: true };
  }

  const opponentEntry = OPPONENT_CATALOG.find((entry) => entry.id === draft?.selectedOpponentId);
  const [announcementImage, backgroundImage, opponentLogo] = await Promise.allSettled([
    readDraftPhoto("announcement", loadImageSource),
    readDraftPhoto("background", loadImageSource),
    opponentEntry ? loadCatalogOpponentLogo(opponentEntry) : (async () => {
      const upload = readSessionDraft<string>("opponent");
      return upload ? { positive: await loadImageSource(upload) } : null;
    })(),
  ]);
  return {
    draft,
    announcementImage: announcementImage.status === "fulfilled" ? announcementImage.value : null,
    backgroundImage: backgroundImage.status === "fulfilled" ? backgroundImage.value : null,
    opponentLogo: opponentLogo.status === "fulfilled" ? opponentLogo.value : null,
    storageFailed: [announcementImage, backgroundImage, opponentLogo].some((image) => image.status === "rejected"),
  };
}

function setMatchdayFont(
  context: CanvasRenderingContext2D,
  weight: 300 | 700,
  size: number,
) {
  context.font = `${weight} ${size}px Inter, Arial, Helvetica, sans-serif`;
  context.fontKerning = "normal";
  context.letterSpacing = "0.04em";
}

function fitMatchdayFont(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxSize: number,
  minSize: number,
  weight: 300 | 700,
) {
  let size = maxSize;
  while (size > minSize) {
    setMatchdayFont(context, weight, size);
    if (context.measureText(text).width <= maxWidth) return size;
    size -= 2;
  }
  return minSize;
}

function drawMatchdayText(
  context: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
  weight: 300 | 700,
  size: number,
  maxWidth?: number,
) {
  const value = text.toUpperCase();
  const fittedSize = maxWidth
    ? fitMatchdayFont(context, value, maxWidth, size, Math.max(26, size * 0.58), weight)
    : size;
  setMatchdayFont(context, weight, fittedSize);
  context.fillStyle = color;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(value, x, y);
}

function drawMatchdayLogo(
  context: CanvasRenderingContext2D,
  image: HTMLImageElement | null,
  centerX: number,
  centerY: number,
  maxWidth: number,
  maxHeight: number,
  tintColor?: string,
) {
  if (!image) return;
  drawImageContained(context, image, centerX, centerY, maxWidth, maxHeight, tintColor);
}

function getOpponentLogoForInk(logo: OpponentLogo | null, inkColor: string) {
  if (inkColor === "#ffffff" && logo?.negative) return logo.negative;
  return logo?.positive ?? null;
}

function renderMatchdayGraphic(
  context: CanvasRenderingContext2D,
  formatKey: FormatKey,
  form: FormState,
  assets: Assets,
  teamDesign: TeamDesign,
) {
  const { width, height } = FORMATS[formatKey];
  const layout = MATCHDAY_LAYOUTS[formatKey];
  const isFirstTeam = teamDesign === "first";
  const blue = "#00448a";
  const textColor = isFirstTeam ? "#ffffff" : blue;
  const largeTextSize = layout.largeTextSize ?? 100;
  const smallTextSize = layout.smallTextSize ?? 40;
  const { weekday, dayMonth } = formatMatchdayDateParts(form.date);
  const smallDateLine = form.dateDisplay === "custom"
    ? form.customDateUpperLine
    : form.dateDisplay === "day-date"
      ? weekday
      : formatMatchdayDate(form.date);
  const largeDateLine = form.dateDisplay === "custom"
    ? form.customDateLargeLine
    : form.dateDisplay === "day-date"
      ? dayMonth
      : `${form.time || "--:--"} UHR`;

  const gradient = createAngledGradient(context, width, height, MATCHDAY_ANGLE_DEGREES);
  gradient.addColorStop(0, "#003076");
  gradient.addColorStop(1, "#14589e");

  context.fillStyle = isFirstTeam ? gradient : "#ffffff";
  context.fillRect(0, 0, width, height);

  context.fillStyle = isFirstTeam ? "#ffffff" : gradient;
  context.beginPath();
  context.moveTo(0, 0);
  context.lineTo(width * layout.cornerTopX, 0);
  context.lineTo(
    0,
    width * layout.cornerTopX * Math.tan((MATCHDAY_ANGLE_DEGREES * Math.PI) / 180),
  );
  context.closePath();
  context.fill();

  if (layout.bottomCornerStartX !== undefined && layout.bottomCornerRightY !== undefined) {
    context.beginPath();
    context.moveTo(width, height * layout.bottomCornerRightY);
    context.lineTo(width, height);
    context.lineTo(width * layout.bottomCornerStartX, height);
    context.closePath();
    context.fill();
  }

  const opponentLogo = getOpponentLogoForInk(assets.opponentLogo, textColor);
  const leftLogo = form.homeAway === "home" ? assets.clubLogo : opponentLogo;
  const rightLogo = form.homeAway === "home" ? opponentLogo : assets.clubLogo;

  drawMatchdayText(
    context,
    formatRound(form.round),
    width * layout.headerX,
    height * layout.roundY,
    textColor,
    300,
    smallTextSize,
    width * 0.75,
  );
  drawMatchdayText(
    context,
    form.competition,
    width * layout.headerX,
    height * layout.competitionY,
    textColor,
    700,
    largeTextSize,
    width * (formatKey === "widescreen" ? 0.38 : 0.72),
  );
  drawMatchdayText(
    context,
    form.competitionRegion,
    width * layout.headerX,
    height * layout.regionY,
    textColor,
    300,
    smallTextSize,
    width * 0.62,
  );

  drawMatchdayLogo(
    context,
    leftLogo,
    width * layout.leftLogoX,
    height * layout.logoY,
    width * layout.logoMaxWidth,
    height * layout.logoMaxHeight,
    form.homeAway === "away" ? textColor : undefined,
  );
  drawMatchdayLogo(
    context,
    rightLogo,
    width * layout.rightLogoX,
    height * layout.logoY,
    width * layout.logoMaxWidth,
    height * layout.logoMaxHeight,
    form.homeAway === "home" ? textColor : undefined,
  );

  if (layout.versusY !== undefined) {
    drawMatchdayText(
      context,
      "VS.",
      width / 2,
      height * layout.versusY,
      textColor,
      300,
      smallTextSize,
    );
  }

  drawMatchdayText(
    context,
    smallDateLine,
    width / 2,
    height * layout.dateY,
    textColor,
    300,
    smallTextSize,
    width * 0.8,
  );
  drawMatchdayText(
    context,
    largeDateLine,
    width / 2,
    height * layout.timeY,
    textColor,
    700,
    largeTextSize,
    width * 0.78,
  );

  if (layout.venueY !== undefined && form.venue) {
    drawMatchdayText(
      context,
      form.venue,
      width / 2,
      height * layout.venueY,
      textColor,
      700,
      smallTextSize,
      width * 0.88,
    );
  }
  if (layout.addressY !== undefined && form.venueAddress) {
    drawMatchdayText(
      context,
      form.venueAddress,
      width / 2,
      height * layout.addressY,
      textColor,
      300,
      smallTextSize,
      width * 0.9,
    );
  }

  context.letterSpacing = "0px";
}

function setAnnouncementFont(
  context: CanvasRenderingContext2D,
  weight: 300 | 700,
  size: number,
) {
  context.font = `${weight} ${size}px Inter, Arial, Helvetica, sans-serif`;
  context.fontKerning = "normal";
  context.letterSpacing = "0.04em";
}

function layoutAnnouncementEnDashes(context: CanvasRenderingContext2D, text: string) {
  if (!text.includes("–")) return null;

  const alignment = context.textAlign;
  context.textAlign = "left";
  const hyphen = context.measureText("-");
  const enDash = context.measureText("–");
  context.textAlign = alignment;

  const leftPadding = enDash.actualBoundingBoxLeft - hyphen.actualBoundingBoxLeft;
  const rightPadding = hyphen.width - hyphen.actualBoundingBoxRight
    - (enDash.width - enDash.actualBoundingBoxRight);
  const segments = text.split(/(–)/u);
  const advances = segments.map((segment) =>
    segment === "–" ? enDash.width : context.measureText(segment).width
  );

  let width = 0;
  const parts = segments.flatMap((segment, index) => {
    if (!segment) return [];

    let before = 0;
    let after = 0;
    if (segment === "–") {
      // Include the kerning that the short hyphen has with its neighbors.
      const left = context.measureText(`${segments[index - 1]}-`).width - advances[index - 1] - hyphen.width;
      const right = context.measureText(`-${segments[index + 1]}`).width - advances[index + 1] - hyphen.width;
      before = Math.max(0, leftPadding + left);
      after = Math.max(0, rightPadding + right);
    }
    const offset = width + before;
    width = offset + advances[index] + after;
    return [{ text: segment, offset }];
  });
  return { parts, width };
}

function measureAnnouncementText(context: CanvasRenderingContext2D, text: string) {
  return layoutAnnouncementEnDashes(context, text)?.width ?? context.measureText(text).width;
}

function drawAnnouncementText(
  context: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth?: number,
) {
  const layout = layoutAnnouncementEnDashes(context, text);
  if (!layout) {
    context.fillText(text, x, y, maxWidth);
    return;
  }

  const alignmentOffset = context.textAlign === "center" ? layout.width / 2 : 0;
  const scale = maxWidth === undefined ? 1 : Math.min(1, maxWidth / layout.width);
  context.save();
  context.translate(x, y);
  context.scale(scale, 1);
  context.textAlign = "left";
  for (const part of layout.parts) {
    context.fillText(part.text, part.offset - alignmentOffset, 0);
  }
  context.restore();
}

function fitAnnouncementFontToLongestWord(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxSize: number,
  minSize: number,
  weight: 300 | 700,
) {
  const words = text.split(/\s+/).filter(Boolean);
  for (let size = maxSize; size >= minSize; size -= 1) {
    setAnnouncementFont(context, weight, size);
    if (words.every((word) => measureAnnouncementText(context, word) <= maxWidth)) {
      return size;
    }
  }
  return minSize;
}

function breakLongWord(
  context: CanvasRenderingContext2D,
  word: string,
  maxWidth: number,
) {
  const parts: string[] = [];
  let part = "";

  for (const character of Array.from(word)) {
    const candidate = `${part}${character}`;
    if (part && measureAnnouncementText(context, candidate) > maxWidth) {
      parts.push(part);
      part = character;
    } else {
      part = candidate;
    }
  }
  if (part) parts.push(part);
  return parts;
}

function wrapCanvasText(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
) {
  const lines: string[] = [];
  const paragraphs = text.replaceAll("\r\n", "\n").split("\n");

  paragraphs.forEach((paragraph) => {
    const words = paragraph.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      return;
    }

    let line = "";
    for (const word of words) {
      const wordParts = measureAnnouncementText(context, word) > maxWidth
        ? breakLongWord(context, word, maxWidth)
        : [word];

      for (const wordPart of wordParts) {
        const candidate = line ? `${line} ${wordPart}` : wordPart;
        if (line && measureAnnouncementText(context, candidate) > maxWidth) {
          lines.push(line);
          line = wordPart;
        } else {
          line = candidate;
        }
      }
    }
    if (line) lines.push(line);
  });

  while (lines.length > 1 && lines.at(-1) === "") lines.pop();
  return lines.length ? lines : [""];
}

function lineBlockHeight(lines: string[], lineHeight: number) {
  return lines.reduce(
    (height, line) => height + (line ? lineHeight : lineHeight * 0.68),
    0,
  );
}

function drawLineBlock(
  context: CanvasRenderingContext2D,
  lines: string[],
  x: number,
  top: number,
  lineHeight: number,
) {
  let y = top;
  for (const line of lines) {
    if (line) drawAnnouncementText(context, line, x, y);
    y += line ? lineHeight : lineHeight * 0.68;
  }
}

function drawAnnouncementCorner(
  context: CanvasRenderingContext2D,
  cornerWidth: number,
) {
  context.fillStyle = "#ffffff";
  context.beginPath();
  context.moveTo(0, 0);
  context.lineTo(cornerWidth, 0);
  context.lineTo(0, cornerWidth * Math.tan((MATCHDAY_ANGLE_DEGREES * Math.PI) / 180));
  context.closePath();
  context.fill();
}

function drawAnnouncementBackground(
  context: CanvasRenderingContext2D,
  formatKey: FormatKey,
  pageWidth: number,
  height: number,
  pageCount: AnnouncementPageCount,
) {
  const totalWidth = pageWidth * pageCount;
  const layout = ANNOUNCEMENT_TITLE_LAYOUTS[formatKey];
  const gradient = createAngledGradient(
    context,
    totalWidth,
    height,
    MATCHDAY_ANGLE_DEGREES,
  );
  gradient.addColorStop(0, "#003076");
  gradient.addColorStop(1, "#14589e");
  context.fillStyle = gradient;
  context.fillRect(0, 0, totalWidth, height);

  drawAnnouncementCorner(context, pageWidth * layout.cornerTopX);

  if (formatKey === "post" && pageCount === 2) {
    context.fillStyle = "#ffffff";
    const lowerCornerWidth = pageWidth * 0.27;
    context.beginPath();
    context.moveTo(totalWidth, height * 0.73);
    context.lineTo(totalWidth, height);
    context.lineTo(totalWidth - lowerCornerWidth, height);
    context.closePath();
    context.fill();
  }
}

function drawAnnouncementArrow(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
) {
  const startX = width * 0.28;
  const endX = width * 0.72;
  const y = height * 0.94;
  const arrowSize = width * 0.025;

  context.save();
  context.strokeStyle = "#ffffff";
  context.lineWidth = Math.max(3, width * 0.0026);
  context.lineCap = "square";
  context.lineJoin = "miter";
  context.beginPath();
  context.moveTo(startX, y);
  context.lineTo(endX, y);
  context.moveTo(endX - arrowSize, y - arrowSize);
  context.lineTo(endX, y);
  context.lineTo(endX - arrowSize, y + arrowSize);
  context.stroke();
  context.restore();
}

function drawAnnouncementTitleSlide(
  context: CanvasRenderingContext2D,
  formatKey: FormatKey,
  form: AnnouncementFormState,
  whiteLogo: HTMLImageElement | null,
  showArrow: boolean,
) {
  const { width, height } = FORMATS[formatKey];
  const layout = ANNOUNCEMENT_TITLE_LAYOUTS[formatKey];
  const typeScale = formatKey === "post" || formatKey === "story"
    ? 1
    : Math.min(1.18, width / 1500 + 0.18);
  const titleSize = 76 * typeScale;
  const smallSize = 40 * typeScale;

  if (whiteLogo) {
    drawImageContained(
      context,
      whiteLogo,
      width * layout.logoX,
      height * layout.logoY,
      width * layout.logoMaxWidth,
      height * layout.logoMaxHeight,
    );
  }

  context.fillStyle = "#ffffff";
  context.textAlign = "center";
  context.textBaseline = "top";

  const titleValue = (form.title || ANNOUNCEMENT_PLACEHOLDERS.title).toUpperCase();
  const fittedTitleSize = fitAnnouncementFontToLongestWord(
    context,
    titleValue,
    width * layout.titleMaxWidth,
    titleSize,
    titleSize * 0.78,
    700,
  );
  setAnnouncementFont(context, 700, fittedTitleSize);
  const titleLines = wrapCanvasText(
    context,
    titleValue,
    width * layout.titleMaxWidth,
  );
  drawLineBlock(
    context,
    titleLines,
    width * layout.titleX,
    height * layout.titleTopY,
    fittedTitleSize * 1.16,
  );

  setAnnouncementFont(context, 700, smallSize);
  drawAnnouncementText(
    context,
    (form.subtitleBold || ANNOUNCEMENT_PLACEHOLDERS.subtitleBold).toUpperCase(),
    width * layout.lowerX,
    height * layout.lowerBoldY,
    width * layout.lowerMaxWidth,
  );

  setAnnouncementFont(context, 300, smallSize);
  const lowerLines = wrapCanvasText(
    context,
    (form.subtitleLight || ANNOUNCEMENT_PLACEHOLDERS.subtitleLight).toUpperCase(),
    width * layout.lowerMaxWidth,
  );
  drawLineBlock(
    context,
    lowerLines,
    width * layout.lowerX,
    height * layout.lowerLightY,
    smallSize * 1.22,
  );

  if (showArrow && formatKey === "post") {
    drawAnnouncementArrow(context, width, height);
  }
  context.letterSpacing = "0px";
}

function getAnnouncementPhotoLayout(
  context: CanvasRenderingContext2D,
  form: AnnouncementFormState,
) {
  const { width, height } = FORMATS.post;
  const { titleMaxWidth, lowerMaxWidth } = ANNOUNCEMENT_TITLE_LAYOUTS.post;
  const paddingTop = 32;
  const paddingBottom = 54;
  const logoHeight = 124;
  const logoTitleGap = 32;
  const title = (form.title.trim() || ANNOUNCEMENT_PLACEHOLDERS.title).toUpperCase();
  const titleSize = fitAnnouncementFontToLongestWord(context, title, width * titleMaxWidth, 76, 59, 700);
  const fields: {
    text: string;
    width: number;
    size: number;
    weight: 300 | 700;
    leading: number;
    gap: number;
  }[] = [
    { text: title, width: width * titleMaxWidth, size: titleSize, weight: 700, leading: 1.16, gap: 0 },
    { text: form.subtitleBold.trim().toUpperCase(), width: width * lowerMaxWidth, size: 40, weight: 700, leading: 1.22, gap: 16 },
    { text: form.subtitleLight.trim().toUpperCase(), width: width * lowerMaxWidth, size: 40, weight: 300, leading: 1.22, gap: 10 },
  ];
  let textHeight = paddingTop + logoHeight + logoTitleGap;
  const blocks = fields.flatMap((field) => {
    if (!field.text) return [];
    setAnnouncementFont(context, field.weight, field.size);
    const lines = wrapCanvasText(context, field.text, field.width);
    const lineHeight = field.size * field.leading;
    const top = textHeight + field.gap;
    textHeight = top + lineBlockHeight(lines, lineHeight);
    return [{ ...field, lines, lineHeight, top }];
  });

  const panelHeight = textHeight + paddingBottom;
  const maxPanelHeight = height * 0.6;
  return {
    blocks,
    logoHeight,
    logoCenterY: paddingTop + logoHeight / 2,
    imageHeight: Math.floor(height - Math.min(panelHeight, maxPanelHeight)),
    overflow: panelHeight > maxPanelHeight,
  };
}

function drawAnnouncementPhotoTitleSlide(
  context: CanvasRenderingContext2D,
  form: AnnouncementFormState,
  whiteLogo: HTMLImageElement | null,
) {
  const { width, height } = FORMATS.post;
  const { blocks, imageHeight, logoHeight, logoCenterY, overflow } = getAnnouncementPhotoLayout(context, form);

  if (form.image) {
    drawEditableBackground(context, form.image, "post", width, imageHeight);
    drawAnnouncementCorner(context, width * ANNOUNCEMENT_TITLE_LAYOUTS.post.cornerTopX);
  } else {
    context.fillStyle = IMAGE_PLACEHOLDER_COLOR;
    context.fillRect(0, 0, width, imageHeight);
  }
  if (whiteLogo) {
    drawImageContained(context, whiteLogo, width / 2, imageHeight + logoCenterY, 98, logoHeight);
  }

  context.save();
  context.beginPath();
  context.rect(0, imageHeight, width, height - imageHeight);
  context.clip();
  context.fillStyle = "#ffffff";
  context.textAlign = "center";
  context.textBaseline = "top";
  for (const { lines, lineHeight, top, size, weight } of blocks) {
    setAnnouncementFont(context, weight, size);
    drawLineBlock(context, lines, width / 2, imageHeight + top, lineHeight);
  }
  context.restore();
  return overflow;
}

function getRichAnnouncementTextLayout(
  context: CanvasRenderingContext2D,
  value: AnnouncementText,
  width: number,
  bodySize: number,
  headingSize: number,
) {
  const layout = layoutAnnouncementText(
    value, width, bodySize, headingSize,
    (text, weight, size) => {
      setAnnouncementFont(context, weight, size);
      return measureAnnouncementText(context, text);
    },
    (text) => {
      setAnnouncementFont(context, 300, bodySize);
      return context.measureText(text).width;
    },
  );
  return {
    height: layout.height,
    getInkHeight: () => {
      const lastLine = layout.lines.at(-1);
      if (!lastLine) return 0;
      setAnnouncementFont(context, 300, bodySize);
      const markerBottom = lastLine.marker ? context.measureText(lastLine.marker).actualBoundingBoxDescent : 0;
      const lineBottom = lastLine.runs.reduce((bottom, run) => {
        setAnnouncementFont(context, run.weight, lastLine.size);
        return Math.max(bottom, context.measureText(run.text).actualBoundingBoxDescent);
      }, markerBottom);
      return layout.height - lastLine.height + lastLine.topPadding + lineBottom;
    },
    draw: (x: number, y: number, centered = false) => {
      for (const line of layout.lines) {
        const textY = y + line.topPadding;
        let lineX = x;
        if (centered) {
          const visibleInset = line.marker ? line.markerInset : line.inset;
          const textWidth = line.runs.reduce((total, run) => {
            setAnnouncementFont(context, run.weight, line.size);
            return total + measureAnnouncementText(context, run.text);
          }, 0);
          lineX -= visibleInset + (textWidth + line.inset - visibleInset) / 2;
        }
        if (line.marker) {
          setAnnouncementFont(context, 300, bodySize);
          context.fillText(line.marker, lineX + line.markerInset, textY);
        }
        let runX = lineX + line.inset;
        for (const run of line.runs) {
          setAnnouncementFont(context, run.weight, line.size);
          drawAnnouncementText(context, run.text, runX, textY);
          runX += measureAnnouncementText(context, run.text);
        }
        y += line.height;
      }
    },
  };
}

function getAnnouncementFlyerText(flyer: AnnouncementFormState["flyer"]) {
  return flyer.singleText ?? joinAnnouncementText(flyer.left, flyer.right);
}

function getAnnouncementFlyerLayout(
  context: CanvasRenderingContext2D,
  form: AnnouncementFormState,
) {
  const { width, height } = FORMATS.post;
  const paddingTop = 42;
  const textInset = width * 0.08;
  const titleWidth = width * 0.9;
  const title = (form.title.trim() || ANNOUNCEMENT_PLACEHOLDERS.title).toLocaleUpperCase("de");
  context.textBaseline = "top";
  const titleSize = fitAnnouncementFontToLongestWord(context, title, titleWidth, 76, 59, 700);
  const titleLines = wrapCanvasText(context, title, titleWidth);
  const titleLineHeight = titleSize * 1.16;
  const titleHeight = lineBlockHeight(titleLines, titleLineHeight);
  const titleBottom = titleHeight - titleLineHeight
    + context.measureText(titleLines.at(-1) ?? "").actualBoundingBoxDescent;

  const { flyer } = form;
  const centered = flyer.columns === 1;
  const values = centered ? [getAnnouncementFlyerText(flyer)] : [flyer.left, flyer.right];
  const columnGap = width * 0.06;
  const contentWidth = width - 2 * textInset;
  const columnWidth = centered ? contentWidth : (contentWidth - columnGap) / 2;
  const headingSize = centered ? 58 : 50;
  const columns = values.map((value, index) => ({
    x: centered ? width / 2 : textInset + index * (columnWidth + columnGap),
    layout: hasAnnouncementText(value)
      ? getRichAnnouncementTextLayout(context, value, columnWidth, ANNOUNCEMENT_BODY_SIZE, headingSize)
      : null,
  }));
  const bodyHeight = Math.max(...columns.map(({ layout }) => layout?.getInkHeight() ?? 0));
  const bodyTop = paddingTop + titleHeight + 30;
  const textBottom = bodyHeight ? bodyTop + bodyHeight : paddingTop + titleBottom;
  const panelHeight = textBottom + textInset;
  const minImageHeight = height * 2 / 5;
  const imageHeight = Math.max(minImageHeight, Math.floor(height - panelHeight));
  return {
    imageHeight,
    overflow: panelHeight > height - minImageHeight,
    draw: () => {
      context.save();
      context.beginPath();
      context.rect(0, imageHeight, width, height - imageHeight - textInset);
      context.clip();
      context.fillStyle = "#ffffff";
      context.textBaseline = "top";
      context.textAlign = "center";
      setAnnouncementFont(context, 700, titleSize);
      drawLineBlock(context, titleLines, width / 2, imageHeight + paddingTop, titleLineHeight);

      context.textAlign = "left";
      for (const { x, layout } of columns) {
        layout?.draw(x, imageHeight + bodyTop, centered);
      }
      context.restore();
    },
  };
}

function drawAnnouncementFlyer(
  context: CanvasRenderingContext2D,
  form: AnnouncementFormState,
  colorLogo: HTMLImageElement | null,
) {
  const { width } = FORMATS.post;
  const layout = getAnnouncementFlyerLayout(context, form);
  if (form.image) {
    drawEditableBackground(context, form.image, "post", width, layout.imageHeight);
  } else {
    context.fillStyle = IMAGE_PLACEHOLDER_COLOR;
    context.fillRect(0, 0, width, layout.imageHeight);
  }
  const cornerWidth = width * ANNOUNCEMENT_TITLE_LAYOUTS.post.cornerTopX;
  const cornerHeight = cornerWidth * Math.tan((MATCHDAY_ANGLE_DEGREES * Math.PI) / 180);
  drawAnnouncementCorner(context, cornerWidth);
  if (colorLogo) {
    drawImageContained(context, colorLogo, cornerWidth / 3, cornerHeight / 3, cornerWidth * 0.36, cornerHeight * 0.42);
  }
  layout.draw();
  return layout.overflow;
}

function getAnnouncementBodyLayout(
  context: CanvasRenderingContext2D,
  value: AnnouncementText,
  maxWidth: number,
  maxHeight: number,
  headlineSize: number,
) {
  const plain = getPlainAnnouncementText(value);

  function layoutAtSize(size: number) {
    if (plain !== null) {
      setAnnouncementFont(context, 300, size);
      const lines = wrapCanvasText(context, plain || ANNOUNCEMENT_PLACEHOLDERS.body, maxWidth);
      const topPadding = size * ANNOUNCEMENT_TEXT_TOP_PADDING_RATIO;
      const lineHeight = size * 1.28 + topPadding;
      return {
        height: lineBlockHeight(lines, lineHeight),
        draw: (x: number, y: number) => {
          setAnnouncementFont(context, 300, size);
          drawLineBlock(context, lines, x, y + topPadding, lineHeight);
        },
      };
    }

    return getRichAnnouncementTextLayout(
      context, value, maxWidth, size, Math.round(headlineSize * size / ANNOUNCEMENT_BODY_SIZE),
    );
  }

  for (let size = ANNOUNCEMENT_BODY_SIZE; size > ANNOUNCEMENT_MIN_CAROUSEL_BODY_SIZE; size -= 1) {
    const layout = layoutAtSize(size);
    if (layout.height <= maxHeight) return layout;
  }
  return layoutAtSize(ANNOUNCEMENT_MIN_CAROUSEL_BODY_SIZE);
}

function drawAnnouncementSecondSlide(
  context: CanvasRenderingContext2D,
  form: AnnouncementFormState,
  colorLogo: HTMLImageElement | null,
  xOffset: number,
) {
  const { width, height } = FORMATS.post;
  const headlineValue = form.secondHeadline.trim().toUpperCase();
  const headlineSize = fitAnnouncementFontToLongestWord(
    context,
    headlineValue,
    width * 0.86,
    76,
    58,
    700,
  );
  const headlineLineHeight = headlineSize * 1.16;
  const headlineBodyGap = headlineValue ? 48 : 0;
  const contentCenterY = height * 0.45;
  const contentMaxHeight = height * 0.61;

  context.save();
  context.translate(xOffset, 0);
  context.fillStyle = "#ffffff";
  context.textBaseline = "top";

  setAnnouncementFont(context, 700, headlineSize);
  context.textAlign = "center";
  const headlineLines = headlineValue
    ? wrapCanvasText(context, headlineValue, width * 0.86)
    : [];
  const headlineHeight = lineBlockHeight(headlineLines, headlineLineHeight);
  const bodyMaxHeight = Math.max(
    120,
    contentMaxHeight - headlineHeight - headlineBodyGap,
  );
  const bodyLayout = getAnnouncementBodyLayout(
    context,
    form.body,
    width * 0.78,
    bodyMaxHeight,
    headlineSize,
  );
  const totalHeight = headlineHeight + headlineBodyGap + bodyLayout.height;
  const fits = totalHeight <= contentMaxHeight;
  const contentTop = contentCenterY - Math.min(totalHeight, contentMaxHeight) / 2;

  setAnnouncementFont(context, 700, headlineSize);
  drawLineBlock(
    context,
    headlineLines,
    width / 2,
    contentTop,
    headlineLineHeight,
  );

  context.textAlign = "left";
  const textLeft = width * 0.11;
  const bodyTop = contentTop + headlineHeight + headlineBodyGap;
  context.save();
  if (!fits) {
    context.beginPath();
    context.rect(0, bodyTop, width, Math.max(0, contentTop + contentMaxHeight - bodyTop));
    context.clip();
  }
  bodyLayout.draw(textLeft, bodyTop);
  context.restore();

  if (form.disclaimer.trim()) {
    setAnnouncementFont(context, 300, 24);
    context.textAlign = "left";
    const disclaimerLines = wrapCanvasText(context, form.disclaimer, width * 0.58);
    const lineHeight = 30;
    const disclaimerTop = height * 0.94 + lineHeight - lineBlockHeight(disclaimerLines, lineHeight);
    drawLineBlock(context, disclaimerLines, textLeft, disclaimerTop, lineHeight);
  }

  if (colorLogo) {
    const logoMaxWidth = width * 0.17;
    const logoMaxHeight = height * 0.19;
    const logoSourceWidth = colorLogo.naturalWidth || colorLogo.width;
    const logoSourceHeight = colorLogo.naturalHeight || colorLogo.height;
    const logoScale = Math.min(
      logoMaxWidth / logoSourceWidth,
      logoMaxHeight / logoSourceHeight,
    );
    const logoWidth = logoSourceWidth * logoScale;
    const logoHeight = logoSourceHeight * logoScale;
    const logoX = width * 0.87;
    const logoDividerOffsetX = (2040.45 / 2583.26 - 0.5) * logoWidth;
    const logoDividerOffsetY = (164.95 / 3249.74 - 0.5) * logoHeight;
    const logoDividerX = logoX + logoDividerOffsetX;
    const cornerTopY = height * 0.73;
    const cornerWidth = width * 0.27;
    const logoDividerY = cornerTopY
      + (width - logoDividerX) * ((height - cornerTopY) / cornerWidth);
    const logoY = logoDividerY - logoDividerOffsetY;

    drawImageContained(
      context,
      colorLogo,
      logoX,
      logoY,
      logoMaxWidth,
      logoMaxHeight,
    );
  }

  context.letterSpacing = "0px";
  context.restore();
  return fits;
}

function renderAnnouncementGraphic(
  canvas: HTMLCanvasElement,
  formatKey: FormatKey,
  form: AnnouncementFormState,
  assets: Assets,
  page: AnnouncementPage,
  requestedPageCount: AnnouncementPageCount,
  scale = 1,
) {
  const format = FORMATS[formatKey];
  const pageCount: AnnouncementPageCount = formatKey === "post"
    ? requestedPageCount
    : 1;
  const renderedPage: AnnouncementPage = pageCount === 2 ? page : 1;
  canvas.width = format.width * scale;
  canvas.height = format.height * scale;
  const context = canvas.getContext("2d");
  if (!context) return;
  context.scale(scale, scale);
  // Keep the shared background aligned while drawing onto a single page.
  context.translate(-(renderedPage - 1) * format.width, 0);

  drawAnnouncementBackground(context, formatKey, format.width, format.height, pageCount);
  if (renderedPage === 2) {
    const fits = drawAnnouncementSecondSlide(context, form, assets.colorClubLogo, format.width);
    return { coverOverflow: false, bodyOverflow: !fits };
  }
  if (form.design === "photo") {
    const coverOverflow = pageCount === 1
      ? drawAnnouncementFlyer(context, form, assets.colorClubLogo)
      : drawAnnouncementPhotoTitleSlide(context, form, assets.clubLogo);
    return { coverOverflow, bodyOverflow: false };
  }

  drawAnnouncementTitleSlide(context, formatKey, form, assets.clubLogo, pageCount === 2);
  return { coverOverflow: false, bodyOverflow: false };
}

function drawBadge(
  context: CanvasRenderingContext2D,
  image: HTMLImageElement | null,
  centerX: number,
  centerY: number,
  size: number,
  fallback: string,
  isBrand: boolean,
  inkColor: string,
) {
  context.save();

  if (!isBrand && inkColor !== "#ffffff") {
    context.beginPath();
    context.arc(centerX, centerY, size / 2, 0, Math.PI * 2);
    context.fillStyle = "rgba(255,255,255,.96)";
    context.shadowColor = "rgba(0, 0, 0, .18)";
    context.shadowBlur = size * 0.1;
    context.fill();
    context.shadowBlur = 0;
    context.strokeStyle = "rgba(0, 68, 138, .16)";
    context.lineWidth = Math.max(2, size * 0.012);
    context.stroke();
    context.clip();
  }

  const imageWasDrawn = image
    ? drawImageContained(
        context,
        image,
        centerX,
        centerY,
        size * (isBrand ? 0.96 : 0.72),
        size * (isBrand ? 0.96 : 0.72),
        isBrand ? undefined : inkColor,
      )
    : false;

  if (!imageWasDrawn) {
    context.fillStyle = inkColor;
    context.font = `900 ${size * 0.25}px Arial, Helvetica, sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(fallback.slice(0, 3).toUpperCase(), centerX, centerY);
  }
  context.restore();
}

function renderPhotoMatchdayGraphic(
  context: CanvasRenderingContext2D,
  formatKey: FormatKey,
  form: FormState,
  assets: Assets,
  photoState: PhotoMatchdayState,
) {
  const { width, height } = FORMATS[formatKey];
  const isStory = formatKey === "story";
  const white = "#ffffff";
  const wordmarkLeft = 116;
  const wordmarkRight = 964;
  const wordmarkCenterOffset = 171;
  const wordmarkScale = (wordmarkRight - wordmarkLeft) / 847.516;
  const renderedWordmarkHeight = 198.434 * wordmarkScale;
  const wordmarkAssetWidth = 975.516 * wordmarkScale;
  const wordmarkAssetHeight = 326.434 * wordmarkScale;
  const venueOpticalOffset = 30;
  const normalizedPosition = Math.min(100, Math.max(0, photoState.textPosition)) / 100;
  const storySafeInset = height * 0.1;
  const storyTextTravel = (955 - 540) * (height / RESULT_POST_FORMAT.height);
  const storyTextBottomOffset = wordmarkCenterOffset
    + (renderedWordmarkHeight / 2)
    + venueOpticalOffset
    + 25;
  const textTopRange = isStory
    ? photoState.edge === "top"
      ? {
          start: height - storySafeInset - storyTextBottomOffset - storyTextTravel,
          end: height - storySafeInset - storyTextBottomOffset,
        }
      : { start: storySafeInset, end: storySafeInset + storyTextTravel }
    : photoState.edge === "top"
      ? { start: 540, end: 955 }
      : { start: 115, end: 530 };
  const textTop = textTopRange.start
    + ((textTopRange.end - textTopRange.start) * normalizedPosition);
  const edgeBlockHeight = 105;
  const dateTop = isStory
    ? photoState.edge === "top"
      ? storySafeInset
      : height - storySafeInset - edgeBlockHeight
    : photoState.edge === "top" ? 34 : 1199;
  const edgeLogoY = dateTop + 52.5;
  const dateDayX = isStory ? wordmarkLeft : 51;
  const dateMonthX = isStory ? wordmarkLeft + 7 : 58;
  const rightLogoX = isStory ? wordmarkRight - (81 / 2) : 995;
  const leftLogoX = isStory ? rightLogoX - 97 : 898;
  const opponentLogo = getOpponentLogoForInk(assets.opponentLogo, white);
  const leftLogo = form.homeAway === "home" ? assets.clubLogo : opponentLogo;
  const rightLogo = form.homeAway === "home" ? opponentLogo : assets.clubLogo;
  const leftIsClubLogo = form.homeAway === "home";
  const rightIsClubLogo = form.homeAway === "away";
  const opponentName = opponentLogo ? form.opponentName.trim() : "";
  const separator = form.homeAway === "home" ? "vs." : "@";
  const date = formatPhotoDateParts(form.date);

  context.fillStyle = IMAGE_PLACEHOLDER_COLOR;
  context.fillRect(0, 0, width, height);
  if (assets.backgroundImage) {
    drawEditableBackground(context, assets.backgroundImage, formatKey, width, height);
  }

  context.save();
  context.fillStyle = white;
  context.textBaseline = "top";
  context.textAlign = "left";
  context.fontKerning = "normal";
  context.letterSpacing = "0px";

  if (date.day) {
    context.font = '300 78px "Gambetta Variable", "Bodoni 72", serif';
    context.fillText(date.day, dateDayX, dateTop);
  }
  if (date.month) {
    context.font = '400 27px Inter, Arial, Helvetica, sans-serif';
    context.fillText(date.month, dateMonthX, dateTop + 78);
  }

  drawMatchdayLogo(context, leftLogo, leftLogoX, edgeLogoY, 81, 105, leftIsClubLogo ? undefined : white);
  drawMatchdayLogo(context, rightLogo, rightLogoX, edgeLogoY, 81, 105, rightIsClubLogo ? undefined : white);

  context.font = '400 28px Inter, Arial, Helvetica, sans-serif';
  context.shadowColor = "rgba(0, 0, 0, 0.9)";
  context.shadowOffsetX = 0;
  context.shadowOffsetY = 3;
  context.shadowBlur = 10;
  context.textAlign = "left";
  if (form.time) context.fillText(`${form.time} Uhr`, 140, textTop);

  context.textAlign = "right";
  context.fillText(`${form.clubName}   ${separator}`, wordmarkRight, textTop);
  if (opponentName) context.fillText(opponentName, wordmarkRight, textTop + 32);

  if (assets.matchdayWordmark) {
    context.save();
    context.shadowColor = "transparent";
    context.shadowBlur = 0;
    context.shadowOffsetX = 0;
    context.shadowOffsetY = 0;
    drawImageContained(
      context,
      assets.matchdayWordmark,
      (wordmarkLeft + wordmarkRight) / 2,
      textTop + wordmarkCenterOffset,
      wordmarkAssetWidth,
      wordmarkAssetHeight,
    );
    context.restore();
  }

  context.textAlign = "left";
  if (form.venue.trim()) {
    const venue = form.venue.trim();
    const venueMetrics = context.measureText(venue);
    const wordmarkBottom = textTop
      + wordmarkCenterOffset
      + (renderedWordmarkHeight / 2)
      + venueOpticalOffset;
    context.textBaseline = "alphabetic";
    context.fillText(
      venue,
      wordmarkLeft,
      wordmarkBottom - venueMetrics.actualBoundingBoxDescent,
    );
  }
  context.shadowColor = "transparent";
  context.shadowOffsetX = 0;
  context.shadowOffsetY = 0;
  context.shadowBlur = 0;
  context.restore();
}

function renderResultGraphic(
  context: CanvasRenderingContext2D,
  formatKey: FormatKey,
  form: FormState,
  assets: Assets,
  teamDesign: TeamDesign,
) {
  const isWidescreen = formatKey === "widescreen";
  const isLandscape = formatKey === "landscape";
  const { width, height } = isWidescreen
    ? FORMATS.widescreen
    : isLandscape ? FORMATS.landscape : RESULT_POST_FORMAT;
  const blue = "#00448a";
  const isHomeMatch = form.homeAway === "home";
  const isFirstTeam = teamDesign === "first";
  const footerY = isWidescreen ? 961 : isLandscape ? 890 : 1215;
  const diagonalTopY = isWidescreen ? 732 : isLandscape ? 680 : 982;
  const logoDiagonalSlope = (2245.41 - 164.95) / (2040.45 - 411.84);
  const diagonalBottomX = width - (height - diagonalTopY) / logoDiagonalSlope;
  const contentY = isWidescreen ? 1027 : isLandscape ? 950 : 1281;

  context.fillStyle = IMAGE_PLACEHOLDER_COLOR;
  context.fillRect(0, 0, width, height);
  if (assets.backgroundImage) {
    drawEditableBackground(context, assets.backgroundImage, formatKey, width, height);
  }

  context.fillStyle = isFirstTeam ? blue : "#ffffff";
  context.fillRect(0, footerY, width, height - footerY);

  context.fillStyle = isFirstTeam ? "#ffffff" : blue;
  context.beginPath();
  context.moveTo(width, diagonalTopY);
  context.lineTo(width, height);
  context.lineTo(diagonalBottomX, height);
  context.closePath();
  context.fill();

  const clubX = isWidescreen ? 1705 : isLandscape ? 1305 : 857;
  const clubMaxWidth = isWidescreen || isLandscape ? 70 : 74;
  const clubMaxHeight = isWidescreen || isLandscape ? 88 : 94;
  const clubSourceWidth = 2583.26;
  const clubSourceHeight = 3249.74;
  const clubScale = Math.min(
    clubMaxWidth / clubSourceWidth,
    clubMaxHeight / clubSourceHeight,
  );
  const clubWidth = clubSourceWidth * clubScale;
  const clubHeight = clubSourceHeight * clubScale;
  const logoDividerOffsetX = (2040.45 / clubSourceWidth - 0.5) * clubWidth;
  const logoDividerOffsetY = (164.95 / clubSourceHeight - 0.5) * clubHeight;
  const logoDividerX = clubX + logoDividerOffsetX;
  const logoDividerY = diagonalTopY + logoDiagonalSlope * (width - logoDividerX);
  const clubY = logoDividerY - logoDividerOffsetY;
  const opponentX = isWidescreen
    ? isHomeMatch ? 1860 : 1565
    : isLandscape
      ? isHomeMatch ? 1440 : 1170
    : isHomeMatch ? 1025 : 689;
  const scoreX = isWidescreen
    ? isHomeMatch ? 1782 : 1643
    : isLandscape
      ? isHomeMatch ? 1375 : 1238
    : isHomeMatch ? 941 : 773;
  const diagonalXAtContent = width - (contentY - diagonalTopY) / logoDiagonalSlope;
  const opponentIsOnDiagonal = opponentX >= diagonalXAtContent;
  const opponentIsOnBlue = isFirstTeam
    ? !opponentIsOnDiagonal
    : opponentIsOnDiagonal;
  const detailColor = opponentIsOnBlue ? "#ffffff" : blue;
  const clubScore = form.clubScore || "0";
  const opponentScore = form.opponentScore || "0";
  const score = form.homeAway === "home"
    ? `${clubScore}:${opponentScore}`
    : `${opponentScore}:${clubScore}`;

  if (assets.clubLogo) {
    drawImageContained(
      context,
      assets.clubLogo,
      clubX,
      clubY,
      clubMaxWidth,
      clubMaxHeight,
    );
  }
  const opponentLogo = getOpponentLogoForInk(assets.opponentLogo, detailColor);
  if (opponentLogo) {
    drawImageContained(
      context,
      opponentLogo,
      opponentX,
      contentY,
      isWidescreen || isLandscape ? 62 : 66,
      isWidescreen || isLandscape ? 84 : 90,
      detailColor,
    );
  }

  context.font = '700 40px Inter, Arial, Helvetica, sans-serif';
  context.fontKerning = "normal";
  context.letterSpacing = "0.04em";
  context.textBaseline = "middle";
  context.textAlign = "center";
  context.fillStyle = detailColor;
  context.fillText(score, scoreX, contentY);

  if (form.footer.trim()) {
    context.textAlign = "left";
    context.fillStyle = isFirstTeam ? "#ffffff" : blue;
    context.fillText(
      form.footer.toUpperCase(),
      isWidescreen ? 34 : isLandscape ? 32 : 40,
      contentY,
    );
  }
  context.letterSpacing = "0px";
}

function getGraphicFormat(
  department: Department,
  type: PostType,
  formatKey: FormatKey,
  matchdayDesign: MatchdayDesign,
) {
  const usesPhotoPostFormat = department === "football"
    && formatKey === "post"
    && (type === "result" || (type === "matchday" && matchdayDesign === "photo"));
  return usesPhotoPostFormat
    ? RESULT_POST_FORMAT
    : FORMATS[formatKey];
}

function renderGraphic(
  canvas: HTMLCanvasElement,
  formatKey: FormatKey,
  type: PostType,
  form: FormState,
  assets: Assets,
  teamDesign: TeamDesign,
  matchdayDesign: MatchdayDesign,
  photoMatchdayState: PhotoMatchdayState,
  department: Department,
  announcementForm: AnnouncementFormState,
  announcementPage: AnnouncementPage,
  announcementPageCount: AnnouncementPageCount,
  scale = 1,
) {
  if (department === "general") {
    return renderAnnouncementGraphic(
      canvas,
      formatKey,
      announcementForm,
      assets,
      announcementPage,
      announcementPageCount,
      scale,
    );
  }

  const format = getGraphicFormat(department, type, formatKey, matchdayDesign);
  canvas.width = format.width * scale;
  canvas.height = format.height * scale;
  const context = canvas.getContext("2d");
  if (!context) return;
  context.scale(scale, scale);

  const width = format.width;
  const height = format.height;

  if (
    type === "result"
    && (formatKey === "post" || formatKey === "landscape" || formatKey === "widescreen")
  ) {
    renderResultGraphic(context, formatKey, form, assets, teamDesign);
    return;
  }

  if (
    type === "matchday"
    && matchdayDesign === "photo"
    && (formatKey === "post" || formatKey === "story")
  ) {
    renderPhotoMatchdayGraphic(context, formatKey, form, assets, photoMatchdayState);
    return;
  }

  if (type === "matchday") {
    renderMatchdayGraphic(context, formatKey, form, assets, teamDesign);
    return;
  }

  const isStory = formatKey === "story";
  const isLandscape = height / width < 0.7;
  const safe = width * (isLandscape ? 0.055 : 0.065);
  const isFirstTeam = teamDesign === "first";
  const inkColor = isFirstTeam ? "#ffffff" : "#00448a";
  const mutedInkColor = isFirstTeam ? "rgba(255,255,255,.72)" : "rgba(0,68,138,.68)";
  const strongMutedInkColor = isFirstTeam ? "rgba(255,255,255,.8)" : "rgba(0,68,138,.8)";
  const infoSurface = isFirstTeam ? "rgba(255,255,255,.1)" : "#edf4fa";

  const gradient = createAngledGradient(context, width, height, MATCHDAY_ANGLE_DEGREES);
  gradient.addColorStop(0, "#003076");
  gradient.addColorStop(1, "#14589e");
  context.fillStyle = isFirstTeam ? gradient : "#ffffff";
  context.fillRect(0, 0, width, height);

  const leftName = form.homeAway === "home" ? form.clubName : form.opponentName;
  const rightName = form.homeAway === "home" ? form.opponentName : form.clubName;
  const opponentLogo = getOpponentLogoForInk(assets.opponentLogo, inkColor);
  const leftLogo = form.homeAway === "home" ? assets.clubLogo : opponentLogo;
  const rightLogo = form.homeAway === "home" ? opponentLogo : assets.clubLogo;
  const leftScore = form.homeAway === "home" ? form.clubScore : form.opponentScore;
  const rightScore = form.homeAway === "home" ? form.opponentScore : form.clubScore;
  const leftIsBrand = form.homeAway === "home";
  const rightIsBrand = form.homeAway === "away";

  context.textBaseline = "alphabetic";
  context.textAlign = "left";
  context.fillStyle = mutedInkColor;
  context.font = `700 ${Math.round(width * (isLandscape ? 0.013 : 0.026))}px Arial, Helvetica, sans-serif`;
  context.fillText(
    `${form.competition} ${form.competitionRegion}  ·  ${form.round}`.toUpperCase(),
    safe,
    safe * 1.12,
  );

  context.fillStyle = inkColor;
  const headlineSize = isLandscape ? width * 0.062 : width * (isStory ? 0.11 : 0.095);
  context.font = `900 ${headlineSize}px Arial, Helvetica, sans-serif`;
  context.fillText((form.headline || "FULL TIME").toUpperCase(), safe, safe * 2.45);

  if (isLandscape) {
    const badgeSize = height * 0.28;
    const badgeY = height * 0.49;
    drawBadge(context, leftLogo, width * 0.54, badgeY, badgeSize, leftName, leftIsBrand, inkColor);
    drawBadge(context, rightLogo, width * 0.78, badgeY, badgeSize, rightName, rightIsBrand, inkColor);

    context.textAlign = "center";
    context.fillStyle = inkColor;
    if (type === "result") {
      context.font = `900 ${height * 0.19}px Arial, Helvetica, sans-serif`;
      context.fillText(`${leftScore}:${rightScore}`, width * 0.66, height * 0.56);
    } else {
      context.font = `900 ${height * 0.075}px Arial, Helvetica, sans-serif`;
      context.fillText(form.time || "--:--", width * 0.66, height * 0.5);
      context.fillStyle = mutedInkColor;
      context.font = `700 ${height * 0.029}px Arial, Helvetica, sans-serif`;
      context.fillText(formatDate(form.date), width * 0.66, height * 0.57);
    }

    const nameWidth = width * 0.19;
    context.fillStyle = inkColor;
    const leftSize = fitFont(context, leftName.toUpperCase(), nameWidth, height * 0.046, height * 0.027);
    context.font = `800 ${leftSize}px Arial, Helvetica, sans-serif`;
    context.fillText(leftName.toUpperCase(), width * 0.54, height * 0.75);
    const rightSize = fitFont(context, rightName.toUpperCase(), nameWidth, height * 0.046, height * 0.027);
    context.font = `800 ${rightSize}px Arial, Helvetica, sans-serif`;
    context.fillText(rightName.toUpperCase(), width * 0.78, height * 0.75);

    context.textAlign = "left";
    context.fillStyle = strongMutedInkColor;
    context.font = `700 ${height * 0.034}px Arial, Helvetica, sans-serif`;
    context.fillText(type === "result" ? `HALBZEIT ${form.halfTime || "–"}` : form.venue, safe, height - safe * 0.85);
  } else {
    const badgeSize = width * (isStory ? 0.28 : 0.245);
    const badgeY = height * (isStory ? 0.405 : 0.43);
    const leftX = width * 0.27;
    const rightX = width * 0.73;
    drawBadge(context, leftLogo, leftX, badgeY, badgeSize, leftName, leftIsBrand, inkColor);
    drawBadge(context, rightLogo, rightX, badgeY, badgeSize, rightName, rightIsBrand, inkColor);

    context.textAlign = "center";
    context.fillStyle = inkColor;
    if (type === "result") {
      context.font = `900 ${width * 0.16}px Arial, Helvetica, sans-serif`;
      context.fillText(`${leftScore}:${rightScore}`, width / 2, badgeY + width * 0.035);
    } else {
      context.font = `900 ${width * 0.064}px Arial, Helvetica, sans-serif`;
      context.fillText(form.time || "--:--", width / 2, badgeY + width * 0.012);
      context.fillStyle = mutedInkColor;
      context.font = `700 ${width * 0.025}px Arial, Helvetica, sans-serif`;
      context.fillText(formatDate(form.date), width / 2, badgeY + width * 0.065);
    }

    const nameY = badgeY + badgeSize * 0.78;
    const nameWidth = width * 0.38;
    context.fillStyle = inkColor;
    const leftSize = fitFont(context, leftName.toUpperCase(), nameWidth, width * 0.042, width * 0.024);
    context.font = `800 ${leftSize}px Arial, Helvetica, sans-serif`;
    context.fillText(leftName.toUpperCase(), leftX, nameY);
    const rightSize = fitFont(context, rightName.toUpperCase(), nameWidth, width * 0.042, width * 0.024);
    context.font = `800 ${rightSize}px Arial, Helvetica, sans-serif`;
    context.fillText(rightName.toUpperCase(), rightX, nameY);

    const infoY = height * (isStory ? 0.69 : 0.72);
    context.fillStyle = infoSurface;
    const boxHeight = height * (isStory ? 0.095 : 0.11);
    context.fillRect(safe, infoY - boxHeight * 0.55, width - safe * 2, boxHeight);
    context.fillStyle = inkColor;
    context.font = `800 ${width * 0.035}px Arial, Helvetica, sans-serif`;
    context.fillText(
      type === "result" ? `HALBZEIT ${form.halfTime || "–"}` : formatDate(form.date),
      width / 2,
      infoY,
    );
    context.fillStyle = mutedInkColor;
    context.font = `700 ${width * 0.024}px Arial, Helvetica, sans-serif`;
    context.fillText(type === "result" ? form.round : form.venue, width / 2, infoY + width * 0.047);
  }

  context.textAlign = "center";
  context.fillStyle = mutedInkColor;
  context.font = `700 ${Math.max(18, width * (isLandscape ? 0.014 : 0.024))}px Arial, Helvetica, sans-serif`;
  context.fillText((form.footer || "GEMEINSAM FÜR DEN SVB").toUpperCase(), width / 2, height - safe * 0.7);
}

function OpponentLogoPicker({
  entries,
  selectedEntry,
  image,
  opponentName,
  onOpponentNameChange,
  onSelect,
  onUpload,
  onClear,
}: {
  entries: OpponentCatalogEntry[];
  selectedEntry: OpponentCatalogEntry | null;
  image: HTMLImageElement | null;
  opponentName: string;
  onOpponentNameChange: (value: string) => void;
  onSelect: (entry: OpponentCatalogEntry) => void;
  onUpload: (event: ChangeEvent<HTMLInputElement>) => void;
  onClear: () => void;
}) {
  const inputId = useId();
  const listboxId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState(selectedEntry?.name ?? "");
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const selectedName = selectedEntry?.name ?? "";
  const isCustomLogo = Boolean(image && !selectedEntry);

  useEffect(() => {
    function closeOnOutsidePointer(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setIsOpen(false);
        setQuery(selectedName);
      }
    }

    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePointer);
  }, [selectedName]);

  const filteredEntries = useMemo(() => {
    const effectiveQuery = query === selectedName ? "" : query;
    const queryVariants = createSearchVariants(effectiveQuery);
    if (!effectiveQuery.trim()) return entries;
    return entries.filter((entry) => queryVariants.some((variant) =>
      entry.searchVariants.some((searchValue) => searchValue.includes(variant))
    ));
  }, [entries, query, selectedName]);

  useEffect(() => {
    if (!isOpen || !filteredEntries[activeIndex]) return;
    document
      .getElementById(`${listboxId}-${filteredEntries[activeIndex].id}`)
      ?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, filteredEntries, isOpen, listboxId]);

  function selectEntry(entry: OpponentCatalogEntry) {
    setQuery(entry.name);
    setIsOpen(false);
    setActiveIndex(0);
    onSelect(entry);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    const pickerWidth = rootRef.current?.clientWidth ?? 0;
    const columnCount = pickerWidth >= 680 ? 2 : 1;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setIsOpen(true);
      setActiveIndex((current) => isOpen
        ? Math.min(current + columnCount, Math.max(0, filteredEntries.length - 1))
        : 0);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setIsOpen(true);
      setActiveIndex((current) => isOpen
        ? Math.max(current - columnCount, 0)
        : Math.max(0, filteredEntries.length - 1));
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      setIsOpen(true);
      setActiveIndex((current) => isOpen
        ? Math.min(current + 1, Math.max(0, filteredEntries.length - 1))
        : 0);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      setIsOpen(true);
      setActiveIndex((current) => isOpen
        ? Math.max(current - 1, 0)
        : Math.max(0, filteredEntries.length - 1));
    } else if (event.key === "Enter" && isOpen && filteredEntries[activeIndex]) {
      event.preventDefault();
      selectEntry(filteredEntries[activeIndex]);
    } else if (event.key === "Escape") {
      event.preventDefault();
      setIsOpen(false);
      setQuery(selectedName);
    }
  }

  const previewSrc = selectedEntry?.src ?? (isCustomLogo ? image?.src : undefined);
  const selectionLabel = selectedEntry
    ? selectedEntry.name
    : isCustomLogo
      ? "Eigenes Logo ausgewählt"
      : "Kein Gegnerlogo ausgewählt";

  return (
    <div className="opponent-logo-field">
      <span className="field-label">Gegnerlogo</span>
      <div className="opponent-picker" ref={rootRef}>
        <div className={`opponent-search ${image ? "has-selection" : ""}`}>
          <span className="opponent-search-preview" aria-hidden="true">
            {previewSrc ? <img src={previewSrc} alt="" /> : "⌕"}
          </span>
          <input
            id={inputId}
            role="combobox"
            aria-label="Gegnerlogo suchen"
            aria-autocomplete="list"
            aria-expanded={isOpen}
            aria-controls={listboxId}
            aria-activedescendant={isOpen && filteredEntries[activeIndex]
              ? `${listboxId}-${filteredEntries[activeIndex].id}`
              : undefined}
            autoComplete="off"
            placeholder="Verein suchen …"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
              setIsOpen(true);
            }}
            onFocus={() => setIsOpen(true)}
            onKeyDown={handleKeyDown}
          />
          {image && (
            <button
              className="opponent-clear-button"
              type="button"
              aria-label="Gegnerlogo entfernen"
              onClick={() => {
                setQuery("");
                setIsOpen(false);
                onClear();
              }}
            >
              ×
            </button>
          )}
        </div>
        {isOpen && (
          <div className="opponent-options" id={listboxId} role="listbox" aria-label="Vereinslogos">
            {filteredEntries.length > 0 ? filteredEntries.map((entry, index) => (
              <button
                id={`${listboxId}-${entry.id}`}
                key={entry.id}
                className={`opponent-option ${index === activeIndex ? "active" : ""}`}
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={selectedEntry?.id === entry.id}
                onMouseEnter={() => setActiveIndex(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => selectEntry(entry)}
              >
                <span className="opponent-option-logo"><img src={entry.src} alt="" loading="lazy" /></span>
                <span>{entry.name}</span>
                {selectedEntry?.id === entry.id && <span className="opponent-option-check" aria-hidden="true">✓</span>}
              </button>
            )) : (
              <p className="opponent-empty" role="status">Kein Verein gefunden.</p>
            )}
          </div>
        )}
      </div>
      <div className="opponent-picker-footer">
        {image ? (
          <label className="opponent-name-field">
            <span className="field-label">Gegnername</span>
            <input
              value={opponentName}
              maxLength={60}
              placeholder="Vereinsname eingeben"
              onChange={(event) => onOpponentNameChange(event.target.value)}
            />
          </label>
        ) : (
          <span className="selection-status">{selectionLabel}</span>
        )}
        <label className="opponent-upload-button">
          Eigenes Logo hochladen
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            onChange={(event) => {
              setQuery("");
              setIsOpen(false);
              onUpload(event);
            }}
          />
        </label>
      </div>
    </div>
  );
}

function UploadField({
  id,
  label,
  hasImage,
  onChange,
  onEdit,
  onRemove,
}: {
  id: string;
  label: string;
  hasImage: boolean;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onEdit: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="upload-field">
      <span className="field-label">{label}</span>
      <label className={`upload-box ${hasImage ? "has-file" : ""}`} htmlFor={id}>
        <span className="upload-mark" aria-hidden="true">{hasImage ? "✓" : "+"}</span>
        <span>{hasImage ? "Bild ersetzen" : "Bild auswählen"}</span>
        <input id={id} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={onChange} />
      </label>
      {hasImage && (
        <div className="upload-actions">
          <button className="text-button" type="button" onClick={onEdit}>Bild bearbeiten</button>
          <button className="text-button" type="button" onClick={onRemove}>Bild entfernen</button>
        </div>
      )}
    </div>
  );
}

function AnnouncementPageControl({
  page,
  onChange,
  className,
  label,
  firstPageLabel = "Seite 1",
}: {
  page: AnnouncementPage;
  onChange: (page: AnnouncementPage) => void;
  className: string;
  label: string;
  firstPageLabel?: string;
}) {
  return (
    <div className={className} role="group" aria-label={label}>
      {([1, 2] as const).map((option) => (
        <button
          key={option}
          type="button"
          className={page === option ? "active" : ""}
          aria-pressed={page === option}
          onClick={() => onChange(option)}
        >
          {option === 1 ? firstPageLabel : "Seite 2"}
        </button>
      ))}
    </div>
  );
}

export default function Home({ session }: { session: Awaited<ReturnType<typeof restoreGeneratorSession>> }) {
  const { draft } = session;
  const appShellRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const opponentLoadRequestRef = useRef(0);
  const announcementImageRequestRef = useRef(0);
  const backgroundImageRequestRef = useRef(0);
  const activeFixtureIdRef = useRef<string | null>(draft?.activeFixtureId ?? null);
  const [department, setDepartment] = useState<Department>(draft?.department ?? "football");
  const [postType, setPostType] = useState<PostType>(draft?.postType ?? "matchday");
  const [teamDesign, setTeamDesign] = useState<TeamDesign>(draft?.teamDesign ?? "first");
  const [matchdayDesign, setMatchdayDesign] = useState<MatchdayDesign>(draft?.matchdayDesign ?? "classic");
  const [photoMatchdayState, setPhotoMatchdayState] = useState<PhotoMatchdayState>(
    draft?.photoMatchdayState ?? INITIAL_PHOTO_MATCHDAY_STATE,
  );
  const [formatKey, setFormatKey] = useState<FormatKey>(draft?.formatKey ?? "post");
  const [form, setForm] = useState<FormState>(draft?.form ?? INITIAL_FORM);
  const [announcementForm, setAnnouncementForm] = useState<AnnouncementFormState>(() => ({
    ...INITIAL_ANNOUNCEMENT_FORM,
    ...draft?.announcementForm,
    image: session.announcementImage,
  }));
  const [certificateForm, setCertificateForm] = useState<CertificateFormState>(
    draft?.certificateForm ?? INITIAL_CERTIFICATE_FORM,
  );
  const [certificateTemplateImage, setCertificateTemplateImage] =
    useState<HTMLImageElement | null>(null);
  const [announcementPageCount, setAnnouncementPageCount] =
    useState<AnnouncementPageCount>(draft?.announcementPageCount ?? 2);
  const [announcementPage, setAnnouncementPage] = useState<AnnouncementPage>(draft?.announcementPage ?? 1);
  const isPhotoAnnouncement = department === "general" && announcementForm.design === "photo";
  const renderedAnnouncementPageCount = isPhotoAnnouncement ? announcementForm.photoPageCount : announcementPageCount;
  const isAnnouncementFlyer = isPhotoAnnouncement && renderedAnnouncementPageCount === 1;
  const flyerText = useMemo(() => getAnnouncementFlyerText(announcementForm.flyer), [announcementForm.flyer]);
  const isTwoPageAnnouncement = department === "general"
    && formatKey === "post"
    && renderedAnnouncementPageCount === 2;
  const isEditingAnnouncementSecondPage = isTwoPageAnnouncement && announcementPage === 2;
  const [announcementCoverOverflow, setAnnouncementCoverOverflow] = useState(false);
  const [announcementBodyOverflow, setAnnouncementBodyOverflow] = useState(false);
  const [announcementImageEditor, setAnnouncementImageEditor] =
    useState<{ image: EditableBackgroundImage; height: number } | null>(null);
  const [assets, setAssets] = useState<Assets>({
    clubLogo: null,
    colorClubLogo: null,
    opponentLogo: session.opponentLogo,
    matchdayWordmark: null,
    backgroundImage: session.backgroundImage,
  });
  const [backgroundEditorImage, setBackgroundEditorImage] =
    useState<EditableBackgroundImage | null>(null);
  const [selectedOpponentId, setSelectedOpponentId] = useState<string | null>(draft?.selectedOpponentId ?? null);
  const [fixtureOverrides, setFixtureOverrides] = useState<FixtureOverrides>(draft?.fixtureOverrides ?? {});
  const [downloadStatus, setDownloadStatus] = useState("");
  const [fontReady, setFontReady] = useState(false);
  const [draftStorageFailed, setDraftStorageFailed] = useState(session.storageFailed);

  useLayoutEffect(() => {
    const announcementFields = { ...announcementForm, image: undefined };
    try {
      writeSessionDraft("form", {
        department,
        postType,
        teamDesign,
        matchdayDesign,
        photoMatchdayState,
        formatKey,
        form,
        announcementForm: announcementFields,
        certificateForm,
        announcementPageCount,
        announcementPage,
        selectedOpponentId,
        activeFixtureId: activeFixtureIdRef.current,
        fixtureOverrides,
      } satisfies SessionForm);
    } catch {
      queueMicrotask(() => setDraftStorageFailed(true));
    }
  }, [department, postType, teamDesign, matchdayDesign, photoMatchdayState, formatKey, form,
    announcementForm, certificateForm, announcementPageCount, announcementPage, selectedOpponentId,
    fixtureOverrides]);

  useEffect(() => {
    if (!downloadStatus) return;

    const timeoutId = window.setTimeout(() => {
      setDownloadStatus("");
    }, 4000);

    return () => window.clearTimeout(timeoutId);
  }, [downloadStatus]);

  useEffect(() => {
    let isActive = true;
    Promise.all([
      document.fonts.load('300 40px "Inter"'),
      document.fonts.load(`300 ${ANNOUNCEMENT_BODY_SIZE}px "Inter"`),
      document.fonts.load('700 76px "Inter"'),
      document.fonts.load('700 100px "Inter"'),
      document.fonts.load('300 78px "Gambetta Variable"'),
      document.fonts.load('300 36px "Cormorant Garamond"'),
    ]).finally(() => {
      if (isActive) setFontReady(true);
    });

    return () => {
      isActive = false;
    };
  }, []);

  useEffect(() => {
    const animationFrame = window.requestAnimationFrame(() => {
      if (!canvasRef.current) return;
      if (department === "certificate") {
        renderCertificateGraphic(
          canvasRef.current,
          certificateForm,
          certificateTemplateImage,
        );
        return;
      }
      const layout = renderGraphic(
        canvasRef.current,
        formatKey,
        postType,
        form,
        assets,
        teamDesign,
        matchdayDesign,
        photoMatchdayState,
        department,
        announcementForm,
        announcementPage,
        renderedAnnouncementPageCount,
      );
      setAnnouncementCoverOverflow(layout?.coverOverflow ?? false);
      setAnnouncementBodyOverflow(layout?.bodyOverflow ?? false);
    });
    return () => window.cancelAnimationFrame(animationFrame);
  }, [
    formatKey,
    postType,
    form,
    assets,
    teamDesign,
    matchdayDesign,
    photoMatchdayState,
    department,
    announcementForm,
    announcementPage,
    renderedAnnouncementPageCount,
    certificateForm,
    certificateTemplateImage,
    fontReady,
  ]);

  useEffect(() => {
    if (department !== "certificate") return;

    let isActive = true;
    const image = new Image();
    image.onload = () => {
      if (isActive) setCertificateTemplateImage(image);
    };
    image.onerror = () => {
      if (isActive) setDownloadStatus("Die Urkundenvorlage konnte nicht geladen werden.");
    };
    image.src = getCertificatePreviewUrl(certificateForm.years);

    return () => {
      isActive = false;
      image.onload = null;
      image.onerror = null;
    };
  }, [department, certificateForm.years]);

  useEffect(() => {
    if (department === "certificate") return;

    const image = new Image();
    const logoSource = department === "general"
      ? SVB_LOGOS.white
      : postType === "result"
      ? SVB_LOGOS.color
      : matchdayDesign === "photo"
        ? SVB_LOGOS.white
      : teamDesign === "first"
        ? SVB_LOGOS.white
        : SVB_LOGOS.blue;

    image.onload = () => {
      setAssets((current) => ({ ...current, clubLogo: image }));
    };
    image.onerror = () => {
      setDownloadStatus("Das SVB-Vereinslogo konnte nicht geladen werden.");
    };
    image.src = new URL(logoSource, window.location.href).href;

    return () => {
      image.onload = null;
      image.onerror = null;
    };
  }, [department, postType, teamDesign, matchdayDesign]);

  useEffect(() => {
    const image = new Image();
    image.onload = () => {
      setAssets((current) => ({ ...current, colorClubLogo: image }));
    };
    image.onerror = () => {
      setDownloadStatus("Das farbige SVB-Vereinslogo konnte nicht geladen werden.");
    };
    image.src = new URL(SVB_LOGOS.color, window.location.href).href;

    return () => {
      image.onload = null;
      image.onerror = null;
    };
  }, []);

  useEffect(() => {
    const image = new Image();
    image.onload = () => {
      setAssets((current) => ({ ...current, matchdayWordmark: image }));
    };
    image.onerror = () => {
      setDownloadStatus("Der MATCH-DAY-Schriftzug konnte nicht geladen werden.");
    };
    image.src = new URL("./assets/matchday-wordmark.svg", window.location.href).href;

    return () => {
      image.onload = null;
      image.onerror = null;
    };
  }, []);

  useEffect(() => {
    const appShell = appShellRef.current;
    if (!appShell || window.parent === window) return;
    const observedAppShell = appShell;

    let animationFrame = 0;

    function reportHeight() {
      window.cancelAnimationFrame(animationFrame);
      animationFrame = window.requestAnimationFrame(() => {
        const height = Math.ceil(observedAppShell.getBoundingClientRect().bottom);
        for (const origin of EMBED_ORIGINS) {
          window.parent.postMessage(
            { type: "svb-generator-height", height },
            origin,
          );
        }
      });
    }

    const resizeObserver = new ResizeObserver(reportHeight);
    resizeObserver.observe(observedAppShell);
    window.addEventListener("resize", reportHeight);
    void document.fonts?.ready.then(reportHeight);
    reportHeight();

    return () => {
      resizeObserver.disconnect();
      window.removeEventListener("resize", reportHeight);
      window.cancelAnimationFrame(animationFrame);
    };
  }, []);

  const selectedFormat = department === "certificate"
    ? CERTIFICATE_FORMAT
    : getGraphicFormat(department, postType, formatKey, matchdayDesign);
  const availableFormats: FormatKey[] = department === "football" && postType === "result"
    ? ["post", "landscape", "widescreen"]
    : department === "football" && postType === "matchday" && matchdayDesign === "photo"
      ? ["post", "story"]
      : isPhotoAnnouncement ? ["post"] : Object.keys(FORMATS) as FormatKey[];
  const selectedOpponentEntry = selectedOpponentId
    ? OPPONENT_CATALOG.find((entry) => entry.id === selectedOpponentId) ?? null
    : null;

  function updateForm<Key extends keyof FormState>(key: Key, value: FormState[Key]) {
    setForm((current) => ({ ...current, [key]: value }));
    const activeFixtureId = activeFixtureIdRef.current;
    if (activeFixtureId && isFixtureEditableKey(key)) {
      setFixtureOverrides((current) => ({
        ...current,
        [activeFixtureId]: {
          ...current[activeFixtureId],
          [key]: value,
        },
      }));
    }
  }

  function saveDraftUpload(save: () => void) {
    try {
      save();
    } catch {
      setDraftStorageFailed(true);
    }
  }

  function updateAnnouncementForm<Key extends keyof AnnouncementFormState>(
    key: Key,
    value: AnnouncementFormState[Key],
  ) {
    setAnnouncementForm((current) => ({ ...current, [key]: value }));
  }

  function setAnnouncementImage(image: EditableBackgroundImage | null) {
    saveDraftUpload(() => writeDraftPhoto("announcement", image));
    updateAnnouncementForm("image", image);
  }

  function updateCertificateForm<Key extends keyof CertificateFormState>(
    key: Key,
    value: CertificateFormState[Key],
  ) {
    setCertificateForm((current) => ({ ...current, [key]: value }));
  }

  function chooseDepartment(nextDepartment: Department) {
    setDepartment(nextDepartment);
    setAnnouncementPage(1);
    if (nextDepartment === "general" && announcementForm.design === "photo") {
      setFormatKey("post");
    }
  }

  function chooseAnnouncementDesign(design: AnnouncementDesign) {
    if (announcementForm.design === design) return;
    updateAnnouncementForm("design", design);
    if (design === "photo") setFormatKey("post");
    setAnnouncementPage(1);
  }

  function chooseFormat(key: FormatKey) {
    setFormatKey(key);
    if (key !== "post") setAnnouncementPage(1);
  }

  function chooseAnnouncementPageCount(pageCount: AnnouncementPageCount) {
    if (isPhotoAnnouncement) {
      if (announcementForm.photoPageCount === pageCount) return;
      setAnnouncementForm((current) => ({
        ...current,
        photoPageCount: pageCount,
        body: pageCount === 2 ? getAnnouncementFlyerText(current.flyer) : current.body,
      }));
      setAnnouncementPage(pageCount);
      setDownloadStatus("");
      return;
    }
    setAnnouncementPageCount(pageCount);
    if (pageCount === 1) setAnnouncementPage(1);
  }

  function chooseAnnouncementFlyerColumns(columns: FlyerColumns) {
    setAnnouncementForm((current) => {
      const { flyer } = current;
      if (flyer.columns === columns) return current;
      // Restore the column split when the merged text stayed untouched.
      const nextFlyer = columns === 2 && flyer.singleText !== null
        ? { columns, left: flyer.singleText, right: "", singleText: null }
        : { ...flyer, columns };
      return { ...current, flyer: nextFlyer };
    });
  }

  function updateAnnouncementFlyerText(
    field: "singleText" | "left" | "right",
    value: AnnouncementText,
  ) {
    setAnnouncementForm((current) => ({
      ...current,
      flyer: { ...current.flyer, [field]: value },
    }));
  }

  function chooseType(type: PostType) {
    setPostType(type);
    if (type === "result") setFormatKey("post");
    setForm((current) => ({
      ...current,
      headline: type === "matchday" ? "MATCHDAY" : "FULL TIME",
    }));
  }

  function chooseMatchdayDesign(design: MatchdayDesign) {
    setMatchdayDesign(design);
    if (design === "photo") setFormatKey("post");
  }

  function updatePhotoMatchdayState<Key extends keyof PhotoMatchdayState>(
    key: Key,
    value: PhotoMatchdayState[Key],
  ) {
    setPhotoMatchdayState((current) => ({ ...current, [key]: value }));
  }

  function chooseTeamDesign(design: TeamDesign) {
    setTeamDesign(design);
    const fixturePreset = selectedOpponentEntry?.clubId
      ? findFixture(design, selectedOpponentEntry.clubId, form.homeAway)
      : undefined;
    activeFixtureIdRef.current = fixturePreset?.id ?? null;
    setForm((current) => ({
      ...current,
      clubName: TEAM_DESIGNS[design].clubName,
      competition: TEAM_DESIGNS[design].competition,
      competitionRegion: TEAM_DESIGNS[design].competitionRegion,
      ...(fixturePreset
        ? getFixtureEditableValues(fixturePreset, fixtureOverrides[fixturePreset.id])
        : {}),
    }));
  }

  function chooseHomeAway(homeAway: FixtureHomeAway) {
    const fixturePreset = selectedOpponentEntry?.clubId
      ? findFixture(teamDesign, selectedOpponentEntry.clubId, homeAway)
      : undefined;
    activeFixtureIdRef.current = fixturePreset?.id ?? null;
    setForm((current) => ({
      ...current,
      homeAway,
      ...(fixturePreset
        ? getFixtureEditableValues(fixturePreset, fixtureOverrides[fixturePreset.id])
        : {}),
    }));
  }

  async function loadAnnouncementImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    const requestId = ++announcementImageRequestRef.current;
    setDownloadStatus("Titelbild wird vorbereitet …");
    try {
      const image = await loadEditableBackground(file);
      await encodeDraftImage(image.source).catch(() => undefined);
      if (requestId !== announcementImageRequestRef.current) return;
      const context = document.createElement("canvas").getContext("2d");
      if (!context) {
        setAnnouncementImage(image);
        setDownloadStatus("Titelbild wurde übernommen.");
        return;
      }
      const { imageHeight } = isAnnouncementFlyer
        ? getAnnouncementFlyerLayout(context, announcementForm)
        : getAnnouncementPhotoLayout(context, announcementForm);
      setAnnouncementImageEditor({ image, height: imageHeight });
      setDownloadStatus("");
    } catch {
      if (requestId !== announcementImageRequestRef.current) return;
      setDownloadStatus("Dieses Bildformat konnte nicht gelesen werden.");
    }
  }

  function editAnnouncementImage() {
    if (!announcementForm.image) return;
    const context = document.createElement("canvas").getContext("2d");
    if (!context) return;
    const { imageHeight } = isAnnouncementFlyer
      ? getAnnouncementFlyerLayout(context, announcementForm)
      : getAnnouncementPhotoLayout(context, announcementForm);
    setAnnouncementImageEditor({ image: announcementForm.image, height: imageHeight });
  }

  function loadBackgroundUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    const requestId = ++backgroundImageRequestRef.current;
    setDownloadStatus("Hintergrundbild wird vorbereitet …");
    void loadEditableBackground(file)
      .then(async (image) => {
        await encodeDraftImage(image.source).catch(() => undefined);
        if (requestId !== backgroundImageRequestRef.current) return;
        setBackgroundEditorImage(
          postType === "matchday" && matchdayDesign === "photo"
            ? { ...image, preset: "vignette" }
            : image,
        );
        setDownloadStatus("");
      })
      .catch(() => {
        if (requestId !== backgroundImageRequestRef.current) return;
        setDownloadStatus("Dieses Bildformat konnte nicht gelesen werden.");
      });
  }

  function editBackgroundImage() {
    if (!assets.backgroundImage) return;
    setBackgroundEditorImage(cloneEditableBackground(assets.backgroundImage));
  }

  function applyBackgroundImage(image: EditableBackgroundImage) {
    backgroundImageRequestRef.current += 1;
    saveDraftUpload(() => writeDraftPhoto("background", image));
    setAssets((current) => ({
      ...current,
      backgroundImage: cloneEditableBackground(image),
    }));
    setBackgroundEditorImage(null);
    setDownloadStatus("Hintergrundbild wurde übernommen.");
  }

  function removeBackgroundImage() {
    backgroundImageRequestRef.current += 1;
    saveDraftUpload(() => writeDraftPhoto("background", null));
    setAssets((current) => ({ ...current, backgroundImage: null }));
    setBackgroundEditorImage(null);
    setDownloadStatus("Hintergrundbild wurde entfernt.");
  }

  async function chooseOpponent(entry: OpponentCatalogEntry) {
    const requestId = ++opponentLoadRequestRef.current;
    saveDraftUpload(() => writeSessionDraft("opponent", null));
    const fixturePreset = entry.clubId
      ? findFixture(teamDesign, entry.clubId, form.homeAway)
      : undefined;
    activeFixtureIdRef.current = fixturePreset?.id ?? null;
    setSelectedOpponentId(entry.id);
    setForm((current) => ({
      ...current,
      opponentName: entry.name,
      ...(fixturePreset
        ? getFixtureEditableValues(fixturePreset, fixtureOverrides[fixturePreset.id])
        : {}),
    }));
    setAssets((current) => ({ ...current, opponentLogo: null }));
    setDownloadStatus("");

    try {
      const opponentLogo = await loadCatalogOpponentLogo(entry);
      if (requestId !== opponentLoadRequestRef.current) return;
      setAssets((current) => ({ ...current, opponentLogo }));
    } catch {
      if (requestId !== opponentLoadRequestRef.current) return;
      setSelectedOpponentId(null);
      setDownloadStatus(`Das Gegnerlogo „${entry.name}“ konnte nicht verarbeitet werden.`);
    }
  }

  function loadOpponentUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const requestId = ++opponentLoadRequestRef.current;
    saveDraftUpload(() => writeSessionDraft("opponent", null));
    const url = URL.createObjectURL(file);
    activeFixtureIdRef.current = null;
    setSelectedOpponentId(null);
    setForm((current) => ({ ...current, opponentName: "" }));
    setAssets((current) => ({ ...current, opponentLogo: null }));
    setDownloadStatus(`„${file.name}“ wird verarbeitet …`);

    void loadImageSource(url)
      .then(normalizeOpponentLogo)
      .then(async (canvas) => {
        const [positive, dataUrl] = await Promise.all([
          canvasToImage(canvas),
          encodeDraftImage(canvas).catch(() => null),
        ]);
        if (requestId !== opponentLoadRequestRef.current) return;
        if (dataUrl) saveDraftUpload(() => writeSessionDraft("opponent", dataUrl));
        else setDraftStorageFailed(true);
        setAssets((current) => ({ ...current, opponentLogo: { positive } }));
        setDownloadStatus(`„${file.name}“ wurde als Gegnerlogo übernommen.`);
      })
      .catch(() => {
        if (requestId !== opponentLoadRequestRef.current) return;
        setDownloadStatus("Dieses Gegnerlogo konnte nicht verarbeitet werden.");
      })
      .finally(() => URL.revokeObjectURL(url));
  }

  function clearOpponentLogo() {
    opponentLoadRequestRef.current += 1;
    saveDraftUpload(() => writeSessionDraft("opponent", null));
    activeFixtureIdRef.current = null;
    setSelectedOpponentId(null);
    setForm((current) => ({ ...current, opponentName: INITIAL_FORM.opponentName }));
    setAssets((current) => ({ ...current, opponentLogo: null }));
    setDownloadStatus("Gegnerlogo wurde entfernt.");
  }

  function fileName(key: FormatKey, page?: AnnouncementPage) {
    if (department === "general") {
      const pagePart = page ? `-S${page}` : "";
      return `SVB-${announcementFileTitle(announcementForm.title)}${pagePart}.png`;
    }

    const team = teamDesign === "first" ? "Erste" : "Zweite";
    const venue = form.homeAway === "home" ? "Heim" : "Auswaerts";
    if (postType === "matchday" && matchdayDesign === "photo") {
      return `SVB ${FORMAT_FILE_NAMES[key]} ${team} Matchday ${venue}.png`;
    }
    return `SVB ${FORMAT_FILE_NAMES[key]} ${team} ${roundFilePart(form.round)} ${venue}.png`;
  }

  function createPngBlob(canvas: HTMLCanvasElement) {
    return new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, "image/png");
    });
  }

  async function createPngFile(
    canvas: HTMLCanvasElement,
    key: FormatKey,
    page?: AnnouncementPage,
  ) {
    const blob = await createPngBlob(canvas);
    if (!blob) {
      return null;
    }

    const name = fileName(key, page);
    return new File([blob], name, { type: "image/png" });
  }

  async function downloadCertificate() {
    const name = certificateForm.name.trim();
    if (!name) {
      setDownloadStatus("Bitte zuerst den Namen des Mitglieds eingeben.");
      return;
    }

    setDownloadStatus("Die Urkunde wird als PDF erstellt …");
    try {
      const pdfBytes = await createCertificatePdf(certificateForm);
      const file = new File(
        [new Uint8Array(pdfBytes)],
        certificateFileName(name),
        { type: "application/pdf" },
      );
      downloadFile(file);
      setDownloadStatus(`Download für „${file.name}“ gestartet.`);
    } catch {
      setDownloadStatus("Die PDF-Urkunde konnte nicht erstellt werden.");
    }
  }

  async function downloadPng(page: AnnouncementPage = 1) {
    if (page === 1 && isPhotoAnnouncement) {
      if (!announcementForm.image) {
        setDownloadStatus(isAnnouncementFlyer ? "Wähle ein Bild für den Flyer." : "Wähle ein Titelbild für Seite 1.");
        return;
      }
      if (!announcementForm.title.trim()) {
        setDownloadStatus(isAnnouncementFlyer ? "Gib einen Titel für den Flyer ein." : "Gib einen Titel für Seite 1 ein.");
        return;
      }
    }

    const exportScale = selectedFormat.exportScale;
    const exportWidth = selectedFormat.width * exportScale;
    const exportHeight = selectedFormat.height * exportScale;
    const label = isTwoPageAnnouncement ? `PNG ${page}` : "PNG";
    setDownloadStatus(`${label} mit ${exportWidth} × ${exportHeight} px wird erstellt …`);

    try {
      const canvas = document.createElement("canvas");
      const layout = renderGraphic(
        canvas,
        formatKey,
        postType,
        form,
        assets,
        teamDesign,
        matchdayDesign,
        photoMatchdayState,
        department,
        announcementForm,
        page,
        renderedAnnouncementPageCount,
        exportScale,
      );
      if (page === 1 && layout?.coverOverflow) {
        setDownloadStatus(isAnnouncementFlyer ? "" : "Der Text auf der Titelseite ist zu lang. Bitte kürze ihn vor dem Export.");
        return;
      }
      if (page === 2 && layout?.bodyOverflow) {
        setDownloadStatus("Der Text auf Seite 2 ist zu lang. Bitte kürze ihn vor dem Export.");
        return;
      }
      const file = await createPngFile(
        canvas,
        formatKey,
        isTwoPageAnnouncement ? page : undefined,
      );
      if (!file) {
        setDownloadStatus("Das Bild konnte nicht erstellt werden.");
        return;
      }
      downloadFile(file);
      setDownloadStatus(`Download für „${file.name}“ gestartet.`);
    } catch {
      setDownloadStatus("Das Bild konnte nicht exportiert werden.");
    }
  }

  function resetForm() {
    if (department === "certificate") {
      setCertificateForm(INITIAL_CERTIFICATE_FORM);
      setDownloadStatus("Urkunde wurde zurückgesetzt.");
      return;
    }

    if (department === "general") {
      announcementImageRequestRef.current += 1;
      setAnnouncementImageEditor(null);
      saveDraftUpload(() => writeDraftPhoto("announcement", null));
      setAnnouncementForm({ ...INITIAL_ANNOUNCEMENT_FORM, design: announcementForm.design });
      setAnnouncementPageCount(2);
      setAnnouncementPage(1);
      setDownloadStatus("Ankündigung wurde zurückgesetzt.");
      return;
    }

    setForm({
      ...INITIAL_FORM,
      clubName: TEAM_DESIGNS[teamDesign].clubName,
      competition: TEAM_DESIGNS[teamDesign].competition,
      competitionRegion: TEAM_DESIGNS[teamDesign].competitionRegion,
      headline: postType === "matchday" ? "MATCHDAY" : "FULL TIME",
    });
    setPhotoMatchdayState(INITIAL_PHOTO_MATCHDAY_STATE);
    activeFixtureIdRef.current = null;
    setFixtureOverrides({});
    opponentLoadRequestRef.current += 1;
    backgroundImageRequestRef.current += 1;
    saveDraftUpload(() => writeSessionDraft("opponent", null));
    saveDraftUpload(() => writeDraftPhoto("background", null));
    setSelectedOpponentId(null);
    setBackgroundEditorImage(null);
    setAssets((current) => ({
      ...current,
      opponentLogo: null,
      backgroundImage: null,
    }));
    setDownloadStatus("Eingaben wurden zurückgesetzt.");
  }

  return (
    <main ref={appShellRef} className="app-shell">
      <section className="department-card" aria-label="Abteilung auswählen">
        <div className="selector-group">
          <span className="selector-label">Abteilung</span>
          <div className="selector-options">
            <button type="button" className={department === "general" ? "active" : ""} onClick={() => chooseDepartment("general")}>Allgemein</button>
            <button type="button" className={department === "football" ? "active" : ""} onClick={() => chooseDepartment("football")}>Fußball</button>
            <button type="button" className={department === "certificate" ? "active" : ""} onClick={() => chooseDepartment("certificate")}>Urkunde</button>
          </div>
        </div>
      </section>

      <div className="studio-grid">
        <section
          className={`selector-card selector-card-${department}`}
          aria-label="Grafik auswählen"
        >
          <div className="selector-group">
            <span className="selector-label">Beitrag</span>
            <div className="selector-options">
              {department === "football" ? (
                <>
                  <button type="button" className={postType === "matchday" ? "active" : ""} onClick={() => chooseType("matchday")}>Spieltagsankündigung</button>
                  <button type="button" className={postType === "result" ? "active" : ""} onClick={() => chooseType("result")}>Ergebnismeldung</button>
                </>
              ) : department === "general" ? (
                <button type="button" className="active" aria-pressed="true">Ankündigung</button>
              ) : (
                <button type="button" className="active" aria-pressed="true">Mitgliedsurkunde</button>
              )}
            </div>
            {department === "football" && postType === "matchday" && (
              <>
                <span className="selector-label">Design</span>
                <div className="selector-options" role="group" aria-label="Design auswählen">
                  <button
                    type="button"
                    className={matchdayDesign === "classic" ? "active" : ""}
                    aria-pressed={matchdayDesign === "classic"}
                    onClick={() => chooseMatchdayDesign("classic")}
                  >
                    Klassisch
                  </button>
                  <button
                    type="button"
                    className={matchdayDesign === "photo" ? "active" : ""}
                    aria-pressed={matchdayDesign === "photo"}
                    onClick={() => chooseMatchdayDesign("photo")}
                  >
                    Matchday
                  </button>
                </div>
              </>
            )}
            {department === "general" && (
              <>
                <span className="selector-label">Design</span>
                <div className="selector-options" role="group" aria-label="Design auswählen">
                  <button
                    type="button"
                    className={isPhotoAnnouncement ? "active" : ""}
                    aria-pressed={isPhotoAnnouncement}
                    onClick={() => chooseAnnouncementDesign("photo")}
                  >
                    Mit Bild
                  </button>
                  <button
                    type="button"
                    className={!isPhotoAnnouncement ? "active" : ""}
                    aria-pressed={!isPhotoAnnouncement}
                    onClick={() => chooseAnnouncementDesign("classic")}
                  >
                    Ohne Bild
                  </button>
                </div>
              </>
            )}
          </div>
          {department === "football" && (
            <div className="selector-group">
              <span className="selector-label">Mannschaft</span>
              <div className="selector-options" role="group" aria-label="Mannschaft auswählen">
                {(Object.keys(TEAM_DESIGNS) as TeamDesign[]).map((design) => (
                  <button
                    key={design}
                    type="button"
                    className={teamDesign === design ? "active" : ""}
                    aria-pressed={teamDesign === design}
                    onClick={() => chooseTeamDesign(design)}
                  >
                    {TEAM_DESIGNS[design].label}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="selector-group format-selector">
            <span className="selector-label">Format</span>
            <div className="selector-options">
              {department === "certificate" ? (
                <button type="button" className="active" aria-pressed="true" disabled>
                  <span>A4</span>
                  <small>PDF</small>
                </button>
              ) : (
                availableFormats.map((key) => (
                  <button key={key} type="button" className={formatKey === key ? "active" : ""} onClick={() => chooseFormat(key)}>
                    <span>{FORMATS[key].label}</span>
                    <small>{FORMATS[key].short}</small>
                  </button>
                ))
              )}
            </div>
          </div>
        </section>

        <section className="preview-column" aria-labelledby="preview-title">
          <div className="panel-heading preview-heading">
            <div>
              <p className="section-kicker preview-kicker">
                <span>Live-Vorschau</span>
                {" | "}
                <span className="preview-export-size">
                  {department === "certificate"
                    ? "Export A4-PDF"
                    : `Export ${selectedFormat.width * selectedFormat.exportScale} × ${selectedFormat.height * selectedFormat.exportScale} px`}
                </span>
              </p>
              <h2 id="preview-title">{selectedFormat.label}</h2>
            </div>
            <div className="preview-downloads">
              {department === "certificate" ? (
                <DownloadButton label="PDF" onClick={downloadCertificate} />
              ) : isTwoPageAnnouncement ? (
                <>
                  <DownloadButton label="PNG 1" onClick={() => downloadPng(1)} />
                  <DownloadButton label="PNG 2" onClick={() => downloadPng(2)} />
                </>
              ) : (
                <DownloadButton
                  label="PNG"
                  disabled={isAnnouncementFlyer && (!fontReady || announcementCoverOverflow)}
                  onClick={() => downloadPng()}
                />
              )}
            </div>
          </div>
          <div className={`canvas-stage ${department === "certificate" ? "canvas-certificate" : `canvas-${formatKey}`}`}>
            <canvas ref={canvasRef} aria-label={`Vorschau für ${selectedFormat.label}${isTwoPageAnnouncement ? `, Seite ${announcementPage}` : ""}`} />
          </div>
          {isTwoPageAnnouncement && (
            <AnnouncementPageControl
              page={announcementPage}
              onChange={setAnnouncementPage}
              className="selector-options compact preview-page-control"
              label="Vorschauseite auswählen"
            />
          )}
          {draftStorageFailed && <p className="input-warning" role="status">Der Entwurf konnte im Tab-Speicher nicht vollständig gespeichert oder wiederhergestellt werden.</p>}
          {downloadStatus && <p className="status-message" aria-live="polite">{downloadStatus}</p>}
        </section>

        <section className="form-column" aria-labelledby="details-title">
          <div className="panel-heading form-heading">
            <div>
              <p className="section-kicker">Inhalte</p>
              <h2 id="details-title">
                {department === "certificate"
                  ? "Urkunde erstellen"
                  : department === "general"
                  ? "Ankündigung bearbeiten"
                  : postType === "result"
                    ? "Ergebnis bearbeiten"
                    : matchdayDesign === "photo"
                      ? "Matchday bearbeiten"
                      : "Spieldaten bearbeiten"}
              </h2>
            </div>
            <button className="text-button reset-button" type="button" onClick={resetForm}>Zurücksetzen</button>
          </div>

          {department === "certificate" && (
            <div className="form-section">
              <h3>Mitglied</h3>
              <div className="field-grid">
                <label>
                  <span className="field-label">Vor- und Nachname</span>
                  <input
                    value={certificateForm.name}
                    maxLength={45}
                    placeholder="Vorname Nachname"
                    onChange={(event) => updateCertificateForm("name", event.target.value)}
                  />
                </label>
                <label>
                  <span className="field-label">Jahre im Verein</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="1"
                    max="99"
                    step="1"
                    value={certificateForm.years}
                    onChange={(event) => updateCertificateForm(
                      "years",
                      normalizeCertificateYears(Number(event.target.value)),
                    )}
                  />
                </label>
              </div>
              <p className="helper-text">
                Die Urkunde verwendet automatisch „{certificateYearLabel(certificateForm.years)}“
                {certificateUsesLongStandingWording(certificateForm.years)
                  ? " und ab vier Jahren die Formulierung „langjährige Treue“."
                  : " und bis drei Jahre die Formulierung „Treue“."}
              </p>
            </div>
          )}

          {department === "football" && (
            <div className="form-section">
              <h3>Spielort</h3>
              <div className="field-switch-row">
                <span className="field-label">Heim / Auswärts</span>
                <div className="selector-options compact">
                  <button type="button" className={form.homeAway === "home" ? "active" : ""} onClick={() => chooseHomeAway("home")}>Heim</button>
                  <button type="button" className={form.homeAway === "away" ? "active" : ""} onClick={() => chooseHomeAway("away")}>Auswärts</button>
                </div>
              </div>
            </div>
          )}

          {department === "football" && postType === "matchday" && matchdayDesign === "photo" && (
            <div className="form-section">
              <h3>Anordnung</h3>
              <div>
                <span className="field-label">Datum und Logos am Rand</span>
                <div className="selector-options compact">
                  <button
                    type="button"
                    className={photoMatchdayState.edge === "top" ? "active" : ""}
                    aria-pressed={photoMatchdayState.edge === "top"}
                    onClick={() => updatePhotoMatchdayState("edge", "top")}
                  >
                    Oben
                  </button>
                  <button
                    type="button"
                    className={photoMatchdayState.edge === "bottom" ? "active" : ""}
                    aria-pressed={photoMatchdayState.edge === "bottom"}
                    onClick={() => updatePhotoMatchdayState("edge", "bottom")}
                  >
                    Unten
                  </button>
                </div>
              </div>
              <div className="range-grid">
                <label htmlFor="photo-text-position" aria-label="Höhe des Textblocks">
                  <span className="range-label-row">
                    <span className="field-label">Höhe des Textblocks</span>
                    <output htmlFor="photo-text-position">{photoMatchdayState.textPosition} %</output>
                  </span>
                  <input
                    id="photo-text-position"
                    type="range"
                    min="0"
                    max="100"
                    step="1"
                    value={photoMatchdayState.textPosition}
                    onChange={(event) => updatePhotoMatchdayState("textPosition", Number(event.target.value))}
                  />
                </label>
              </div>
              <p className="helper-text">Der Textblock bleibt vollständig sichtbar, kann bis etwa 60 % der Posthöhe verschoben werden und hält automatisch Abstand zu Datum und Logos.</p>
            </div>
          )}

          {department === "football" && (
            <div className="form-section">
              <h3>Bilder</h3>
              <div className="upload-grid">
                <OpponentLogoPicker
                  key={selectedOpponentEntry?.id ?? (assets.opponentLogo ? "custom" : "none")}
                  entries={OPPONENT_CATALOG}
                  selectedEntry={selectedOpponentEntry}
                  image={assets.opponentLogo?.positive ?? null}
                  opponentName={form.opponentName}
                  onOpponentNameChange={(value) => updateForm("opponentName", value)}
                  onSelect={(entry) => void chooseOpponent(entry)}
                  onUpload={loadOpponentUpload}
                  onClear={clearOpponentLogo}
                />
                {(postType === "result" || (postType === "matchday" && matchdayDesign === "photo")) && (
                  <UploadField
                    id="background-image"
                    label="Hintergrundbild"
                    hasImage={Boolean(assets.backgroundImage)}
                    onChange={loadBackgroundUpload}
                    onEdit={editBackgroundImage}
                    onRemove={removeBackgroundImage}
                  />
                )}
              </div>
              <p className="helper-text">Wähle ein vorhandenes Gegnerlogo oder lade ein eigenes hoch. Den Gegnernamen kannst du direkt darunter anpassen. {(postType === "result" || (postType === "matchday" && matchdayDesign === "photo")) ? "Das Hintergrundbild kannst du lokal zuschneiden und filtern." : ""} Eigene Bilder bleiben in diesem Browser-Tab gespeichert.</p>
            </div>
          )}

          {department === "football" && postType === "matchday" && matchdayDesign === "classic" && (
            <div className="form-section">
              <h3>Spielinformationen</h3>
              <div className="field-grid">
                <label>
                  <span className="field-label">Liga / Überschrift</span>
                  <input value={form.competition} maxLength={45} onChange={(event) => updateForm("competition", event.target.value)} />
                </label>
                <label>
                  <span className="field-label">Region / Untere Zeile</span>
                  <input value={form.competitionRegion} maxLength={45} onChange={(event) => updateForm("competitionRegion", event.target.value)} />
                </label>
                <label>
                  <span className="field-label">Spieltag / Obere Zeile</span>
                  <input value={form.round} maxLength={29} onChange={(event) => updateForm("round", event.target.value)} />
                </label>
              </div>
              <div className="field-block">
                <span className="field-label">Darstellung Datum / Uhrzeit</span>
                <div className="selector-options compact three-options">
                  <button type="button" className={form.dateDisplay === "date-time" ? "active" : ""} onClick={() => updateForm("dateDisplay", "date-time")}>Datum + Uhrzeit</button>
                  <button type="button" className={form.dateDisplay === "day-date" ? "active" : ""} onClick={() => updateForm("dateDisplay", "day-date")}>Tag + Datum</button>
                  <button type="button" className={form.dateDisplay === "custom" ? "active" : ""} onClick={() => updateForm("dateDisplay", "custom")}>Eigene</button>
                </div>
              </div>
              {form.dateDisplay === "custom" && (
                <div className="field-grid field-block">
                  <label>
                    <span className="field-label">Oberzeile</span>
                    <input value={form.customDateUpperLine} maxLength={45} placeholder="Eigene Oberzeile" onChange={(event) => updateForm("customDateUpperLine", event.target.value)} />
                  </label>
                  <label>
                    <span className="field-label">Große Zeile</span>
                    <input value={form.customDateLargeLine} maxLength={32} placeholder="Eigene große Zeile" onChange={(event) => updateForm("customDateLargeLine", event.target.value)} />
                  </label>
                </div>
              )}
              {form.dateDisplay !== "custom" && (
                <div className="field-grid field-block date-time-fields">
                  <label>
                    <span className="field-label">Datum</span>
                    <input type="date" value={form.date} onChange={(event) => updateForm("date", event.target.value)} />
                  </label>
                  <label>
                    <span className="field-label">Anstoß</span>
                    <input type="time" value={form.time} onChange={(event) => updateForm("time", event.target.value)} />
                  </label>
                </div>
              )}
              <div className="field-grid field-block">
                <label>
                  <span className="field-label">Spielstätte</span>
                  <input value={form.venue} maxLength={55} onChange={(event) => updateForm("venue", event.target.value)} />
                </label>
                <label>
                  <span className="field-label">Adresse</span>
                  <input value={form.venueAddress} maxLength={65} onChange={(event) => updateForm("venueAddress", event.target.value)} />
                </label>
              </div>
            </div>
          )}

          {department === "football" && postType === "matchday" && matchdayDesign === "photo" && (
            <div className="form-section">
              <h3>Spielinformationen</h3>
              <div className="field-grid">
                <label>
                  <span className="field-label">Datum</span>
                  <input type="date" value={form.date} onChange={(event) => updateForm("date", event.target.value)} />
                </label>
                <label>
                  <span className="field-label">Anstoß</span>
                  <input type="time" value={form.time} onChange={(event) => updateForm("time", event.target.value)} />
                </label>
                <label>
                  <span className="field-label">Ort</span>
                  <input value={form.venue} maxLength={55} onChange={(event) => updateForm("venue", event.target.value)} />
                </label>
              </div>
            </div>
          )}

          {department === "football" && postType === "result" && (
            <div className="form-section">
              <h3>Ergebnis</h3>
              <div className="score-grid">
                <label>
                  <span className="field-label">Tore {form.clubName}</span>
                  <input inputMode="numeric" value={form.clubScore} maxLength={2} onChange={(event) => updateForm("clubScore", event.target.value.replace(/\D/g, ""))} />
                </label>
                <span aria-hidden="true">:</span>
                <label>
                  <span className="field-label">Tore Gegner</span>
                  <input inputMode="numeric" value={form.opponentScore} maxLength={2} onChange={(event) => updateForm("opponentScore", event.target.value.replace(/\D/g, ""))} />
                </label>
              </div>
            </div>
          )}

          {department === "football" && postType === "result" && (
            <div className="form-section">
              <h3>Texte</h3>
              <label className="field-block no-top-margin">
                <span className="field-label">Untere Zeile (optional)</span>
                <input value={form.footer} maxLength={40} placeholder="z. B. DERBYSIEGER" onChange={(event) => updateForm("footer", event.target.value)} />
              </label>
            </div>
          )}

          {department === "general" && formatKey === "post" && (
            <div className="form-section">
              <h3>Seiten</h3>
              <div className="field-switch-row">
                <span className="field-label">Umfang des Posts</span>
                <div className="selector-options compact" role="group" aria-label="Umfang des Posts">
                  <button type="button" className={renderedAnnouncementPageCount === 1 ? "active" : ""} aria-pressed={renderedAnnouncementPageCount === 1} onClick={() => chooseAnnouncementPageCount(1)}>1 Seite</button>
                  <button type="button" className={renderedAnnouncementPageCount === 2 ? "active" : ""} aria-pressed={renderedAnnouncementPageCount === 2} onClick={() => chooseAnnouncementPageCount(2)}>2 Seiten</button>
                </div>
              </div>
            </div>
          )}

          {department === "general" && (
            <div className="form-section">
              {isTwoPageAnnouncement && (
                <AnnouncementPageControl
                  page={announcementPage}
                  onChange={setAnnouncementPage}
                  className="selector-options compact announcement-edit-page-control"
                  label="Seite zum Bearbeiten auswählen"
                  firstPageLabel="Titelseite"
                />
              )}
              <h3>{isAnnouncementFlyer ? "Flyer" : isEditingAnnouncementSecondPage ? "Seite 2" : "Titelseite"}</h3>
              <div hidden={isEditingAnnouncementSecondPage}>
                {isPhotoAnnouncement && (
                  <div className="field-block no-top-margin">
                    <UploadField
                      id="announcement-photo"
                      label="Titelbild"
                      hasImage={Boolean(announcementForm.image)}
                      onChange={loadAnnouncementImage}
                      onEdit={editAnnouncementImage}
                      onRemove={() => {
                        announcementImageRequestRef.current += 1;
                        setAnnouncementImage(null);
                      }}
                    />
                  </div>
                )}
                <label className="field-block no-top-margin">
                  <span className="field-label">Titel</span>
                  <textarea className="textarea-title" value={announcementForm.title} maxLength={180} rows={3} placeholder={ANNOUNCEMENT_PLACEHOLDERS.title} onChange={(event) => updateAnnouncementForm("title", event.target.value)} />
                </label>
                {isAnnouncementFlyer ? (
                  <>
                    <div className="field-block field-switch-row">
                      <span className="field-label">Textlayout</span>
                      <div className="selector-options compact" role="group" aria-label="Textlayout des Flyers">
                        {([1, 2] as const).map((columns) => (
                          <button key={columns} type="button" className={announcementForm.flyer.columns === columns ? "active" : ""} aria-pressed={announcementForm.flyer.columns === columns} onClick={() => chooseAnnouncementFlyerColumns(columns)}>
                            {columns === 1 ? "Einspaltig" : "Zweispaltig"}
                          </button>
                        ))}
                      </div>
                    </div>
                    <Suspense fallback={<p className="helper-text" role="status">Texteditor wird geladen …</p>}>
                      {announcementForm.flyer.columns === 1 ? (
                        <AnnouncementTextEditor
                          key="single"
                          value={flyerText}
                          onChange={(value) => updateAnnouncementFlyerText("singleText", value)}
                          label="Flyertext"
                          placeholder="Text für den Flyer"
                        />
                      ) : (
                        <div className="announcement-flyer-columns">
                          <AnnouncementTextEditor
                            value={announcementForm.flyer.left}
                            onChange={(value) => updateAnnouncementFlyerText("left", value)}
                            label="Linke Spalte"
                            placeholder="Text eingeben"
                          />
                          <AnnouncementTextEditor
                            value={announcementForm.flyer.right}
                            onChange={(value) => updateAnnouncementFlyerText("right", value)}
                            label="Rechte Spalte"
                            placeholder="Text eingeben"
                          />
                        </div>
                      )}
                    </Suspense>
                    {announcementCoverOverflow && (
                      <div className="announcement-flyer-overflow">
                        <p className="input-warning" role="status">Der Text passt nicht vollständig auf den Flyer. Kürze ihn oder wechsle zum Karussell.</p>
                        <button className="primary-button" type="button" onClick={() => chooseAnnouncementPageCount(2)}>Zum Karussell wechseln</button>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <label className="field-block">
                      <span className="field-label">Untere Zeile bold</span>
                      <input value={announcementForm.subtitleBold} maxLength={80} placeholder={ANNOUNCEMENT_FIELD_PLACEHOLDERS.subtitleBold} onChange={(event) => updateAnnouncementForm("subtitleBold", event.target.value)} />
                    </label>
                    <label className="field-block">
                      <span className="field-label">Untere Zeile light</span>
                      <textarea value={announcementForm.subtitleLight} maxLength={180} rows={3} placeholder={ANNOUNCEMENT_FIELD_PLACEHOLDERS.subtitleLight} onChange={(event) => updateAnnouncementForm("subtitleLight", event.target.value)} />
                    </label>
                    {isPhotoAnnouncement && announcementCoverOverflow ? (
                      <p className="input-warning" role="status">Der Text passt nicht vollständig auf die Titelseite. Kürze ihn vor dem Export.</p>
                    ) : (
                      <p className="helper-text">
                        {isPhotoAnnouncement
                          ? "Die Textfläche passt sich an den Titel und die ausgefüllten Unterzeilen an."
                          : "Titel und leichte Unterzeile umbrechen automatisch; manuelle Zeilenumbrüche werden übernommen. Das SVB-Logo wird aus den vorhandenen Vereinsdateien eingesetzt."}
                      </p>
                    )}
                  </>
                )}
              </div>
              {isTwoPageAnnouncement && (
                <div hidden={!isEditingAnnouncementSecondPage}>
                  <label className="field-block no-top-margin">
                    <span className="field-label">Headline</span>
                    <textarea value={announcementForm.secondHeadline} maxLength={120} rows={2} placeholder={ANNOUNCEMENT_PLACEHOLDERS.secondHeadline} onChange={(event) => updateAnnouncementForm("secondHeadline", event.target.value)} />
                  </label>
                  <Suspense fallback={<p className="helper-text" role="status">Texteditor wird geladen …</p>}>
                    <AnnouncementTextEditor
                      value={announcementForm.body}
                      onChange={(value) => updateAnnouncementForm("body", value)}
                    />
                  </Suspense>
                  <label className="field-block">
                    <span className="field-label">Disclaimer</span>
                    <textarea value={announcementForm.disclaimer} maxLength={240} rows={2} onChange={(event) => updateAnnouncementForm("disclaimer", event.target.value)} />
                  </label>
                  {announcementBodyOverflow && (
                    <p className="input-warning" role="status">Der Text passt nicht vollständig auf Seite 2. Kürze ihn oder verwende für längere Passagen das Format Normal.</p>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
      {announcementImageEditor && (
        <ImageEditorDialog
          initialImage={announcementImageEditor.image}
          formatKey="post"
          format={{ width: FORMATS.post.width, height: announcementImageEditor.height, label: "Titelbild", short: isAnnouncementFlyer ? "Flyer" : "Seite 1" }}
          onApply={(image) => {
            announcementImageRequestRef.current += 1;
            setAnnouncementImage(image);
            setAnnouncementImageEditor(null);
          }}
          onCancel={() => setAnnouncementImageEditor(null)}
        />
      )}
      {backgroundEditorImage && (
        <ImageEditorDialog
          initialImage={backgroundEditorImage}
          formatKey={formatKey}
          format={selectedFormat}
          renderPreview={(canvas, image) => {
            const renderedPost = document.createElement("canvas");
            renderGraphic(
              renderedPost,
              formatKey,
              postType,
              form,
              { ...assets, backgroundImage: image },
              teamDesign,
              matchdayDesign,
              photoMatchdayState,
              department,
              announcementForm,
              announcementPage,
              renderedAnnouncementPageCount,
            );
            const context = canvas.getContext("2d", { colorSpace: "srgb" });
            if (!context) return;
            context.clearRect(0, 0, canvas.width, canvas.height);
            context.drawImage(renderedPost, 0, 0, canvas.width, canvas.height);
          }}
          onApply={applyBackgroundImage}
          onCancel={() => setBackgroundEditorImage(null)}
        />
      )}
    </main>
  );
}
