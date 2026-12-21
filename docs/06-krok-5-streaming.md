# Krok 5: streaming odpowiedzi do przeglądarki

## Przepływ

```
 app/prompt-form.tsx
   1. POST /api/create-chat               → { chatId, lastMessageId }
   2. requestReplyStream(lastMessageId)   → Promise (BEZ await!)
   3. setPending(promise)                 → schowek w providers.tsx (React Context)
   4. router.push(/chats/<id>)
                 │   w tym czasie serwer już woła model
                 ▼
 app/chats/[id]/page.tsx (serwer)   czyta czat z bazy → props
 app/chats/[id]/chat-client.tsx (przeglądarka)
   5. wyjmuje Promise z Contextu (albo, po odświeżeniu strony, wysyła żądanie sam)
   6. ChatCompletionStream.fromReadableStream(body).on("content", ...)
   7. każdy kawałek → setStreamText(snapshot) → React rysuje na nowo
```

Po stronie serwera (`app/api/stream-reply/route.ts`):

```
 Together ──tokeny──► together.chat.completions.stream(...)
                         .toReadableStream()  ──► new Response(stream) ──► przeglądarka
```

Serwer nie czeka na koniec odpowiedzi. Oddaje strumień od razu, a Next.js
przesyła każdy kawałek, gdy tylko przyjdzie.

## Jak wygląda stream "na kablu"

Jedna linia JSON na kawałek (pomiar: 333 kawałki w 4,2 s, pierwszy po 1,6 s):

```json
{"object":"chat.completion.chunk","model":"deepseek-ai/DeepSeek-V4.1-Flash",
 "choices":[{"delta":{"content":"export default"}}]}
```

`fromReadableStream` w przeglądarce składa te linie i daje zdarzenie
`content(delta, snapshot)`: `delta` to nowy kawałek, `snapshot` cały tekst do tej pory.

## Zabezpieczenia

- **Tylko ostatnia wiadomość użytkownika.** Nie da się wygenerować na nowo odpowiedzi
  na starą wiadomość.
- **Jedno generowanie na wiadomość** (`startedGenerations`). Drugie żądanie dostaje 409.
  To uproszczenie: Set w pamięci działa dla jednego procesu. Oryginał trzyma to w bazie.
- **`request.signal`**: zamknięcie karty przerywa wywołanie Together, więc nie płacimy
  za odpowiedź, której nikt nie zobaczy.
- **`startedRef`** w `chat-client.tsx`: w trybie dev React odpala efekty dwa razy
  (Strict Mode), a ref pilnuje, żeby generowanie ruszyło raz.

## Czego jeszcze brakuje

Odpowiedź nie jest zapisywana w bazie, więc po odświeżeniu strony znika, a serwer
odrzuca ponowne generowanie (409). Naprawimy to w kroku 6.
