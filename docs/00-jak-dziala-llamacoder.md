# Jak działa LlamaCoder: architektura

Notatki z analizy https://github.com/Nutlope/llamacoder (stan z grudnia 2026).
LlamaCoder to otwarty klon "Claude Artifacts": wpisujesz prompt, model AI pisze
aplikację React, a ty od razu widzisz ją działającą obok czatu.

## 1. Stos technologiczny

| Warstwa | Technologia | Po co |
|---|---|---|
| Framework | Next.js 16 (App Router) + React 19 | frontend i backend (API) w jednym projekcie |
| Style | Tailwind CSS + shadcn/ui | wygląd samej aplikacji LlamaCoder |
| LLM | Together AI (`together-ai` SDK), modele DeepSeek / GLM | generowanie kodu |
| Baza | PostgreSQL (Neon) + Prisma ORM | czaty i wiadomości |
| Podgląd | esbuild-wasm + import maps + esm.sh w `<iframe sandbox>` | uruchamianie wygenerowanego kodu w przeglądarce |
| Dodatki (opcjonalne) | S3 (zrzuty ekranu), Braintrust (logi LLM), rate limiting, Plausible | pomijamy na start |

## 2. Model danych (`prisma/schema.prisma`)

```
Chat 1 ──── * Message
  id, model, prompt, title        id, role (system|user|assistant),
                                  content (cały tekst odpowiedzi),
                                  files (JSON: wyciągnięte pliki),
                                  position (kolejność w czacie)
```

Kluczowa idea: **nie ma osobnej tabeli "projektów" ani "plików"**. Każda odpowiedź
asystenta to nowa *wersja* aplikacji. Pliki są wycinane z markdownu odpowiedzi
(bloki ```` ```tsx{path=src/App.tsx} ````) i zapisywane w `Message.files`.

## 3. Przepływ żądania: od promptu do działającej aplikacji

```
 [Strona główna]                         [Serwer Next.js]                [Together AI]
  prompt-form.tsx
      │ 1. POST /api/create-chat ──────►  tworzy Chat + 2 Message:
      │    {prompt, model}                 - system (wielki prompt z zasadami)
      │ ◄─── {chatId, lastMessageId}       - user (prompt użytkownika)
      │
      │ 2. POST /api/get-next-completion-stream-promise {messageId}
      │    (wysłane OD RAZU, zanim strona czatu się załaduje)
      │                                   pobiera historię wiadomości ─────► stream
      │ 3. router.push(/chats/[id])       zwraca ReadableStream ◄──────────  tokenów
      ▼
 [Strona czatu] page.client.tsx
      │ 4. czyta stream token po tokenie → streamText (na żywo w UI)
      │    gdy pojawi się pierwszy blok kodu → pokazuje zakładkę "Code"
      │ 5. koniec streamu → server action saveAssistantMessage(chatId, text)
      │                     serwer wyciąga pliki i zapisuje Message(assistant)
      │ 6. przełącza na zakładkę "Preview"
      ▼
 [Podgląd] code-runner-react.tsx + lib/preview/*
      7. pliki + komponenty shadcn → esbuild-wasm (bundle w przeglądarce)
      8. import map: "react" → /preview-vendor/..., "recharts" → esm.sh/...
      9. buildSrcdoc() → HTML wstawiony do <iframe sandbox srcdoc=...>
     10. iframe przez postMessage zgłasza: ready / error
         błąd → przycisk "Try to fix" wysyła błąd jako nową wiadomość do LLM
```

Kolejna wiadomość użytkownika w czacie: server action `createMessage` → kroki 2–10
od nowa. Do modelu idzie cała historia (starsze bloki kodu są wycinane, żeby
oszczędzać tokeny), więc model "pamięta" poprzednią wersję aplikacji.

## 4. Mapa plików, które naprawdę się liczą

```
app/
  (main)/page.tsx              strona główna (hero + formularz)
  (main)/prompt-form.tsx       formularz → krok 1 i 2
  (main)/providers.tsx         React Context: przekazuje streamPromise do strony czatu
  (main)/actions.ts            server actions: createMessage, saveAssistantMessage
  (main)/chats/[id]/page.tsx   ładuje czat z bazy (Server Component)
  (main)/chats/[id]/page.client.tsx   obsługa streamu (krok 4–6)
  (main)/chats/[id]/chat-log.tsx      lista wiadomości
  (main)/chats/[id]/chat-box.tsx      pole do kolejnych wiadomości
  (main)/chats/[id]/code-viewer.tsx   panel Code / Preview, wersje
  api/create-chat/route.ts     krok 1
  api/get-next-completion-stream-promise/route.ts   krok 2 (wywołanie LLM)
lib/
  prompts.ts, prompt-config.ts systemowy prompt: JAK model ma pisać kod
  utils.ts                     parsowanie bloków kodu z markdownu
  preview/bundle.ts            esbuild-wasm
  preview/deps.ts              import map (jakie biblioteki wolno importować)
  preview/html.ts              HTML dla iframe + most błędów (postMessage)
components/code-runner-react.tsx   steruje iframe'em podglądu
prisma/schema.prisma           model danych
```

Wszystko inne (benchmarki, S3, Braintrust, rate limiting, OG images, testy cache'a
podglądu, `preview-kits/` z ~60 komponentami) to optymalizacje produkcyjne.

## 5. Trzy rzeczy, które warto zrozumieć najpierw

1. **Format odpowiedzi modelu to kontrakt.** System prompt wymusza bloki
   ```` ```tsx{path=src/App.tsx} ````. Parser w `lib/utils.ts` na tym polega.
   Jeśli model zapomni `{path=...}`, aplikacja się nie zbuduje.
2. **Stream startuje, zanim strona czatu istnieje.** Formularz wysyła żądanie
   streamu i przekazuje *Promise* przez React Context, więc tokeny lecą, zanim
   nawigacja się skończy. To trik na szybkość.
3. **Kod użytkownika nigdy nie jest uruchamiany na serwerze.** Bundlowanie
   i wykonanie dzieje się w przeglądarce, w odizolowanym iframe. To bezpieczne
   i nic nie kosztuje serwer.
