// Krok 9: "Spróbuj naprawić". Błąd z podglądu wraca do modelu jako zwykła
// wiadomość użytkownika. Nie trzeba nowego mechanizmu: to po prostu kolejna
// wiadomość w czacie (krok 8), tylko jej treść pisze program, a nie człowiek.
//
// Odpowiednik lib/chat-auto-fix.ts w oryginale.
export const FIX_REQUEST_PREFIX = "Aplikacja nie działa. Napraw ją. Błąd z podglądu:";

// Długie błędy (np. cały stack) przycinamy: model potrzebuje pierwszych linii,
// a każdy znak to koszt w każdym następnym zapytaniu (historia rośnie).
const MAX_ERROR_CHARS = 2000;

export function buildFixRequest(error: string) {
  return `${FIX_REQUEST_PREFIX}\n\n\`\`\`\n${error.trim().slice(0, MAX_ERROR_CHARS)}\n\`\`\``;
}

export function isFixRequest(content: string) {
  return content.trimStart().startsWith(FIX_REQUEST_PREFIX);
}

/** Sam błąd z wiadomości-prośby (do zwięzłego wyświetlania w czacie). */
export function fixRequestError(content: string) {
  return content.replace(FIX_REQUEST_PREFIX, "").replace(/```/g, "").trim();
}
