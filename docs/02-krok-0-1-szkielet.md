# Krok 0–1: środowisko i szkielet Next.js

## Uruchamianie

```bash
docker compose up -d   # baza Postgres na localhost:5432
pnpm install           # zależności (pierwszy raz)
pnpm dev               # aplikacja na http://localhost:3001
```

Port 3001, bo 3000 zajmuje inny projekt na tej maszynie.

Serwer słucha tylko na `127.0.0.1` (flaga `-H` w `package.json`). Bez niej Next.js
nasłuchuje na wszystkich adresach, więc każdy w internecie mógłby generować aplikacje
na Twój klucz API. Żeby otworzyć aplikację z własnego komputera, zrób tunel SSH:

```bash
ssh -L 3001:127.0.0.1:3001 t3factory@<adres-serwera>
# potem w przeglądarce: http://localhost:3001
```

## Co jest czym

| Plik | Rola |
|---|---|
| `docker-compose.yml` | lokalny Postgres; zastępuje Neona z oryginału |
| `package.json` | zależności i skrypty (`dev`, `build`, `start`) |
| `tsconfig.json` | ustawienia TypeScriptu; alias `@/` = katalog główny (jak w oryginale) |
| `postcss.config.mjs` + `app/globals.css` | Tailwind v4: wystarczy `@import "tailwindcss"` |
| `next.config.ts` | konfiguracja Next.js (na razie pusta) |
| `app/layout.tsx` | wspólna "rama" każdej strony: `<html>`, `<body>` |
| `app/page.tsx` | strona `/` |
| `.env` / `.env.example` | sekrety (klucz Together, adres bazy); `.env` jest w `.gitignore` |

## Najważniejsze pojęcie: routing przez foldery (App Router)

Ścieżka pliku w `app/` = adres URL:

```
app/page.tsx                  → /
app/chats/[id]/page.tsx       → /chats/abc123   ([id] to parametr)
app/api/create-chat/route.ts  → POST /api/create-chat   (backend!)
```

Oryginał ma jeszcze folder `app/(main)/`. Nawiasy oznaczają *route group*:
folder grupuje pliki (np. wspólny layout), ale **nie** pojawia się w URL.

## Server vs Client Components

- Domyślnie każdy komponent to **Server Component**: wykonuje się na serwerze,
  może czytać bazę, nie ma `useState` ani `onClick`.
- `"use client"` na górze pliku = **Client Component**: działa w przeglądarce
  i obsługuje interakcje.

W oryginale `chats/[id]/page.tsx` (serwer) czyta czat z bazy i przekazuje go do
`page.client.tsx` (klient), który obsługuje stream i kliknięcia. Ten wzorzec
powtórzymy w kroku 5.
