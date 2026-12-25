# Krok 7: podgląd aplikacji (Sandpack)

Cel: wygenerowany kod przestaje być tylko tekstem. Obok czatu uruchamia się
działająca aplikacja, a w zakładce Code widać jej pliki.

## Co powstało

| Plik | Rola |
|---|---|
| `components/code-viewer.tsx` | Panel z zakładkami Preview / Code, owija Sandpacka |
| `app/chats/[id]/chat-client.tsx` | Układ w dwóch kolumnach, wybór wersji kliknięciem |
| `package.json` | Nowa zależność `@codesandbox/sandpack-react` |

## Skąd aplikacja się bierze w podglądzie

```
baza: Message.files = [{ path: "src/App.tsx", code: "..." }, ...]
        │  (page.tsx czyta z bazy, przekazuje do chat-client)
        ▼
CodeViewer: { "/App.tsx": "...", "/components/X.tsx": "..." }
        │  + dependencies z PREVIEW_DEPENDENCIES (lib/prompts.ts)
        │  + <script src="https://cdn.tailwindcss.com">
        ▼
<iframe> z bundlerem CodeSandboxa
  pobiera paczki npm → kompiluje TSX → uruchamia /index.tsx → <App />
```

Cała kompilacja dzieje się w przeglądarce użytkownika. Nasz serwer tylko
podaje pliki. Dlatego podgląd nie obciąża serwera i nie stwarza ryzyka, że
kod z AI uruchomi się na naszej maszynie.

## Trzy zasady, które muszą się zgadzać

Prompt (krok 3) i podgląd to dwie strony jednej umowy:

1. **Plik wejściowy.** Prompt: „`src/App.tsx` z `export default`”. Szablon
   `react-ts` ma gotowe `/index.tsx`, które robi `import App from "./App"`.
   Ucinamy `src/`, więc `src/App.tsx` → `/App.tsx`.
2. **Paczki.** Prompt pozwala tylko na listę z `PREVIEW_DEPENDENCIES`,
   a Sandpack instaluje dokładnie tę listę. Jedna stała, dwa miejsca użycia.
3. **Style.** Prompt: „Tailwind is preloaded”. Podgląd ładuje Tailwinda z CDN,
   który czyta klasy z DOM i generuje CSS w locie.

Jeśli zmienisz jedną stronę umowy bez drugiej, aplikacje zaczną się sypać.

## Decyzje w kodzie

- **`dynamic(..., { ssr: false })`.** Sandpack korzysta z `window` i `document`,
  więc nie może się wykonać na serwerze. Przy okazji trafia do osobnego pliku JS,
  który przeglądarka pobiera dopiero na stronie czatu.
- **Oba panele zamontowane.** Przełączanie Preview/Code zmienia tylko `display`.
  Gdyby podgląd znikał z drzewa, każde kliknięcie budowałoby aplikację od nowa.
- **`key={wersja.id}`.** Zmiana klucza każe Reactowi wyrzucić stary komponent
  i zbudować nowy. Inna wersja dostaje więc czysty Sandpack.
- **W czasie streamu: surowy kod, nie podgląd.** Niedokończony plik i tak by się
  nie skompilował, a każda zmiana plików w Sandpacku to nowa kompilacja.
  Podgląd startuje dopiero po zapisie wersji.

## Zależność od zewnętrznych usług

Bundler (iframe) i Tailwind CDN to serwery firm trzecich. Przeglądarka
wysyła im kod wygenerowanej aplikacji (nie klucz API ani dane z bazy).
Oryginał LlamaCodera przeszedł z tego powodu na własny bundler esbuild-wasm,
który działa całkowicie u nas. To opcjonalny krok 10 w planie.

## Jak sprawdzić

1. Tunel: `ssh -L 3001:127.0.0.1:3001 t3factory@<adres-serwera>`.
2. Otwórz http://localhost:3001 i wygeneruj aplikację, albo otwórz istniejący czat.
3. Po zakończeniu pisania prawa kolumna pokazuje działającą aplikację. Zakładka
   Code pokazuje pliki, a kliknięcie „Wersja N” przełącza wersje (od kroku 8,
   gdy będzie ich więcej).
