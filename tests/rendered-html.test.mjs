import assert from "node:assert/strict";
import { access, readFile, readdir } from "node:fs/promises";
import test from "node:test";

test("builds a complete, readable GitHub Pages bundle", async () => {
  const html = await readFile(new URL("../pages-dist/index.html", import.meta.url), "utf8");
  const wordmarkSvg = await readFile(new URL("../public/assets/matchday-wordmark.svg", import.meta.url), "utf8");
  const assets = await readdir(new URL("../pages-dist/assets", import.meta.url));
  const cssFile = assets.find((file) => /^index-.+\.css$/.test(file));

  assert.match(html, /<title>SVB Social Media Studio<\/title>/i);
  assert.match(html, /assets\/svb-logo-blau-1906\.svg/);
  assert.match(html, /assets\/index-.+\.js/);
  assert.match(html, /assets\/index-.+\.css/);
  assert.ok(cssFile, "Der Build muss eine CSS-Datei enthalten.");
  assert.ok(assets.some((file) => /^Inter-Variable-.+\.ttf$/.test(file)));
  assert.ok(assets.some((file) => /^Gambetta-Variable-.+\.ttf$/.test(file)));
  assert.ok(assets.some((file) => /^CormorantGaramond-Light-.+\.ttf$/.test(file)));
  assert.ok(assets.some((file) => /^SVB-Urkunden-2026-blanko-.+\.pdf$/.test(file)));

  for (const logo of ["blau", "farbe", "weiss"]) {
    const svg = await readFile(new URL(`../pages-dist/assets/svb-logo-${logo}-1906.svg`, import.meta.url), "utf8");
    const root = svg.match(/<svg\b[^>]*>/)?.[0] ?? "";
    // Firefox needs explicit intrinsic dimensions when drawing these SVGs to Canvas.
    assert.match(root, /\bwidth="2583\.26"/, `${logo}: SVG width`);
    assert.match(root, /\bheight="3249\.74"/, `${logo}: SVG height`);
    assert.match(root, /\bviewBox="0 0 2583\.26 3249\.74"/, `${logo}: SVG viewBox`);
  }
  await access(new URL("../pages-dist/assets/matchday-wordmark.svg", import.meta.url));
  assert.match(wordmarkSvg, /id="matchday-shadow"/);
  assert.match(wordmarkSvg, /stdDeviation="8\.5"/);
  assert.match(wordmarkSvg, /dy="7\.981"/);
  assert.match(wordmarkSvg, /flood-opacity="0\.75"/);

  const builtCss = await readFile(new URL(`../pages-dist/assets/${cssFile}`, import.meta.url), "utf8");
  assert.ok(builtCss.split("\n").length > 500, "Die Build-CSS soll lesbar formatiert bleiben.");
  assert.doesNotMatch(builtCss, /tailwindcss/i);
});

test("keeps the approved opponent logo variants on matching canvases", async () => {
  const directory = new URL("../src/assets/opponents/", import.meta.url);
  const clubs = [
    "ASV Hiltenfingen",
    "BSC Heretsried",
    "CSC Batzenhofen",
    "DJK Gebenhofen",
    "DJK Göggingen",
    "ESV Augsburg",
    "FC Hellas",
    "FC Horgau",
    "FC Kleinaitingen",
    "FK Srbija",
    "FSV Großaitingen",
    "FSV Inningen",
    "FSV Wehringen",
    "KSV BiH Augsburg",
    "KSV Trenk",
    "Polizei SV",
    "SSV Bobingen",
    "SSV Margertshausen",
    "SSV Obermeitingen",
    "SV Gessertshausen",
    "SV Hurlach",
    "SV Mering",
    "SV Schwabegg",
    "SV Untermeitingen",
    "SpVgg Deuringen",
    "SpVgg Lagerlechfeld",
    "SpVgg Langenneufnach",
    "SpVgg Langerringen",
    "TSG Stadtbergen",
    "TSV Bobingen",
    "TSV Dasing",
    "TSV Fischach",
    "TSV Göggingen",
    "TSV Haunstetten",
    "TSV Herbertshofen",
    "TSV Klosterlechfeld",
    "TSV Königsbrunn",
    "TSV Kriegshaber",
    "TSV Leitershofen",
    "TSV Meitingen",
    "TSV Pfersee",
    "TSV Schwabmünchen",
    "TSV Steppach",
    "TSV Straßberg",
    "TSV Walkertshofen",
    "Türk SV Bobingen",
    "Türkspor Augsburg",
    "VFL Kaufering",
    "VFL Westendorf",
  ];
  for (const club of clubs) {
    const file = encodeURIComponent(`${club}.png`);
    const [positive, negative] = await Promise.all([
      readFile(new URL(file, directory)),
      readFile(new URL(`negative/${file}`, directory)),
    ]);

    // The PNG header stores the canvas width and height in the IHDR data.
    assert.equal(negative.readUInt32BE(16), positive.readUInt32BE(16), `${club}: Breite`);
    assert.equal(negative.readUInt32BE(20), positive.readUInt32BE(20), `${club}: Höhe`);
  }

  const [svbBlue, svbWhite] = await Promise.all(["blau", "weiss"].map((color) =>
    readFile(new URL(`../public/assets/svb-logo-${color}-1906.svg`, import.meta.url), "utf8"),
  ));
  const viewBox = /<svg\b[^>]*\bviewBox="([^"]+)"/;
  assert.match(svbBlue, viewBox);
  assert.match(svbWhite, viewBox);
  assert.equal(svbBlue.match(viewBox)[1], svbWhite.match(viewBox)[1], "SV Bergheim: viewBox");
});

test("publishes the style guide with accessible examples and both original logo variants", async () => {
  const build = new URL("../pages-dist/", import.meta.url);
  const guide = await readFile(new URL("style-kit.html", build), "utf8");
  assert.match(guide, /<h1>SVB Style Kit<\/h1>/);
  assert.doesNotMatch(guide, /OPPONENT_LOGOS|\/src\/assets\//);
  for (const [, href] of guide.matchAll(/href="([^"]+)"/g)) {
    await access(new URL(href, build));
  }

  const opponentSources = new URL("../src/assets/opponents/", import.meta.url);
  const sourceNames = (await readdir(opponentSources))
    .filter((name) => name.endsWith(".png") && name !== "SV Bergheim.png");
  const rows = [...guide.matchAll(/<tr><th scope="row">.+?<\/th><td><a href="([^"]+)">Blau \(PNG\)<\/a><\/td><td><a href="([^"]+)">Weiß \(PNG\)<\/a>/g)];
  assert.equal(rows.length, sourceNames.length);
  const example = rows.find(([, blueLink]) => decodeURIComponent(blueLink).includes("TSV Schwabmünchen-"));
  assert.ok(example, "TSV Schwabmünchen muss im Style Kit verlinkt sein.");
  const [, blue, white] = example;
  for (const [link, prefix] of [[blue, ""], [white, "negative/"]]) {
    assert.deepEqual(
      await readFile(new URL(link, build)),
      await readFile(new URL(`${prefix}${encodeURIComponent("TSV Schwabmünchen.png")}`, opponentSources)),
    );
  }
});

test("keeps uploads local and supports every requested format", async () => {
  const [page, editor, editorDialog, styles, readme, packageJson, workflow, viteConfig, opponentFiles, draftStorage] = await Promise.all([
    readFile(new URL("../src/App.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/image-editor.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/ImageEditorDialog.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/styles.css", import.meta.url), "utf8"),
    readFile(new URL("../README.md", import.meta.url), "utf8"),
    readFile(new URL("../package.json", import.meta.url), "utf8"),
    readFile(new URL("../.github/workflows/deploy-pages.yml", import.meta.url), "utf8"),
    readFile(new URL("../vite.config.ts", import.meta.url), "utf8"),
    readdir(new URL("../src/assets/opponents", import.meta.url)),
    readFile(new URL("../src/session-draft.ts", import.meta.url), "utf8"),
  ]);

  const normalizedOpponentFiles = opponentFiles.map((file) => file.normalize("NFC"));
  assert.ok(opponentFiles.length >= 24, "Der Gegnerkatalog soll mindestens die erste Sammlung enthalten.");
  assert.ok(normalizedOpponentFiles.includes("TSV Göggingen.png"));
  assert.ok(normalizedOpponentFiles.includes("TSV Schwabmünchen.png"));
  assert.ok(normalizedOpponentFiles.includes("Türk SV Bobingen.png"));

  assert.match(page, /post:\s*\{[^}]*1080[^}]*1350[^}]*exportScale:\s*2/s);
  assert.match(page, /story:\s*\{[^}]*1080[^}]*1920[^}]*exportScale:\s*2/s);
  assert.match(page, /landscape:\s*\{[^}]*1500[^}]*1000[^}]*exportScale:\s*1/s);
  assert.match(page, /widescreen:\s*\{[^}]*1920[^}]*1080[^}]*exportScale:\s*1/s);
  assert.match(page, /type="file"/);
  assert.match(page, /loadEditableBackground/);
  assert.match(page, /Bild bearbeiten/);
  assert.match(page, /drawEditableBackground/);
  assert.doesNotMatch(editorDialog, /image-editor-tabs|role="tablist"/);
  assert.match(editorDialog, /htmlFor="background-zoom">Zoom/);
  assert.match(editorDialog, /role="radiogroup" aria-label="Bildfilter"/);
  assert.match(editorDialog, /htmlFor="filter-strength">Filterstärke/);
  assert.match(editorDialog, /label: "Retro"/);
  assert.match(editorDialog, /label: "Vignette"/);
  assert.match(editorDialog, /renderPreview\?: \(canvas: HTMLCanvasElement, image: EditableBackgroundImage\) => void/);
  assert.match(editorDialog, /renderPreview\(canvas, draft\)/);
  assert.match(editorDialog, /defaultValue|DEFAULT_FILTER_STRENGTH|85 %/);
  assert.match(editor, /FILTER_LUT_SIZE = 17/);
  assert.match(editor, /MAX_BACKGROUND_EDGE = 4096/);
  assert.match(editor, /return clamp\(strength, 0, 100\) \/ 100 \* 1\.1/);
  assert.match(editor, /progress \* progress \* \(3 - \(2 \* progress\)\)/);
  assert.match(editor, /requestAnimationFrame|renderCache/);
  assert.match(page, /type Department = "football" \| "general" \| "certificate"/);
  assert.match(page, /type AnnouncementPageCount = 1 \| 2/);
  assert.match(page, /useState<Department>\(draft\?\.department \?\? "football"\)/);
  assert.match(page, /useState<AnnouncementPageCount>\(draft\?\.announcementPageCount \?\? 2\)/);
  assert.match(page, /const INITIAL_ANNOUNCEMENT_FORM:[\s\S]*?title:\s*""[\s\S]*?subtitleBold:\s*""[\s\S]*?subtitleLight:\s*""[\s\S]*?secondHeadline:\s*""[\s\S]*?body:\s*""[\s\S]*?disclaimer:\s*""/);
  assert.match(page, /const ANNOUNCEMENT_PLACEHOLDERS = \{[\s\S]*?title:\s*"Überschrift"[\s\S]*?subtitleBold:\s*"Untere Zeile Bold"[\s\S]*?subtitleLight:\s*"Untere Zeile Light"[\s\S]*?secondHeadline:\s*"Überschrift"/);
  assert.match(page, /const ANNOUNCEMENT_FIELD_PLACEHOLDERS = \{[\s\S]*?subtitleBold:\s*"z\.B\.: Datum"[\s\S]*?subtitleLight:\s*"z\.B\.: Ort"/);
  assert.match(page, /placeholder=\{ANNOUNCEMENT_FIELD_PLACEHOLDERS\.subtitleBold\}/);
  assert.match(page, /placeholder=\{ANNOUNCEMENT_FIELD_PLACEHOLDERS\.subtitleLight\}/);
  assert.match(page, /wrapCanvasText\(context, plain \|\| ANNOUNCEMENT_PLACEHOLDERS\.body, maxWidth\)/);
  assert.match(page, /if \(form\.disclaimer\.trim\(\)\)/);
  assert.match(page, />Fußball</);
  assert.match(page, />Allgemein</);
  assert.match(page, />Urkunde</);
  assert.match(page, /<DownloadButton label="PDF" onClick=\{downloadCertificate\} \/>/);
  assert.ok(page.indexOf(">Allgemein</") < page.indexOf(">Fußball</"));
  assert.ok(
    page.indexOf('className="department-card"') <
      page.indexOf("className={`selector-card selector-card-${department}`}"),
  );
  assert.match(page, />Ankündigung</);
  assert.match(page, />Spieltagsankündigung</);
  assert.match(page, />Ergebnismeldung</);
  assert.match(page, /Instagram Story/);
  assert.match(page, /16:9 Querformat/);
  assert.match(page, />1 Seite</);
  assert.match(page, />2 Seiten</);
  assert.match(page, /Vorschauseite auswählen/);
  assert.match(page, /Ankündigung bearbeiten/);
  assert.match(page, /Untere Zeile bold/);
  assert.match(page, /Untere Zeile light/);
  assert.match(page, /Fließtext/);
  assert.match(page, /Disclaimer/);
  assert.match(page, /SV Bergheim II/);
  assert.match(page, /second:\s*\{[\s\S]*?competition:\s*"A-Klasse"[\s\S]*?competitionRegion:\s*"Augsburg Mitte"/);
  assert.match(page, /competitionRegion: TEAM_DESIGNS\[design\]\.competitionRegion/);
  assert.match(page, /competitionRegion: TEAM_DESIGNS\[teamDesign\]\.competitionRegion/);
  assert.match(page, /chooseTeamDesign/);
  assert.match(page, /svb-logo-weiss-1906\.svg/);
  assert.match(page, /svb-logo-blau-1906\.svg/);
  assert.match(page, /#003076/);
  assert.match(page, /#14589e/);
  assert.match(page, /const MATCHDAY_ANGLE_DEGREES = 52/);
  assert.match(page, /Math\.tan\(\(MATCHDAY_ANGLE_DEGREES \* Math\.PI\) \/ 180\)/);
  assert.match(page, /landscape:\s*\{\s*cornerTopX:\s*0\.21/s);
  assert.match(page, /widescreen:\s*\{[^}]*bottomCornerStartX:\s*0\.834375[^}]*bottomCornerRightY:\s*0\.621778/s);
  assert.match(page, /function renderMatchdayGraphic\(/);
  assert.match(page, /function renderAnnouncementGraphic\(/);
  assert.match(page, /function drawAnnouncementTitleSlide\(/);
  assert.match(page, /function drawAnnouncementSecondSlide\(/);
  assert.match(page, /function wrapCanvasText\(/);
  assert.match(page, /const ANNOUNCEMENT_BODY_SIZE = 32;/);
  assert.match(page, /const ANNOUNCEMENT_MIN_CAROUSEL_BODY_SIZE = 24;/);
  assert.match(page, /for \(let size = ANNOUNCEMENT_BODY_SIZE; size > ANNOUNCEMENT_MIN_CAROUSEL_BODY_SIZE; size -= 1\)/);
  assert.match(page, /return layoutAtSize\(ANNOUNCEMENT_MIN_CAROUSEL_BODY_SIZE\);/);
  assert.match(page, /canvas\.width = format\.width \* scale/);
  assert.match(page, /context\.translate\(-\(renderedPage - 1\) \* format\.width, 0\)/);
  assert.match(page, /formatKey === "post"[\s\S]*?requestedPageCount[\s\S]*?: 1/s);
  assert.match(page, /context\.moveTo\(totalWidth, height \* 0\.73\)/);
  assert.match(page, /pageCount === 2[\s\S]*?drawAnnouncementSecondSlide/s);
  assert.match(page, /const logoDividerOffsetX = \(2040\.45 \/ 2583\.26 - 0\.5\) \* logoWidth/);
  assert.match(page, /const logoDividerOffsetY = \(164\.95 \/ 3249\.74 - 0\.5\) \* logoHeight/);
  assert.match(page, /const logoY = logoDividerY - logoDividerOffsetY/);
  assert.doesNotMatch(
    page,
    /function drawAnnouncementSecondSlide\([\s\S]*?shadowColor = "rgba\(0, 0, 0, 0\.22\)"[\s\S]*?function renderAnnouncementGraphic\(/s,
  );
  assert.match(page, /type DateDisplay = "date-time" \| "day-date" \| "custom"/);
  assert.match(page, /type MatchdayDesign = "classic" \| "photo"/);
  assert.match(page, /type PhotoEdge = "top" \| "bottom"/);
  assert.match(page, /function renderPhotoMatchdayGraphic\(/);
  assert.match(page, /renderPhotoMatchdayGraphic\(context, formatKey, form, assets, photoMatchdayState\)/);
  assert.match(page, /context\.font = '400 27px Inter, Arial, Helvetica, sans-serif'/);
  assert.match(page, /shadowColor = "rgba\(0, 0, 0, 0\.9\)"/);
  assert.match(page, /shadowOffsetX = 0/);
  assert.match(page, /shadowOffsetY = 3/);
  assert.match(page, /shadowBlur = 10/);
  assert.match(page, /renderPreview=\{\(canvas, image\) =>/);
  assert.match(page, /matchdayDesign === "photo"/);
  assert.match(page, /const separator = form\.homeAway === "home" \? "vs\." : "@"/);
  assert.match(page, /photoState\.edge === "top"/);
  assert.match(page, /\? \{ start: 540, end: 955 \}/);
  assert.match(page, /: \{ start: 115, end: 530 \}/);
  assert.match(page, /const storySafeInset = height \* 0\.1/);
  assert.match(page, /height - storySafeInset - edgeBlockHeight/);
  assert.match(page, /drawEditableBackground\(context, assets\.backgroundImage, formatKey, width, height\)/);
  assert.match(page, /const edgeLogoY = dateTop \+ 52\.5/);
  assert.match(page, /const dateDayX = isStory \? wordmarkLeft : 51/);
  assert.match(page, /const rightLogoX = isStory \? wordmarkRight - \(81 \/ 2\) : 995/);
  assert.match(page, /rightLogoX, edgeLogoY, 81, 105/);
  assert.match(page, /textTop \+ 32/);
  assert.match(page, /const wordmarkCenterOffset = 171/);
  assert.match(page, /const venueOpticalOffset = 30/);
  assert.match(page, /\+ \(renderedWordmarkHeight \/ 2\)[\s\S]*?\+ venueOpticalOffset/);
  assert.match(page, /wordmarkBottom - venueMetrics\.actualBoundingBoxDescent/);
  assert.match(page, /textPosition:\s*50/);
  assert.match(page, /preset: "vignette"/);
  assert.match(page, />\s*Klassisch\s*</);
  assert.match(page, />\s*Matchday\s*</);
  assert.match(page, /\? \["post", "story"\]/);
  assert.match(page, />\s*Oben\s*</);
  assert.match(page, />\s*Unten\s*</);
  assert.match(page, /Höhe des Textblocks/);
  assert.ok(
    page.indexOf("<h3>Spielort</h3>") < page.indexOf("<h3>Anordnung</h3>"),
    "Die Matchday-Anordnung soll direkt nach der Spielort-Auswahl stehen.",
  );
  assert.ok(
    page.indexOf("<h3>Anordnung</h3>") < page.indexOf("<h3>Bilder</h3>"),
    "Die Matchday-Anordnung soll vor der Bilder-Sektion stehen.",
  );
  assert.match(page, /Gambetta Variable/);
  assert.match(page, /matchday-wordmark\.svg/);
  assert.match(page, /opponent-name-field/);
  assert.match(page, /onOpponentNameChange/);
  assert.match(page, /dateDisplay: "date-time"/);
  assert.match(page, /Datum \+ Uhrzeit/);
  assert.match(page, /Tag \+ Datum/);
  assert.match(page, />Eigene<\/button>/);
  assert.match(page, /form\.dateDisplay === "day-date"/);
  assert.match(page, /form\.dateDisplay === "custom"/);
  assert.match(page, /customDateUpperLine/);
  assert.match(page, /customDateLargeLine/);
  assert.match(page, />Oberzeile<\/span>/);
  assert.match(page, />Große Zeile<\/span>/);
  assert.ok(
    page.indexOf("Darstellung Datum / Uhrzeit") < page.indexOf('<span className="field-label">Datum</span>'),
    "Datum und Anstoß sollen unterhalb der Darstellungs-Auswahl stehen.",
  );
  assert.match(page, /form\.dateDisplay !== "custom" && \([\s\S]*?className="field-grid field-block date-time-fields"[\s\S]*?>Datum<\/span>[\s\S]*?>Anstoß<\/span>/);
  assert.match(styles, /\.date-time-fields\s*\{[^}]*display:\s*grid[^}]*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/s);
  assert.match(styles, /@media \(max-width: 560px\)[\s\S]*?\.date-time-fields\s*\{[^}]*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/s);
  assert.match(page, /venue: "Mößmann Sportanlage Hauptfeld"/);
  assert.match(page, /venueAddress: "Am Langen Berg 5, 86199 Augsburg"/);
  assert.match(page, /findFixture/);
  assert.match(page, /getOpponentLogoIdentity\(fileName\)/);
  assert.match(page, /getFixtureEditableValues/);
  assert.match(page, /useState<FixtureOverrides>\(draft\?\.fixtureOverrides \?\? \{\}\)/);
  assert.match(page, /setFixtureOverrides\(\{\}\)/);
  assert.match(page, /if \(!downloadStatus\) return;[\s\S]*?window\.setTimeout\([\s\S]*?setDownloadStatus\(""\);[\s\S]*?4000\)[\s\S]*?window\.clearTimeout\(timeoutId\)/);
  assert.match(page, /chooseHomeAway/);
  assert.match(page, /findFixture\(teamDesign, selectedOpponentEntry\.clubId, homeAway\)/);
  assert.match(page, /findFixture\(design, selectedOpponentEntry\.clubId, form\.homeAway\)/);
  assert.match(page, /Liga \/ Überschrift/);
  assert.match(page, /formatKey === "widescreen" \? 0\.38 : 0\.72/);
  assert.match(page, /Spieltag \/ Obere Zeile/);
  assert.match(page, /value=\{form\.round\} maxLength=\{29\}/);
  assert.match(page, /function formatRound\(value: string\)[\s\S]*?const trimmed = value\.trim\(\);[\s\S]*?return trimmed\.toUpperCase\(\);/);
  assert.doesNotMatch(page, /trimmed\.toUpperCase\(\) \|\| "SPIELTAG"/);
  assert.match(page, /Region \/ Untere Zeile/);
  assert.doesNotMatch(page, /fallback\.slice\(0, 3\).*drawMatchdayText/s);
  assert.match(page, /competitionRegion/);
  assert.match(page, /venueAddress/);
  assert.match(page, /letterSpacing = "0\.04em"/);
  assert.match(page, /layout\.largeTextSize \?\? 100/);
  assert.match(page, /layout\.smallTextSize \?\? 40/);
  assert.match(page, /700 100px/);
  assert.match(page, /300 40px/);
  assert.match(page, /function drawImageContained\(/);
  assert.match(page, /formatKey === "post" \|\| formatKey === "landscape" \|\| formatKey === "widescreen"/);
  assert.match(page, /postType === "result"[\s\S]*?\? \["post", "landscape", "widescreen"\]/);
  assert.match(page, /const footerY = isWidescreen \? 961 : isLandscape \? 890 : 1215/);
  assert.match(page, /const diagonalTopY = isWidescreen \? 732 : isLandscape \? 680 : 982/);
  assert.match(page, /const clubX = isWidescreen \? 1705 : isLandscape \? 1305 : 857/);
  assert.doesNotMatch(page, /function drawImageContainedWithPadding\(/);
  assert.match(page, /const wordmarkAssetWidth = 975\.516 \* wordmarkScale/);
  assert.match(page, /const wordmarkAssetHeight = 326\.434 \* wordmarkScale/);
  assert.match(page, /context\.shadowColor = "transparent"/);
  assert.match(page, /Math\.min\(maxWidth \/ sourceWidth, maxHeight \/ sourceHeight\)/);
  assert.match(page, /globalCompositeOperation = "source-in"/);
  assert.match(page, /import\.meta\.glob<string>\(/);
  assert.match(page, /\.\/assets\/opponents\/\*\.png/);
  assert.match(page, /createSearchVariants\(effectiveQuery\)/);
  assert.match(page, /function normalizeOpponentLogo\(/);
  assert.match(page, /function estimateOpaqueBackground\(/);
  assert.match(page, /function shouldRemoveLightLogoAreas\(/);
  assert.match(page, /const hasTransparentBackground = transparentPixelRatio >= 0\.05/);
  assert.match(page, /const removeLightLogoAreas = hasTransparentBackground/);
  assert.match(page, /const distanceFromWhite = Math\.max\(/);
  assert.match(page, /if \(pixels\[index \+ 3\] < 128\) return/);
  assert.match(page, /normalize\("NFC"\)/);
  assert.match(page, /role="combobox"/);
  assert.match(page, /role="listbox"/);
  assert.match(page, /Eigenes Logo hochladen/);
  assert.match(page, /opponentName: entry\.name/);
  assert.ok(page.indexOf("<h3>Bilder</h3>") < page.indexOf("<h3>Spielinformationen</h3>"));
  assert.ok(page.indexOf("<h3>Bilder</h3>") < page.indexOf("<h3>Ergebnis</h3>"));
  assert.match(page, /isBrand \? undefined : inkColor/);
  assert.match(page, /URL\.createObjectURL/);
  assert.match(page, /canvas\.toBlob/);
  assert.match(page, /function isFirefoxOnAndroid\(\)/);
  assert.match(page, /application\/x-binary/);
  assert.match(page, /downloadFile\(file\);\s*setDownloadStatus\(`Download für „\$\{file\.name\}“ gestartet\.`\)/);
  assert.match(page, /<DownloadButton\s+label="PNG"\s+disabled=\{isAnnouncementFlyer && \(!fontReady \|\| announcementCoverOverflow\)\}\s+onClick=\{\(\) => downloadPng\(\)\}\s*\/>/);
  assert.match(page, /<DownloadButton label="PNG 1" onClick=\{\(\) => downloadPng\(1\)\} \/>/);
  assert.match(page, /<DownloadButton label="PNG 2" onClick=\{\(\) => downloadPng\(2\)\} \/>/);
  assert.match(styles, /\.preview-downloads\s*\{[^}]*display:\s*flex/s);
  assert.doesNotMatch(page, /createZip|waitForDownloadDialog|navigator\.share/);
  assert.match(page, /`SVB-\$\{announcementFileTitle\(announcementForm\.title\)\}\$\{pagePart\}\.png`/);
  assert.match(readme, /\*\*PNG 1\*\* und \*\*PNG 2\*\*/);
  assert.match(readme, /Gegnerlogos ergänzen/);
  assert.match(readme, /src\/assets\/opponents\//);
  assert.doesNotMatch(page, /downloadAll|Alle 4 speichern|Alle 4 Formate herunterladen/);
  assert.doesNotMatch(page, /Weitere Formate folgen\./);
  assert.doesNotMatch(page, /Dieser Browser kann Bilder nicht direkt an die Fotobibliothek übergeben/);
  assert.doesNotMatch(page, /Gegnerlogo „\$\{entry\.name\}“ wurde ausgewählt/);
  assert.doesNotMatch(styles, /\.format-note\s*\{/);
  assert.doesNotMatch(page, /window\.matchMedia\("\(max-width: 820px\)"\)/);
  assert.match(page, /document\.body\.appendChild\(anchor\)/);
  assert.match(page, /value\.replaceAll\("\."\s*,\s*""\)\.trim\(\)/);
  assert.match(page, /SVB \$\{FORMAT_FILE_NAMES\[key\]\} \$\{team\} \$\{roundFilePart\(form\.round\)\} \$\{venue\}\.png/);
  assert.match(page, /teamDesign === "first" \? "Erste" : "Zweite"/);
  assert.match(page, /homeAway === "home" \? "Heim" : "Auswaerts"/);
  assert.doesNotMatch(page, /className="mobile-download"/);
  assert.match(styles, /--skyblue:\s*#1e73b9/);
  assert.match(styles, /font-family:\s*"Gambetta Variable"/);
  assert.match(styles, /font-weight:\s*300 700/);
  assert.match(styles, /\.selector-options button\.active\s*\{[^}]*background:\s*var\(--skyblue\)/);
  assert.match(styles, /\.selector-options\s*\{[^}]*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/s);
  assert.match(styles, /\.selector-card \.selector-options\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/s);
  assert.match(styles, /@media \(max-width: 820px\)[\s\S]*?\.selector-card \.selector-options\s*\{[^}]*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/s);
  assert.match(styles, /@media \(max-width: 820px\)[\s\S]*?\.selector-card \.selector-options:has\(> button:only-child\)\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/s);
  assert.match(styles, /\.primary-button\s*\{[^}]*border:\s*2px solid var\(--orange\)[^}]*background:\s*transparent[^}]*color:\s*var\(--orange\)/s);
  assert.match(styles, /\.primary-button:enabled:hover,[\s\S]*?\.primary-button:enabled:active\s*\{[^}]*background:\s*var\(--orange\)[^}]*color:\s*white/s);
  assert.match(styles, /\.selector-options button\s*\{[^}]*align-items:\s*center[^}]*padding:\s*4px/s);
  assert.match(styles, /\.selector-options\s*\{[^}]*border-radius:\s*var\(--radius-md\)/s);
  assert.doesNotMatch(styles, /\.selector-options button\s*\{[^}]*min-height:/s);
  assert.match(styles, /\.selector-card-football\s*\{/);
  assert.match(styles, /\.selector-card-general\s*\{/);
  assert.match(styles, /\.department-card \.selector-group\s*\{/);
  assert.match(styles, /\.preview-page-control\s*\{/);
  assert.match(styles, /\.opponent-picker\s*\{/);
  assert.match(styles, /\.opponent-options\s*\{/);
  assert.doesNotMatch(styles, /\.preview-column\s*\{[^}]*position:\s*sticky/s);
  assert.match(styles, /@media \(max-width: 820px\)[\s\S]*?\.preview-column\s*\{[^}]*position:\s*static[^}]*padding:\s*14px/s);
  assert.doesNotMatch(styles, /margin-bottom:\s*36px/);
  assert.match(styles, /\.opponent-option\.active\s*\{/);
  assert.match(styles, /@container opponent-picker \(min-width: 680px\)[\s\S]*?repeat\(2,/);
  assert.match(page, /const columnCount = pickerWidth >= 680 \? 2 : 1/);
  assert.ok(
    page.indexOf('className={`canvas-stage') <
      page.indexOf('className="selector-options compact preview-page-control"'),
  );
  assert.match(styles, /textarea\s*\{[^}]*resize:\s*vertical/s);
  assert.match(styles, /\.canvas-story canvas\s*\{[^}]*width:\s*auto[^}]*height:\s*auto/s);
  assert.doesNotMatch(page, /className="preview-actions"/);
  assert.doesNotMatch(styles, /\.preview-actions\s*\{/);
  assert.match(page, /className="section-kicker preview-kicker"[\s\S]*?<span>Live-Vorschau<\/span>[\s\S]*?\{" \| "\}[\s\S]*?className="preview-export-size"[\s\S]*?Export \$\{selectedFormat\.width \* selectedFormat\.exportScale\}/);
  assert.match(page, /className="primary-button preview-download-button"/);
  assert.ok(
    page.indexOf('className="preview-downloads"') <
      page.indexOf('className={`canvas-stage'),
    "Der Download-Button soll im Kopfbereich vor der Vorschau stehen.",
  );
  assert.match(styles, /@media \(max-width: 820px\)[\s\S]*?\.app-shell\s*\{[^}]*width:\s*100%/);
  assert.match(styles, /@media \(max-width: 820px\)[\s\S]*?\.selector-card\s*\{[^}]*padding:\s*0[^}]*border:\s*0[^}]*box-shadow:\s*none/s);
  assert.match(page, /new ResizeObserver\(reportHeight\)/);
  assert.match(page, /svb-generator-height/);
  assert.match(page, /https:\/\/fussball\.sportverein-bergheim\.de/);
  assert.match(page, /https:\/\/www\.sportverein-bergheim\.de/);
  assert.match(draftStorage, /window\.sessionStorage/);
  assert.doesNotMatch(`${page}\n${editor}\n${draftStorage}`, /localStorage|indexedDB|fetch\(/);
  assert.match(packageJson, /"build:pages"/);
  assert.doesNotMatch(packageJson, /vinext|wrangler|drizzle|tailwind|cloudflare/i);
  assert.match(workflow, /actions\/deploy-pages@v4/);
  assert.match(viteConfig, /base:\s*"\.\/"/);
  assert.match(viteConfig, /cssMinify:\s*false/);

  await access(new URL("../src/assets/Inter-Variable.ttf", import.meta.url));
  await access(new URL("../src/assets/Gambetta-Variable.ttf", import.meta.url));
});
