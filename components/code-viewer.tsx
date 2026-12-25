"use client";
// Krok 7: panel Code / Preview. Uruchamia wygenerowaną aplikację w przeglądarce.
// Odpowiednik components/code-runner*.tsx w oryginale (który dziś używa
// własnego bundlera esbuild; wcześniejsze wersje używały właśnie Sandpacka).
//
// Jak działa Sandpack:
//   1. Dostaje pliki jako obiekt { "/App.tsx": "kod...", ... } i listę paczek npm.
//   2. Tworzy <iframe> z "bundlerem" CodeSandboxa (strona na ich domenie).
//   3. Bundler w iframe pobiera paczki npm, kompiluje TSX → JS i uruchamia App.
// Nasz serwer nic tu nie kompiluje. Cała praca dzieje się w przeglądarce.
import {
  SandpackCodeEditor,
  SandpackLayout,
  SandpackPreview,
  SandpackProvider,
} from "@codesandbox/sandpack-react";
import { useState } from "react";
import type { CodeFile } from "@/lib/code-blocks";
import { PREVIEW_DEPENDENCIES } from "@/lib/prompts";

export default function CodeViewer({ files }: { files: CodeFile[] }) {
  const [tab, setTab] = useState<"preview" | "code">("preview");

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl border bg-white">
      <div className="flex gap-1 border-b p-2">
        {(["preview", "code"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`rounded-lg px-3 py-1 text-sm ${
              tab === t ? "bg-gray-900 text-white" : "text-gray-600 hover:bg-gray-100"
            }`}
          >
            {t === "preview" ? "Preview" : "Code"}
          </button>
        ))}
      </div>

      <SandpackProvider
        // Szablon react-ts daje gotowe /index.tsx, które importuje ./App
        // i renderuje go w <div id="root">. My podmieniamy tylko App i resztę plików.
        template="react-ts"
        files={{ ...toSandpackFiles(files), "/index.tsx": { code: ENTRY, hidden: true } }}
        customSetup={{ dependencies: PREVIEW_DEPENDENCIES }}
        options={{
          // Tailwind z CDN: skrypt skanuje klasy w DOM i generuje CSS w locie.
          // Dlatego prompt mówi modelowi "Tailwind is preloaded".
          externalResources: ["https://cdn.tailwindcss.com"],
          activeFile: "/App.tsx",
        }}
        style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}
      >
        <SandpackLayout style={{ flex: 1, minHeight: 0, border: "none", borderRadius: 0 }}>
          {/* Oba panele są cały czas zamontowane, przełączamy tylko widoczność.
              Gdyby Preview znikał z drzewa, Sandpack budowałby aplikację od nowa
              przy każdym kliknięciu zakładki. */}
          <SandpackCodeEditor
            readOnly
            showTabs
            showLineNumbers
            style={{ height: "100%", display: tab === "code" ? "flex" : "none" }}
          />
          <SandpackPreview
            showOpenInCodeSandbox={false}
            style={{ height: "100%", display: tab === "preview" ? "flex" : "none" }}
          />
        </SandpackLayout>
      </SandpackProvider>
    </div>
  );
}

// Plik startowy aplikacji (zastępuje /index.tsx z szablonu react-ts).
// Najpierw ustawia Tailwinda, potem renderuje <App />.
// darkMode "class": tryb ciemny włącza klasa "dark" na elemencie-rodzicu. Tak
// robią to modele (przełącznik w aplikacji). Domyślne "media" słuchałoby tylko
// ustawień systemu i przełącznik by nie działał. Prompt mówi o tym modelowi.
// (Skrypty w <head> własnego index.html bundler Sandpacka pomija, dlatego tu.)
const ENTRY = `import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";

(window as any).tailwind.config = { darkMode: "class" };

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
`;

// Nasze ścieżki to "src/App.tsx", "src/components/Header.tsx".
// W szablonie react-ts kod leży w katalogu głównym ("/App.tsx"), więc
// ucinamy "src/". Importy względne ("./components/Header") nadal pasują,
// bo wszystkie pliki przesuwamy o ten sam poziom.
function toSandpackFiles(files: CodeFile[]) {
  return Object.fromEntries(
    files.map((f) => ["/" + f.path.replace(/^\/?(src\/)?/, ""), f.code]),
  );
}
