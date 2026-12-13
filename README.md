# SVB Social Media Post Generator

Browserbasierter Generator für markenkonforme Fußballgrafiken und allgemeine Ankündigungen des SV Bergheim.

## Funktionsumfang

- Spieltagsankündigung und Ergebnismeldung
- übergeordnete Auswahl zwischen Fußball und allgemeinen Vereinsbeiträgen
- allgemeine Ankündigungen mit eigener Titelseite in allen vier Formaten
- A4-Mitgliedsurkunden als PDF mit Name, Vereinsjahren, Singular/Plural und automatischer Formulierung „langjährige Treue“ ab vier Jahren
- ein- oder zweiseitige 4:5-Ankündigungen mit nahtlosem Hintergrund, Seitenvorschau und gemeinsamem Export beider PNG-Dateien
- frei editierbare Titel-, Unterzeilen-, Headline-, Fließtext- und Disclaimer-Felder
- automatischer Textumbruch und dynamische Verkleinerung langer Fließtexte von 30 px bis 20 px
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
- sitzungsweise gemerkte Korrekturen an den vorausgefüllten Spieldaten; Zurücksetzen oder Neuladen stellt die hinterlegten Werte wieder her
- alternativer lokaler Upload für eigene Gegnerlogos
- Gegnerlogos in SVB-Blau und Weiß mit eigenen Weißvarianten für ausgewählte Vereine
- lokaler Hintergrundbild-Editor für Ergebnismeldungen mit formatabhängigem Verschieben und Zoomen per Maus, Touch oder Tastatur
- kalibrierte Presets „Retro“ und „Vignette“ mit separat gemerkter Filterstärke; die Standardeinstellung beträgt 85 %
- identische Bildverarbeitung in Live-Vorschau und PNG-Export, einschließlich lokaler Verkleinerung sehr großer Uploads
- PNG-Download der Hochformate in 2× und der Querformate in 1× Auflösung
- reine lokale JSON-Datendatei statt einer Online-Datenbank; keine Netzwerkübertragung und keine dauerhafte Speicherung von Eingaben oder Uploads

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

Wird der Generator domainübergreifend in eine andere Website eingebettet, muss
der native Teilen- und Speichern-Dialog am `iframe` freigegeben werden:

```html
<iframe
  src="https://lw-ux.github.io/SVB-post-generator/"
  allow="web-share"
></iframe>
```

Ohne `allow="web-share"` fällt der PNG-Export im eingebetteten Generator auf
einen regulären Browser-Download zurück.

Firefox unterstützt das Teilen von Dateien über die Web Share API nicht. Dort
wird deshalb ein regulärer PNG-Download mit dem vorgesehenen Dateinamen
angeboten. Für die Übergabe an die Fotobibliothek ist auf Android Chrome und
auf iPhone oder iPad Safari erforderlich.

## Anpassung an das Vereinsdesign

Die Oberfläche und der Grafik-Renderer sind voneinander getrennt. Farben und
Oberflächenstile liegen in `src/styles.css`; Inhalte, Größen und die vier
Grafiklayouts liegen in `src/App.tsx`. Dadurch können die Layouts ohne
Änderungen an Upload- oder Downloadfunktionen weiterentwickelt werden.

### Gegnerlogos ergänzen

Neue Gegnerlogos werden als blaue PNG-Datei mit transparentem Hintergrund unter
`src/assets/opponents/` abgelegt. Der Dateiname ohne `.png` ist zugleich der
sichtbare Vereinsname, daher sollen Umlaute und Großschreibung bereits korrekt
geschrieben sein, zum Beispiel `TSV Schwabmünchen.png`. Beim nächsten Build
erscheint die Datei automatisch in der alphabetischen Suche.

Eine eigene Weißvariante kann unter `src/assets/opponents/negative/` mit
demselben Dateinamen hinterlegt werden. Beide PNGs brauchen dieselben Pixelmaße
und dieselbe Position des Wappens auf der transparenten Fläche. Der Generator
verwendet die Weißvariante automatisch in Layouts mit weißen Logos. Für andere
Vereine erzeugt er die weiße Darstellung beim Rendern.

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
