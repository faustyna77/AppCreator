# Krok 7b: własny model i klucz API (OpenRouter)

Nasz dodatek, którego nie ma w oryginale. Użytkownik wybiera
„Własny model (OpenRouter)…”, wpisuje identyfikator modelu (np. `qwen/qwen3-coder`)
i swój klucz. Generowanie idzie wtedy na jego koszt, przez jego konto.

## Dlaczego to prawie nic nie kosztowało

Together i OpenRouter mówią tym samym językiem: API zgodnym z OpenAI
(`POST /v1/chat/completions`, ten sam format wiadomości, ten sam format streamu).
Dlatego używamy tego samego SDK, zmieniając tylko adres i klucz:

```ts
new Together()                                                   // nasz klucz z .env
new Together({ apiKey: kluczUżytkownika, baseURL: "https://openrouter.ai/api" })
```

Przeglądarka dostaje identyczny stream i nie musi wiedzieć, skąd on pochodzi.
Ta sama sztuczka działa z każdym dostawcą zgodnym z OpenAI (Groq, DeepInfra,
lokalny Ollama...).

## Najważniejsza decyzja: gdzie trzymać cudzy klucz

| Opcja | Plusy | Minusy |
|---|---|---|
| **W przeglądarce** (wybrane) | serwer nic nie przechowuje; wyciek bazy nie zdradza kluczy; nie trzeba kont | klucz trzeba podać na każdym urządzeniu |
| W bazie, zaszyfrowany | działa na każdym urządzeniu | wymaga logowania, szyfrowania i ochrony klucza szyfrującego |

Droga klucza:

```
input (type=password) → sessionStorage / localStorage ("Zapamiętaj")
   → nagłówek X-OpenRouter-Key w POST /api/stream-reply
   → serwer: new Together({ apiKey, baseURL }) tylko na czas tego żądania
   → OpenRouter
```

Klucz **nie** trafia do `/api/create-chat`, do bazy, do URL ani do logów.
Baza zapamiętuje tylko `Chat.provider = "openrouter"` i `Chat.model`.

Klucz przechodzi jednak przez nasz serwer. Na produkcji wymaga to HTTPS (krok 11):
bez szyfrowania klucz leciałby otwartym tekstem.

## Zmiany

| Plik | Co |
|---|---|
| `prisma/schema.prisma` + migracja `chat_provider` | kolumna `Chat.provider` (domyślnie `"together"`, więc stare czaty działają) |
| `lib/models.ts` | `OPENROUTER_BASE_URL`, `resolveOpenRouterModel()` (sprawdza kształt `autor/nazwa`) |
| `lib/openrouter-key.ts` | zapis i odczyt klucza w schowkach przeglądarki |
| `app/api/create-chat/route.ts` | przyjmuje `provider` |
| `app/api/stream-reply/route.ts` | wybór klienta, czytelne błędy, zwalnianie zgłoszeń |
| `app/providers.tsx` | wysyła nagłówek z kluczem, przekazuje treść błędu z serwera |
| `app/prompt-form.tsx` | pola modelu i klucza, „Zapamiętaj”, „Usuń zapisany klucz” |
| `app/chats/[id]/chat-client.tsx` | prośba o klucz, gdy go brak; przycisk „Spróbuj ponownie” |

## Poprawka przy okazji: zwalnianie zgłoszeń

Do tej pory nieudane generowanie zostawiało zgłoszenie (krok 6) na zawsze,
więc czat utykał z błędem 409. Przy cudzych kluczach błędy są częste (literówka
w kluczu, brak środków), więc serwer zwalnia teraz zgłoszenie, gdy:

- model odmówi na starcie (zły klucz, brak środków, nieznany model),
- stream urwie się w połowie,
- przeglądarka się rozłączy.

Dodatkowo `create({ stream: true })` zamiast `.stream()` czeka na pierwszą
odpowiedź OpenRouter. Dzięki temu błąd 401/402 wraca jako zwykła odpowiedź HTTP
z komunikatem po polsku, zanim zacznie się stream.

## Testy (curl)

| Test | Wynik |
|---|---|
| model `zły model` | 400 „Nieznany model” |
| czat OpenRouter bez klucza | 401 „Podaj klucz API OpenRouter” |
| fałszywy klucz | 401 „OpenRouter odrzucił klucz API...” (odpowiedź z prawdziwego OpenRouter) |
| ten sam fałszywy klucz drugi raz | znów 401, nie 409, więc zgłoszenie zostało zwolnione |
| Together po zmianach | stream działa; po przerwaniu ponowne żądanie daje 200 |

## Testy w przeglądarce (Playwright, headless Chromium)

| Test | Wynik |
|---|---|
| Fałszywy klucz z formularza | strona czatu pokazuje „OpenRouter odrzucił klucz API...” i pole na nowy klucz; odrzucony klucz usunięty z przeglądarki |
| Prawdziwy klucz, płatny model, ujemne saldo | 402, komunikat „Brak środków na koncie OpenRouter.” |
| Prawdziwy klucz, `nvidia/nemotron-3.5-super-vl:free` | stream 200 w 17,7 s, wersja zapisana, Sandpack pokazał błąd modelu |

Darmowy model napisał `React.useState` bez `import React`, a Sandpack pokazał
„React is not defined”. To błąd modelu, nie naszej aplikacji. Słabsze modele mylą
się częściej, dlatego krok 9 („Try to fix”) jest tak ważny.

Poprawki po testach:
- identyfikatory z `~` na początku (aliasy OpenRouter) są teraz akceptowane;
- odrzucony klucz (401) jest usuwany z przeglądarki;
- Promise z formularza ma pusty `.catch`, więc szybki błąd (0,3 s) nie wywołuje
  „unhandledRejection”, zanim strona czatu zdąży go obsłużyć.
