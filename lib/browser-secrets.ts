// Sekrety użytkownika (klucz OpenRouter, kod dostępu). Żyją WYŁĄCZNIE w przeglądarce.
//
// Dlaczego nie w bazie?
//   - Baza z kluczami innych ludzi to cenny łup. Gdyby wyciekła, wyciekłyby klucze.
//   - Przechowywanie cudzych kluczy wymagałoby szyfrowania i kont użytkowników.
// Zamiast tego przeglądarka dołącza klucz do każdego żądania o generowanie,
// a serwer używa go tylko na czas tego żądania.
//
// Dwa schowki przeglądarki:
//   sessionStorage  znika po zamknięciu karty (domyślnie, bezpieczniej)
//   localStorage    zostaje na stałe na tym urządzeniu ("Zapamiętaj")
//
// Uwaga: każdy skrypt na naszej stronie może odczytać oba schowki. To kolejny
// powód, żeby nie dodawać do strony obcych skryptów (reklam, trackerów).
const KEY = "appcreator.openrouterKey";
const MODEL = "appcreator.openrouterModel";

export function getOpenRouterKey(): string | null {
  return sessionStorage.getItem(KEY) ?? localStorage.getItem(KEY);
}

export function saveOpenRouterKey(key: string, remember: boolean) {
  forgetOpenRouterKey();
  (remember ? localStorage : sessionStorage).setItem(KEY, key);
}

export function forgetOpenRouterKey() {
  sessionStorage.removeItem(KEY);
  localStorage.removeItem(KEY);
}

export function isOpenRouterKeyRemembered() {
  return localStorage.getItem(KEY) !== null;
}

// Identyfikator modelu nie jest tajny, więc zapamiętujemy go zawsze.
export const getOpenRouterModel = () => localStorage.getItem(MODEL) ?? "";
export const saveOpenRouterModel = (model: string) => localStorage.setItem(MODEL, model);

// ── Kod dostępu do naszych modeli Together (krok 11) ──────────────────────
// Ta sama zasada co z kluczem: tylko w przeglądarce, wysyłany w nagłówku.
const ACCESS = "appcreator.accessCode";

export function getAccessCode(): string | null {
  return sessionStorage.getItem(ACCESS) ?? localStorage.getItem(ACCESS);
}

export function saveAccessCode(code: string, remember: boolean) {
  forgetAccessCode();
  (remember ? localStorage : sessionStorage).setItem(ACCESS, code);
}

export function forgetAccessCode() {
  sessionStorage.removeItem(ACCESS);
  localStorage.removeItem(ACCESS);
}
