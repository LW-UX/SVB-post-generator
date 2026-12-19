import { useState } from "react";

function createPrompt(guideUrl: string) {
  return [
    "Hilf mir, einen eigenen Social-Media-Post im Stil des SV Bergheim 1906 als Grafik zu erstellen.",
    `Öffne zuerst den aktuellen SVB-Stilguide: ${guideUrl}`,
    "Wähle anhand meiner Angaben ein passendes Layout. Nutze das Beispiel und die Originaldateien, die im Guide direkt verlinkt sind. Verwende Vereinswappen in der passenden Farbvariante und zeichne sie nicht nach.",
    "Wenn du den Guide oder eine benötigte Bilddatei nicht öffnen oder verwenden kannst, sag mir genau, was ich dir einfügen oder anhängen soll. Verwende ausschließlich bestätigte Spiel- und Veranstaltungsdaten und frage bei fehlenden Angaben nach.",
    "Erstelle anschließend eine Grafik im gewünschten Format. Verwende ohne Formatwunsch Instagram 4:5.",
    "Meine Angaben zum Post:",
  ].join("\n\n");
}

export default function StyleKitPrompt() {
  const [status, setStatus] = useState<"idle" | "copied" | "manual">("idle");
  const guideUrl = new URL("./style-kit.html", window.location.href).href;
  const prompt = createPrompt(guideUrl);

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(prompt);
      setStatus("copied");
    } catch {
      setStatus("manual");
    }
  }

  return (
    <div className="style-kit-prompt">
      <button type="button" className="secondary-button" onClick={copyPrompt}>
        KI-Prompt kopieren
      </button>
      <span className="style-kit-status" role="status">
        {status === "copied" && "Kopiert. In ChatGPT oder Gemini einfügen."}
        {status === "manual" && "Automatisches Kopieren ist hier gesperrt. Kopiere den Prompt aus dem Textfeld."}
      </span>
      {status === "manual" && (
        <textarea
          aria-label="SVB-Prompt zum Kopieren"
          rows={5}
          value={prompt}
          readOnly
          onFocus={(event) => event.currentTarget.select()}
        />
      )}
    </div>
  );
}
