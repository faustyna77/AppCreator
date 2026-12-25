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
  useErrorMessage,
} from "@codesandbox/sandpack-react";
import { useEffect, useState } from "react";
import type { CodeFile } from "@/lib/code-blocks";
import { PREVIEW_DEPENDENCIES } from "@/lib/prompts";

export default function CodeViewer({
  files,
  onError,
}: {
  files: CodeFile[];
  // Krok 9: błąd kompilacji albo uruchomienia w podglądzie (null = brak błędu).
  onError?: (message: string | null) => void;
}) {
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
        // React przypięty do 18.3.1: tak obiecuje prompt i tak buduje się opublikowana
        // aplikacja (lib/publish/template.ts). Szablon react-ts Sandpacka ma nowszego Reacta.
        customSetup={{
          dependencies: { react: "18.3.1", "react-dom": "18.3.1", ...PREVIEW_DEPENDENCIES },
        }}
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
        {onError && <ErrorReporter onError={onError} />}
      </SandpackProvider>
    </div>
  );
}

// Hooki Sandpacka działają tylko WEWNĄTRZ <SandpackProvider>, dlatego osobny
// mały komponent. Nic nie rysuje, tylko przekazuje błąd wyżej.
//
// Dwa źródła błędów:
//   1. useErrorMessage(): błędy BUNDLERA (składnia, brakujący import, zła paczka).
//      Kod nie dał się nawet uruchomić.
//   2. postMessage z naszego pliku startowego (ENTRY niżej): błędy w TRAKCIE
//      działania (np. "React is not defined" przy renderze, wyjątek po kliknięciu).
//      Tych Sandpack nie zgłasza, React tylko loguje je w konsoli iframe'a.
function ErrorReporter({ onError }: { onError: (message: string | null) => void }) {
  const bundlerError = useErrorMessage(); // np. "Could not find module './Header'"
  const [runtimeError, setRuntimeError] = useState<string | null>(null);

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      // Wiadomości przyjmujemy tylko od iframe'a Sandpacka (jego domena) i tylko
      // w naszym formacie. Każda strona może wysłać nam postMessage.
      if (!/\.codesandbox\.io$/.test(new URL(event.origin).hostname)) return;
      if (event.data?.type !== "appcreator:preview-error") return;
      setRuntimeError(String(event.data.message).slice(0, 4000));
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  const error = bundlerError ?? runtimeError;
  useEffect(() => onError(error), [error, onError]);
  return null;
}

// Plik startowy aplikacji (zastępuje /index.tsx z szablonu react-ts).
// Najpierw ustawia Tailwinda, potem renderuje <App />.
// darkMode "class": tryb ciemny włącza klasa "dark" na elemencie-rodzicu. Tak
// robią to modele (przełącznik w aplikacji). Domyślne "media" słuchałoby tylko
// ustawień systemu i przełącznik by nie działał. Prompt mówi o tym modelowi.
// (Skrypty w <head> własnego index.html bundler Sandpacka pomija, dlatego tu.)
const ENTRY = `import { Component, StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";

(window as any).tailwind.config = { darkMode: "class" };

// Krok 9: błędy aplikacji idą do AppCreatora (rodzica iframe'a) przez postMessage,
// a stamtąd, przyciskiem "Spróbuj naprawić", do modelu.
// Wysyłamy pierwszą linię błędu i kilka linii stosu z NASZYCH plików (np.
// "at App (/App.tsx:15:31)"). Wnętrzności Reacta z node_modules modelowi
// nic nie mówią, a każdy znak wraca w historii przy każdym kolejnym zapytaniu.
function report(error: unknown) {
  let message = String(error);
  if (error instanceof Error) {
    const frames = (error.stack ?? "")
      .split("\\n")
      .filter((line) => /^\\s+at /.test(line) && !line.includes("/node_modules/"))
      .slice(0, 4)
      .map((line) => line.replace(/https?:\\/\\/[^/]+/g, ""));
    message = [error.name + ": " + error.message, ...frames].join("\\n");
  }
  window.parent.postMessage({ type: "appcreator:preview-error", message }, "*");
}
// Błędy poza renderem: obsługa kliknięć, setTimeout, odrzucone Promise.
window.addEventListener("error", (e) => report(e.error ?? e.message));
window.addEventListener("unhandledrejection", (e) => report(e.reason));

// Error boundary: komponent Reacta, który łapie błędy renderowania dzieci.
// Bez niego React 18 odmontowuje całą aplikację i zostaje biała strona.
class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error) {
    report(error);
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div style={{ padding: 24, fontFamily: "monospace", color: "#b91c1c", whiteSpace: "pre-wrap" }}>
        <b>Aplikacja się wywróciła</b>
        {"\\n\\n" + this.state.error.message}
      </div>
    );
  }
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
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
