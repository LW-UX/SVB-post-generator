import { getClubByLogoId } from "./club-database";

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

export function createSearchVariants(value: string) {
  const normalized = value.normalize("NFC").toLocaleLowerCase("de").trim();
  return Array.from(new Set([
    normalized,
    basicSearchValue(normalized),
    germanTransliteration(normalized),
  ]));
}

export function getOpponentLogoIdentity(fileName: string) {
  const name = fileName.normalize("NFC").replace(/\.png$/i, "");
  const id = germanTransliteration(basicSearchValue(name))
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const club = getClubByLogoId(id);
  return { id, name, displayName: club?.name ?? name, clubId: club?.id };
}
