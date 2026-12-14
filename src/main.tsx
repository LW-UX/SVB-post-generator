import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App, { restoreGeneratorSession } from "./App";
import "./styles.css";

const root = document.getElementById("root");

if (!root) {
  throw new Error("Der App-Container wurde nicht gefunden.");
}

void restoreGeneratorSession().then((session) => {
  createRoot(root).render(
    <StrictMode>
      <App session={session} />
    </StrictMode>,
  );
});
