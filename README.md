# SVB Social Media Post Generator

Browserbasierter Generator für markenkonforme Fußballgrafiken und allgemeine Ankündigungen des SV Bergheim.

## Funktionsumfang

- Spieltagsankündigung und Ergebnismeldung
- übergeordnete Auswahl zwischen Fußball und allgemeinen Vereinsbeiträgen
- allgemeine Ankündigungen mit eigener Titelseite in allen vier Formaten
- A4-Mitgliedsurkunden als PDF mit Name, Vereinsjahren, Singular/Plural und automatischer Formulierung „langjährige Treue“ ab vier Jahren
- ein- oder zweiseitige 4:5-Ankündigungen mit nahtlosem Hintergrund, Seitenvorschau und separatem PNG-Download pro Seite
- frei editierbare Titel-, Unterzeilen-, Headline-, Fließtext- und Disclaimer-Felder
- automatischer Textumbruch und Normaltext mit 32 px im Flyer sowie 24–32 px auf Karussell-Seite 2
- Instagram Post, 4:5 (1080 × 1350; Export 2160 × 2700)
- Instagram Story, 9:16 (1080 × 1920; Export 2160 × 3840)
- Querformat, 3:2 (1500 × 1000; Export 1500 × 1000)
- 16:9-Querformat (1920 × 1080; Export 1920 × 1080)
- Live-Vorschau für Desktop und Mobilgeräte
- fest integrierte weiße und blaue SVB-Vereinslogos
- referenzgetreue Spieltagslayouts mit eigenen Positionen für alle vier Formate
- automatisches Mannschaftsdesign: diagonaler blau-weißer Verlauf für die Erste, Weiß mit blauen Akzenten für die Zweite
- lokal eingebundene variable Inter-Schrift für identische Vorschau und PNG-Ausgabe
- automatisch aus `src/assets/opponents/` erzeugte, durchsuchbare Gegnerlogo-Auswahl
- zentraler, saisonübergreifender Vereinsdatenkatalog mit Logo-Zuordnung, Standardspielstätte und Adresse für 24 Vereine
- fest hinterlegte Spielpläne der 1. und 2. Mannschaft für die Saison 2026/27 mit automatischer Übernahme von Spieltag, Datum, Uhrzeit, Spielstätte und Adresse
- Korrekturen an den vorausgefüllten Spieldaten bleiben im selben Tab erhalten; „Zurücksetzen“ stellt die hinterlegten Werte wieder her
- alternativer lokaler Upload für eigene Gegnerlogos
- Gegnerlogos in SVB-Blau und Weiß mit eigener Weißvariante für jedes Katalogwappen
- lokaler Hintergrundbild-Editor für Ergebnismeldungen mit formatabhängigem Verschieben und Zoomen per Maus, Touch oder Tastatur
- kalibrierte Presets „Retro“ und „Vignette“ mit separat gemerkter Filterstärke; die Standardeinstellung beträgt 85 %
- identische Bildverarbeitung in Live-Vorschau und PNG-Export, einschließlich lokaler Verkleinerung sehr großer Uploads
- PNG-Download der Hochformate in 2× und der Querformate in 1× Auflösung
- lokale Entwürfe mit Eingaben und übernommenen Bildern, die beim Neuladen im selben Browser-Tab erhalten bleiben

## Lokale Entwicklung

Benötigt werden Node.js 22 oder neuer und pnpm.

```bash
pnpm install
pnpm run dev
```

Der lokale Entwicklungsserver wird von Vite gestartet. Einen produktionsnahen
Build mit Vorschau erzeugen diese Befehle:

```bash
pnpm run build
pnpm run start
```

## Projektstruktur

- `src/App.tsx`: Oberfläche, Canvas-Renderer und Exportlogik
- `src/data/clubs.json`: saisonübergreifende Vereins-, Logo- und Spielstättenstammdaten
- `src/club-database.ts`: typisierter Zugriff auf den Vereinsdatenkatalog
- `src/fixtures.ts`: normalisierte Spielplanvorlagen beider Mannschaften
- `src/ImageEditorDialog.tsx`: Zuschneiden, Filterauswahl und Editor-Bedienung
- `src/image-editor.ts`: kalibrierte LUTs, Filter-, Crop- und Hintergrund-Renderinglogik
- `src/certificate.ts`: Urkundenvorschau, Vorlagenauswahl und PDF-Export
- `src/certificate-logic.ts`: Jahresgrenzen, Singular/Plural und Formulierungslogik
- `src/styles.css`: vollständig editierbare Oberflächenstile
- `src/assets/Inter-Variable.ttf`: lokal verwendete Inter-Schrift
- `src/assets/CormorantGaramond-Light.ttf`: eingebettete Schrift für Name und Jahreszahl der Urkunde
- `src/assets/certificates/`: bereinigte PDF-Vorlage und Vorschaubilder der vier Urkundenvarianten
- `src/assets/opponents/`: automatisch eingelesene blaue PNG-Gegnerlogos
- `public/assets/`: die drei benötigten SVB-Logovarianten
- `pages-dist/`: automatisch erzeugte, nicht in Git gespeicherte Build-Ausgabe

Gehashte Dateien wie `index-….css` sowie Kopien von Schrift und Logos unter
`pages-dist` werden bei jedem Build neu erzeugt. Änderungen gehören deshalb
immer in die Dateien unter `src` beziehungsweise `public`.

## GitHub Pages

Der statische Build wird mit folgendem Befehl erstellt:

```bash
pnpm run build:pages
```

Der Workflow unter `.github/workflows/deploy-pages.yml` veröffentlicht den Inhalt von `pages-dist` nach jedem Push auf `main`. Im GitHub-Repository muss unter **Settings → Pages → Source** einmalig **GitHub Actions** ausgewählt werden.

Der Generator lässt sich auch domainübergreifend in eine andere Website einbetten.

```html
<iframe src="https://lw-ux.github.io/SVB-post-generator/" allow="clipboard-write"></iframe>
```

Eingaben, ausgewählte Optionen und übernommene Bilder werden im
Sitzungsspeicher (`sessionStorage`) des Tabs gespeichert. Das funktioniert auch
beim Neuladen der einbettenden Vereinsseite, sofern der Browser dem iFrame den
Zugriff auf den Sitzungsspeicher erlaubt. Ein neu geöffneter Tab beginnt mit den
Standardwerten. Große Bilder werden bei Bedarf für die Wiederherstellung
komprimiert. Der Entwurf bleibt lokal im Browser.

Die PNG- und PDF-Buttons lösen jeweils einen Browser-Download aus. Bei
zweiseitigen Ankündigungen gibt es dafür die Buttons **PNG 1** und **PNG 2**.

### SVB Style Kit für ChatGPT und Gemini

Über **KI-Prompt kopieren** lässt sich ein Prompt mit der Adresse des
Stilguides in ChatGPT oder Gemini einfügen. Die Angaben zum gewünschten
Post kommen im Chat dazu. Wenn der Browser die Zwischenablage sperrt,
zeigt der Generator den Prompt zum manuellen Kopieren an.

`style-kit.html` wird beim Build aus `style-kit/guide.html` und dem
Gegnerlogo-Katalog erzeugt. Die Links führen zu denselben Logos, die auch
der Generator ausliefert. Die vier PNG-Beispiele in
`public/style-kit-examples/` sind mit dem Canvas-Renderer erstellt und
können bei Layoutänderungen aktualisiert werden. Die KI benötigt
Webzugriff. Wenn sie verlinkte Bilder nicht als Referenz verwenden kann,
kann die benötigte Originaldatei im Chat angehängt werden.

## Anpassung an das Vereinsdesign

Die Oberfläche und der Grafik-Renderer sind voneinander getrennt. Farben und
Oberflächenstile liegen in `src/styles.css`; Inhalte, Größen und die vier
Grafiklayouts liegen in `src/App.tsx`. Dadurch können die Layouts ohne
Änderungen an Upload- oder Downloadfunktionen weiterentwickelt werden.

### Gegnerlogos ergänzen

Für jedes neue Gegnerlogo im Katalog werden immer zwei PNG-Dateien mit
transparentem Hintergrund erstellt.

- Die blaue Fassung liegt in `src/assets/opponents/`.
- Die Weißvariante für dunkle Hintergründe liegt unter demselben Dateinamen in
  `src/assets/opponents/negative/`.

Beide PNGs brauchen dieselben Pixelmaße und dieselbe Größe und Position des
Wappens auf der transparenten Fläche. Richte die hellen und dunklen Flächen,
Konturen und die Schrift der Weißvariante am Original aus. Prüfe beim Wechsel
zwischen den Fassungen, ob Größe und Position übereinstimmen. Der Generator
wählt im jeweiligen Layout automatisch die passende Fassung.

Verwende im Dateinamen die korrekten Umlaute und die Großschreibung des Vereins,
zum Beispiel `TSV Schwabmünchen.png`. Beim nächsten Build erscheint das Wappen
automatisch in der alphabetischen Suche.

Eigene Logos, die über die Oberfläche gewählt werden, werden im Browser
freigestellt und beschnitten. Sie werden weder hochgeladen noch dauerhaft
gespeichert.

### Spielplanvorlagen aktualisieren

Die Partien der 1. und 2. Mannschaft sind für die Saison 2026/27 in
`src/fixtures.ts` hinterlegt. Eine Partie referenziert den Gegner nur über
seine stabile Vereins-ID. Termine und Spieltage werden deshalb dort gepflegt;
Namen, Logo-Zuordnungen, Standardspielstätten und Adressen liegen zentral in
`src/data/clubs.json` und können in späteren Saisons wiederverwendet werden.

Die Mannschaftsstufe ist vom Vereinslogo getrennt. Beispielsweise wird
„TSV Haunstetten II“ angezeigt, verwendet aber weiterhin das Vereinslogo
`TSV Haunstetten.png`. Ebenso verwendet „PSV Augsburg“ die vorhandene Datei
`Polizei SV.png`. Logos ohne Eintrag im Vereinsdatenkatalog bleiben in der
manuellen Logoauswahl verfügbar, lösen aber keine Spielplanvorlage aus.
