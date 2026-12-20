// Wycina pliki z odpowiedzi modelu.
//
// Model zwraca markdown, np.:
//   Zbudowałam kalkulator napiwków.
//   ```tsx{path=src/App.tsx}
//   export default function App() {...}
//   ```
// Zamieniamy to na [{ path: "src/App.tsx", language: "tsx", code: "..." }].
// Odpowiednik extractAllCodeBlocks() z lib/utils.ts w oryginale.

export type CodeFile = { path: string; language: string; code: string };

// Rozbiór wzorca:
//   ```            otwarcie bloku
//   (\w+)          język, np. tsx           → grupa 1
//   \{path=(...)\} ścieżka pliku            → grupa 2
//   \n([\s\S]*?)   treść (leniwie, do najbliższego zamknięcia) → grupa 3
//   \n```          zamknięcie bloku
// Niedokończony blok (gdy stream wciąż leci) nie ma zamknięcia, więc
// nie zostanie dopasowany. To celowe: nie pokazujemy połowy pliku jako gotowego.
const FENCE = /```(\w+)\{path=([^}]+)\}\n([\s\S]*?)\n```/g;

export function extractCodeFiles(markdown: string): CodeFile[] {
  const files = new Map<string, CodeFile>();
  for (const [, language, path, code] of markdown.matchAll(FENCE)) {
    // Ta sama ścieżka dwa razy? Wygrywa późniejsza wersja.
    files.set(path.trim(), { path: path.trim(), language, code });
  }
  return [...files.values()];
}

// Tekst odpowiedzi bez bloków kodu, czyli krótki opis od modelu.
export function extractProse(markdown: string): string {
  return markdown.replace(/```[\s\S]*?(```|$)/g, "").trim();
}
