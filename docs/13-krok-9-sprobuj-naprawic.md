# Krok 9: „Spróbuj naprawić”. Błąd z podglądu wraca do modelu

Model czasem pisze kod z błędem (np. `React.useState` bez `import React`).
Zamiast kazać użytkownikowi przepisywać błąd, aplikacja robi to sama.

## Pętla zwrotna

```
podgląd (iframe Sandpacka)
  ├─ błąd bundlera (składnia, brak modułu) ─► useErrorMessage()
  └─ błąd w działaniu (render, kliknięcie) ─► ErrorBoundary / window "error"
                                              └─ postMessage do rodzica
CodeViewer (ErrorReporter) ─► onError ─► chat-client: czerwone pole „Podgląd zgłasza błąd”
  ├─ automatycznie, RAZ na wersję
  └─ przycisk „Spróbuj naprawić”
        └─► createMessage("Aplikacja nie działa. Napraw ją. Błąd z podglądu: ...")
              └─► zwykła droga z kroku 8: stream → nowa wersja
```

Prośba o naprawę to **zwykła wiadomość użytkownika**. Nowy jest tylko autor
tekstu (program zamiast człowieka) i to, skąd bierze się błąd.

## Dwa źródła błędów

| Rodzaj | Przykład | Skąd go bierzemy |
|---|---|---|
| bundler | `Could not find module './Header'`, błąd składni | `useErrorMessage()` z Sandpacka |
| w działaniu | `ReferenceError: React is not defined` przy renderze | nasz plik startowy: `ErrorBoundary` + `window.addEventListener("error")` → `postMessage` |

Sandpack nie zgłasza błędów w działaniu. React tylko loguje je w konsoli
iframe'a, a podgląd zostaje biały. Dlatego ukryty plik startowy (`ENTRY` w
`components/code-viewer.tsx`) owija `<App />` w error boundary, czyli komponent
Reacta, który łapie błędy renderowania dzieci. Boundary pokazuje błąd w
podglądzie i wysyła go do rodzica.

`postMessage` to sposób na rozmowę między oknami z różnych domen (nasza
strona ↔ iframe Sandpacka). Każda strona może nam coś wysłać, dlatego
odbiorca sprawdza **domenę nadawcy** (`*.codesandbox.io`) i **typ wiadomości**.

## Ochrona przed pętlą

Automatyczna poprawka idzie tylko raz i tylko gdy:
- błąd dotyczy **najnowszej** wersji (poprawka i tak powstaje na jej podstawie),
- AI nie pisze, a ostatnia wiadomość nie czeka na odpowiedź,
- ta wersja **nie była** odpowiedzią na prośbę o naprawę,
- błąd utrzymuje się 1,5 s (Sandpack bywa w trakcie ładowania).

Bez tego model, który nie umie czegoś naprawić, poprawiałby się w kółko na
nasz koszt. Kolejne próby są możliwe tylko przyciskiem.

## Krótki błąd = tańsza rozmowa

Pierwsza wersja wysyłała pełny stos: dwa razy ten sam komunikat i dziesiątki
linii z wnętrza Reacta (`react-dom.development.js:26596`). Model nic z nich nie
ma, a historia wraca w każdym kolejnym zapytaniu. Teraz wysyłamy pierwszą linię
i najwyżej 4 linie stosu z naszych plików, bez `node_modules` i adresów:

```
ReferenceError: React is not defined
    at App (/App.tsx:15:31)
```

To 123 znaki zamiast kilku tysięcy. W czacie prośba o naprawę wyświetla się
jako zwięzła czerwona „chmurka”, a szczegóły rozwijają się po kliknięciu.

## Przy okazji: React 18 w podglądzie

Szablon `react-ts` Sandpacka ma Reacta 19, a prompt obiecuje modelowi React 18
i opublikowana aplikacja (krok 12) też buduje się z Reactem 18. Teraz podgląd
przypina `react` i `react-dom` do 18.3.1. Kolejna poprawka umowy prompt ↔ podgląd.

## Testy w przeglądarce

| Test | Wynik |
|---|---|
| wersja z `React.useState` bez importu | pole błędu po 7 s, automatyczna prośba po 11 s, wersja 2 po 15 s, model: „Brakowało importu React”, podgląd działa, pole znika |
| wersja, która sama była poprawką i nadal ma błąd | brak automatycznej prośby przez 8 s; przycisk „Spróbuj naprawić” → wersja 3 naprawiona |
| treść prośby | 123 znaki: błąd + `at App (/App.tsx:15:31)` |
| stare aplikacje (lista zakupów, tryb ciemny) | działają jak wcześniej |
