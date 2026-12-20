# Krok 2: baza danych (Prisma)

## Komendy

```bash
pnpm db:migrate --name opis   # po zmianie schema.prisma: tworzy i wykonuje migrację
pnpm db:studio                # przeglądarka bazy: http://localhost:5555
pnpm tsx --env-file=.env scripts/try-db.ts   # ćwiczenie: zapis i odczyt czatu
```

## Jak działa Prisma, w trzech warstwach

```
prisma/schema.prisma          ← Ty to piszesz: modele Chat i Message
        │  prisma migrate dev
        ▼
prisma/migrations/*/migration.sql   ← Prisma generuje SQL (CREATE TABLE ...)
        │                              i wykonuje go na bazie. Te pliki idą do gita:
        │                              historia zmian bazy, odtwarzalna na produkcji.
        ▼
node_modules/@prisma/client   ← Prisma generuje typowany klient:
                                 prisma.chat.create(...), prisma.message.findMany(...)
                                 TypeScript zna każde pole, więc literówka = błąd kompilacji.
```

## Decyzje w schemacie (te same co w oryginale)

- **ID to losowy nanoid, nie 1, 2, 3.** ID czatu jest w URL (`/chats/pKI_CJGjPmsUUTj1`).
  Kolejnych numerów łatwo się domyślić, losowego ciągu nie.
- **`position` zamiast polegania na `createdAt`.** Kolejność wiadomości jest jawna
  i jednoznaczna, nawet gdy dwie powstaną w tej samej milisekundzie.
- **`files` jako JSON.** Pliki aplikacji nie mają własnej tabeli: każda odpowiedź
  asystenta niesie pełny zestaw plików swojej wersji. Prosto, a historia wersji
  jest za darmo.
- **`onDelete: Cascade`.** Usunięcie czatu usuwa jego wiadomości.

## Co pominęliśmy względem oryginału

`GeneratedApp` (stara wersja aplikacji), `RateLimit` (krok 11), `braintrustParent`
(logi), `quality`/`shadcn`/`llamaCoderVersion` (pola historyczne, w oryginale
dziś zawsze z tą samą wartością).
