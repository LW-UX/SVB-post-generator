import { readdirSync, readFileSync } from "node:fs";
import type { Plugin } from "vite";
import { getOpponentLogoIdentity } from "../src/opponent-logo-identity";

const guideFile = "style-kit.html";
const opponentDirectory = "src/assets/opponents";
const logoMarker = "<!-- OPPONENT_LOGOS -->";

function escapeHtml(text: string) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function assetLink(path: string) {
  return "./" + path.split("/").map(encodeURIComponent).join("/");
}

export function styleKitGuide(): Plugin {
  function renderGuide(findAsset: (path: string) => string) {
    const template = readFileSync(new URL("./guide.html", import.meta.url), "utf8");
    const logos = readdirSync(new URL(`../${opponentDirectory}/`, import.meta.url))
      .filter((file) => file.endsWith(".png"))
      .map((file) => ({ file, ...getOpponentLogoIdentity(file) }))
      .filter(({ id }) => id !== "sv-bergheim")
      .sort((left, right) => left.displayName.localeCompare(right.displayName, "de"));
    const variants = new Map(
      readdirSync(new URL(`../${opponentDirectory}/negative/`, import.meta.url))
        .map((file) => [file.normalize("NFC"), file]),
    );
    const rows = logos.map(({ file, displayName }) => {
      const negative = variants.get(file.normalize("NFC"));
      if (!negative) throw new Error(`Weiße Gegnerlogo-Variante fehlt für ${file}`);
      const blueLink = assetLink(findAsset(`${opponentDirectory}/${file}`));
      const whiteLink = assetLink(findAsset(`${opponentDirectory}/negative/${negative}`));
      return `<tr><th scope="row">${escapeHtml(displayName)}</th><td><a href="${blueLink}">Blau (PNG)</a></td><td><a href="${whiteLink}">Weiß (PNG)</a></td></tr>`;
    });
    return template.replace(logoMarker, () => rows.join("\n        "));
  }

  return {
    name: "svb-style-kit-guide",
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (request.url?.split("?")[0] !== `/${guideFile}`) return next();
        response.setHeader("Content-Type", "text/html; charset=utf-8");
        response.end(renderGuide((path) => path));
      });
    },
    generateBundle: {
      order: "post",
      handler(_options, bundle) {
        const assets = new Map<string, string>();
        for (const output of Object.values(bundle)) {
          if (output.type !== "asset") continue;
          for (const original of output.originalFileNames) {
            assets.set(original.normalize("NFC"), output.fileName);
          }
        }
        const source = renderGuide((path) => {
          const fileName = assets.get(path.normalize("NFC"));
          if (!fileName) throw new Error(`Gegnerlogo fehlt im Vite-Build: ${path}`);
          return fileName;
        });
        this.emitFile({ type: "asset", fileName: guideFile, source });
      },
    },
  };
}
