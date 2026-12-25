// Zamienia pliki wygenerowane przez AI w kompletny projekt Vite, gotowy do
// `npm install && npm run build`. Taki projekt trafia do repo na GitHubie,
// a Vercel go buduje.
//
// Środowisko MUSI odpowiadać podglądowi Sandpack (krok 7), bo tam użytkownik
// widział aplikację:
//   React 18, te same paczki (PREVIEW_DEPENDENCIES), Tailwind 3 z darkMode
//   "class", wejście src/App.tsx z `export default`.
// Jedna różnica: Sandpack ładuje Tailwinda z CDN (generuje CSS w locie),
// a tu Tailwind jest budowany raz, z klas znalezionych w plikach src/.
import type { CodeFile } from "@/lib/code-blocks";
import { PREVIEW_DEPENDENCIES } from "@/lib/prompts";

// BEZPIECZEŃSTWO: ścieżki wymyśla model, a model da się zmanipulować promptem
// ("zapisz plik package.json z takim skryptem build..."). Vercel uruchamia skrypty
// z package.json na Twoim koncie, więc AI wolno pisać TYLKO pliki źródłowe w src/.
// package.json, konfiguracje i index.html pochodzą zawsze z tego szablonu.
const SAFE_PATH = /^src\/(?:[\w-]+\/)*[\w.-]+\.(?:tsx|ts|jsx|js|css)$/;

export function isSafeSourcePath(path: string) {
  return SAFE_PATH.test(path) && !path.split("/").includes("..");
}

export function buildProjectFiles(
  files: CodeFile[],
  { name, title, chatUrl }: { name: string; title: string; chatUrl: string },
): Record<string, string> {
  const project: Record<string, string> = {
    "package.json": JSON.stringify(
      {
        name,
        private: true,
        version: "1.0.0",
        type: "module",
        scripts: { dev: "vite", build: "vite build", preview: "vite preview" },
        dependencies: {
          react: "18.3.1",
          "react-dom": "18.3.1",
          ...PREVIEW_DEPENDENCIES,
        },
        devDependencies: {
          "@types/react": "18.3.33",
          "@types/react-dom": "18.3.7",
          "@vitejs/plugin-react": "4.7.0",
          autoprefixer: "10.7.1",
          postcss: "8.5.35",
          tailwindcss: "3.4.19",
          typescript: "5.9.3",
          vite: "6.4.6",
        },
      },
      null,
      2,
    ) + "\n",

    "index.html": `<!doctype html>
<html lang="pl">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(title)}</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`,

    // Odpowiednik ukrytego /index.tsx z podglądu (components/code-viewer.tsx).
    "src/main.tsx": `import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
`,
    "src/index.css": "@tailwind base;\n@tailwind components;\n@tailwind utilities;\n",
    "tailwind.config.js": `/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx,js,jsx}"],
  darkMode: "class",
  theme: { extend: {} },
  plugins: [],
};
`,
    "postcss.config.js": "export default {\n  plugins: { tailwindcss: {}, autoprefixer: {} },\n};\n",
    "vite.config.ts": `import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({ plugins: [react()] });
`,
    // tsconfig tylko dla wygody w edytorze. "vite build" nie sprawdza typów,
    // tak jak Sandpack: drobny błąd typów w kodzie z AI nie zablokuje wdrożenia.
    "tsconfig.json": JSON.stringify(
      {
        compilerOptions: {
          target: "ES2020",
          lib: ["ES2020", "DOM", "DOM.Iterable"],
          module: "ESNext",
          moduleResolution: "bundler",
          jsx: "react-jsx",
          strict: true,
          skipLibCheck: true,
          noEmit: true,
        },
        include: ["src"],
      },
      null,
      2,
    ) + "\n",
    ".gitignore": "node_modules\ndist\n",
    "README.md": `# ${title}

Aplikacja wygenerowana w AppCreator.
Czat, w którym powstała: ${chatUrl}

\`\`\`bash
npm install
npm run dev
\`\`\`
`,
  };

  for (const file of files) {
    if (!isSafeSourcePath(file.path)) {
      throw new Error(`Niedozwolona ścieżka pliku: ${file.path}`);
    }
    if (file.path === "src/main.tsx" || file.path === "src/index.css") continue; // z szablonu
    project[file.path] = file.code.endsWith("\n") ? file.code : file.code + "\n";
  }
  if (!project["src/App.tsx"]) throw new Error("Brak pliku src/App.tsx");
  return project;
}

function escapeHtml(text: string) {
  return text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}

// Nazwa repo i projektu Vercel: małe litery, cyfry, myślniki.
// "Licznik wody: +250 ml" + id czatu → "appcreator-licznik-wody-250-ml-q0eayo"
// Końcówka z ID czatu sprawia, że dwa czaty o tym samym tytule nie zderzą się.
export function projectNameFor(title: string, chatId: string) {
  const slug = title
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // ą → a, ó → o ...
    .replace(/ł/g, "l")
    .replace(/Ł/g, "L")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
  const suffix = chatId.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 6);
  return `appcreator-${slug || "app"}-${suffix}`;
}
