# Krok 4: formularz → API → baza → strona czatu

## Przepływ

```
 PRZEGLĄDARKA                                   SERWER (Next.js)
 app/prompt-form.tsx ("use client")
   klik "Generuj"
   fetch POST /api/create-chat  ───────────►  app/api/create-chat/route.ts
     { prompt, model }                           1. walidacja (prompt, model z białej listy)
                                                 2. prisma.chat.create(+ 2 wiadomości)
                              ◄───────────    { chatId, lastMessageId }
   router.push(/chats/<chatId>)
                                  ─────────►  app/chats/[id]/page.tsx (Server Component)
                                                 prisma.chat.findUnique(...)
                              ◄───────────    gotowy HTML z wiadomościami
```

## Pliki

| Plik | Gdzie działa | Rola |
|---|---|---|
| `app/prompt-form.tsx` | przeglądarka | stan formularza, `fetch`, nawigacja |
| `app/page.tsx` | serwer | strona główna, osadza formularz |
| `app/api/create-chat/route.ts` | serwer | endpoint: walidacja + zapis do bazy |
| `app/chats/[id]/page.tsx` | serwer | czyta czat z bazy i renderuje HTML |

## Dwa sposoby, w jakie przeglądarka dostaje dane z bazy

1. **Przez API** (`fetch` → `route.ts`): gdy coś dzieje się po kliknięciu.
2. **Przez Server Component** (`page.tsx` czyta bazę sam): przy wejściu na stronę.
   Żadnego API, żadnego `fetch`, a przeglądarka dostaje gotowy HTML.

## Bezpieczeństwo: serwer nie ufa przeglądarce

Każdy może wysłać do `/api/create-chat` cokolwiek, np. przez `curl`. Dlatego:

```bash
# zły model → 400 "Nieznany model" (nikt nie wybierze droższego modelu za Ciebie)
curl -X POST localhost:3001/api/create-chat -H 'Content-Type: application/json' \
  -d '{"prompt":"x","model":"openai/gpt-drogi"}'
```

Klucz `TOGETHER_API_KEY` jest używany tylko w kodzie serwera i nigdy nie trafia
do przeglądarki. Next.js wysyła do przeglądarki tylko zmienne z prefiksem `NEXT_PUBLIC_`.

## Różnica względem oryginału

Oryginał w `prompt-form.tsx` **od razu** po utworzeniu czatu wysyła też żądanie
o wygenerowanie odpowiedzi, jeszcze przed przejściem na stronę czatu. Zrobimy to
w kroku 5, kiedy będzie już endpoint do streamingu.
