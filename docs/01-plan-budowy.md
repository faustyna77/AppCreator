# Plan budowy: nasz klon LlamaCodera

Wybory: **Together AI** (jak oryginał), **Postgres w Dockerze**, podgląd przez **Sandpack**
(później możliwa migracja na esbuild-wasm, jak w oryginale).

Każdy krok kończy się czymś, co da się uruchomić i zobaczyć.

| # | Krok | Czego się uczysz | Pliki w oryginale |
|---|---|---|---|
| 0 | Środowisko: Node.js, pnpm, Postgres w Dockerze | narzędzia | `package.json`, `.example.env` |
| 1 | Szkielet Next.js + Tailwind, pusta strona główna | App Router, Server vs Client Components | `app/layout.tsx`, `app/(main)/page.tsx` |
| 2 | Prisma: modele `Chat` i `Message`, migracja | ORM, relacje, migracje | `prisma/schema.prisma`, `lib/prisma.ts` |
| 3 | Pierwsze wywołanie LLM: skrypt, który dostaje kod od Together | API LLM, system prompt, format odpowiedzi | `lib/prompts.ts`, `lib/prompt-config.ts` |
| 4 | `POST /api/create-chat` + formularz na stronie głównej | Route Handlers, zapis do bazy | `api/create-chat/route.ts`, `prompt-form.tsx` |
| 5 | Streaming: `/api/get-next-completion-stream-promise` + strona czatu czytająca tokeny na żywo | ReadableStream, przekazanie Promise przez Context | `get-next-completion-stream-promise/route.ts`, `providers.tsx`, `page.client.tsx` |
| 6 | Parsowanie bloków ```` ```tsx{path=...} ```` i zapis odpowiedzi (server action) | regexy, server actions | `lib/utils.ts`, `actions.ts` |
| 7 | Panel Code / Preview z Sandpackiem | uruchamianie kodu w iframe | `code-viewer.tsx`, `code-runner.tsx` |
| 7b | Własny model i klucz API użytkownika przez OpenRouter (nasz dodatek, nie ma go w oryginale) | API zgodne z OpenAI, gdzie trzymać cudze klucze | (brak) |
| 8 | Rozmowa dalej: kolejne wiadomości, wersje aplikacji | historia jako kontekst LLM | `chat-box.tsx`, `chat-log.tsx` |
| 9 | ✅ "Try to fix": błąd z podglądu wraca do modelu | pętla zwrotna | `lib/chat-auto-fix.ts` |
| 10 | (opcjonalnie) Własny silnik podglądu na esbuild-wasm | bundlery, import maps | `lib/preview/*`, `code-runner-react.tsx` |
| 11 | ✅ **Zrobione: https://appcreator-chi.vercel.app** (Vercel + Neon, kod dostępu, limity). Wdrożenie: Vercel + Neon **albo** ten serwer (Docker + reverse proxy z HTTPS). Przed publicznym udostępnieniem: rate limiting lub logowanie, bo każde generowanie kosztuje | hosting, zmienne środowiskowe, koszty API | `lib/server-rate-limit.ts`, `vercel/` |
| 12 | ✅ Publikacja: przycisk „Opublikuj” → prywatne repo GitHub + projekt Vercel (nasz dodatek) | API GitHuba (Git Data) i Vercela, bezpieczeństwo kodu z AI | (brak) |

Świadomie pomijamy: S3/zrzuty ekranu, Braintrust, rate limiting, OG images, benchmarki.
