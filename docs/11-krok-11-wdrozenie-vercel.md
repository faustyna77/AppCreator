# Krok 11: wdrożenie na Vercel (z repo GitHuba)

Adres produkcyjny: **https://appcreator-chi.vercel.app**

## Jak to teraz działa

```
git push origin master
   └─► GitHub ──► Vercel (webhook) ──► pnpm install ──► prisma generate (postinstall)
                                    └─► pnpm build = prisma migrate deploy && next build
                                    └─► nowa wersja pod appcreator-chi.vercel.app
```

- push na `master` daje **produkcję**;
- push na inną gałąź (np. `budowa`) daje **wdrożenie podglądowe** (osobny adres,
  ta sama baza i te same klucze);
- zmienne środowiskowe ustawia się w Vercelu (Project → Settings → Environment
  Variables). Po zmianie trzeba zrobić nowe wdrożenie (Redeploy), bo strona
  główna jest renderowana przy budowaniu.

## Co musiało się zmienić, żeby działało na Vercelu

| Problem | Rozwiązanie |
|---|---|
| Postgres w Dockerze jest tylko na naszym serwerze | baza **Neon** z Vercel Marketplace (darmowa, region `iad1`). Vercel sam ustawia `DATABASE_URL` i `DATABASE_URL_UNPOOLED` |
| Neon ma pulę połączeń, z którą migracje nie działają | `directUrl = env("DATABASE_URL_UNPOOLED")` w schemacie: aplikacja używa puli, migracje idą bezpośrednio |
| Zgłoszenia generowań w pamięci procesu (krok 6) | tabela `GenerationClaim`. Vercel uruchamia wiele kopii aplikacji, a stream i zapis mogą trafić do różnych kopii |
| Kto zbuduje tabele w nowej bazie? | `build` zaczyna się od `prisma migrate deploy` (stosuje tylko gotowe migracje, nigdy ich nie tworzy) |

## Ochrona klucza Together

Publiczny adres oznacza, że każdy może wejść na stronę. Bez ochrony każdy
generowałby aplikacje na nasz koszt.

| Warstwa | Działanie |
|---|---|
| `ACCESS_CODE` | modele Together tylko z kodem (nagłówek `X-Access-Code`, porównanie w stałym czasie) |
| Własny klucz OpenRouter | działa bez kodu, bo płaci użytkownik |
| `RATE_LIMIT_PER_IP_HOUR` (domyślnie 10) | limit generowań na godzinę z jednego IP, nawet z kodem |
| `RATE_LIMIT_GLOBAL_DAY` (domyślnie 100) | sufit na dobę dla całej aplikacji, gdyby kod wyciekł |

Kod jest sprawdzany na serwerze w `/api/create-chat` (żeby nie tworzyć czatów
bez szans na odpowiedź) i w `/api/stream-reply` (tam, gdzie wydajemy pieniądze).
Przeglądarka dostaje od serwera tylko informację „kod wymagany: tak/nie”.

Limit to wiersze w tabeli `RateLimitHit`: „ile wpisów z tym IP w ostatniej
godzinie”. Uproszczenie: dwa żądania w tej samej milisekundzie mogą oba przejść.
Przy takich limitach to najwyżej jedno generowanie ponad limit.

## Porzucone zgłoszenia

Test lokalny wykrył przypadek: klient rozłączył się, zanim stream ruszył, a
zgłoszenie zostało i czat utknął z 409. Teraz zgłoszenie starsze niż 6 minut
(dłużej niż `maxDuration` = 300 s) można przejąć jednym warunkowym `UPDATE`.

## Zmienne środowiskowe na Vercelu

| Zmienna | Skąd |
|---|---|
| `DATABASE_URL`, `DATABASE_URL_UNPOOLED` (+ inne `PG*`, `POSTGRES_*`, `NEON_*`, `AWS_*`) | integracja Neon |
| `TOGETHER_API_KEY` | z `.env`, typ „Sensitive” (nie da się go odczytać z panelu) |
| `ACCESS_CODE` | wybrany kod dostępu, typ „Sensitive” |
| `RATE_LIMIT_*` | nieustawione = wartości domyślne z kodu |

## Testy produkcji (headless Chromium na https://appcreator-chi.vercel.app)

| Test | Wynik |
|---|---|
| strona główna | 200, widać pole „Kod dostępu” |
| `create-chat` bez kodu (curl) | „Podaj kod dostępu” |
| czat OpenRouter bez kodu | utworzony w bazie Neon |
| prompt + kod w przeglądarce | wersja 1 zapisana po 4,7 s, podgląd działa |
| „Zmień kolor przycisku na zielony” | wersja 2, przycisk zielony |

## Na później

- **Własna domena:** Project → Settings → Domains.
- **Rotacja kodu:** zmień `ACCESS_CODE` w Vercelu, potem Redeploy. Stary kod
  przestaje działać, a przeglądarki z zapamiętanym kodem poproszą o nowy.
- **Spam w bazie:** tworzenie czatów OpenRouter i pisanie wiadomości nie ma
  limitu (to tylko zapisy do bazy, bez kosztów AI). Gdyby ktoś to nadużywał,
  ten sam `checkRateLimit` można dodać w `create-chat` i `createMessage`.
