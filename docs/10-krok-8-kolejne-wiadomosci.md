# Krok 8: rozmowa dalej, kolejne wersje aplikacji

Cel: po pierwszej wersji można pisać „dodaj tryb ciemny”, „zmień kolor na
zielony”. Każda odpowiedź AI to nowa wersja, a do starych można wrócić kliknięciem.

## Najważniejsze: prawie nic nowego nie było potrzebne

Strona czatu już od kroku 5 działa według jednej zasady:

> Jeśli ostatnia wiadomość jest od użytkownika, to poproś o odpowiedź.

Kolejna wiadomość to więc tylko zapis do bazy. Reszta dzieje się sama:

```
ChatBox → createMessage(chatId, text)      (server action)
            zapis: role "user", position = ostatnia + 1
            refresh()  → page.tsx czyta bazę od nowa
chat-client: ostatnia wiadomość = user → requestReplyStream()  (to samo co w kroku 5)
            stream → saveAssistantMessage() → "Wersja 2"        (to samo co w kroku 6)
```

## Jak model wie, co zmienić?

Model niczego nie pamięta. Przy każdym generowaniu `/api/stream-reply` wysyła
całą historię: prompt systemowy, pierwszą prośbę, pełną odpowiedź z kodem
wersji 1 i nową prośbę. Model widzi więc aktualny kod i odpowiada tylko
zmienionymi plikami (tak mówi prompt). Serwer dokleja do nich niezmienione
pliki poprzedniej wersji (krok 6).

Koszt: każda wiadomość wysyła całą historię, więc długie rozmowy są coraz
droższe. Oryginał ma ten sam problem.

## Zasady pilnowane na serwerze

| Zasada | Gdzie | Po co |
|---|---|---|
| Wiadomości na zmianę: użytkownik, AI, użytkownik... | `createMessage` | druga wiadomość z rzędu zgubiłaby pierwszą |
| `@@unique([chatId, position])` | baza (migracja) | dwa równoczesne zapisy z tą samą pozycją: baza wpuści tylko jeden |
| Długość ≤ 5000 znaków | `createMessage` | tak jak pierwszy prompt |

Blokada pola w UI to tylko wygoda. Prawdziwą ochroną jest serwer, bo akcję
można wywołać bezpośrednio, z pominięciem UI (sprawdzone curlem).

## Migracja bez `migrate dev`

`prisma migrate dev` w nieinteraktywnym terminalu odmawia dodania unikalnego
indeksu, bo chce zapytać o zgodę. Dlatego migracja powstała ręcznie:

```bash
# 1. czy w danych nie ma duplikatów (inaczej indeks by się nie założył)
# 2. SQL = różnica między bazą a schema.prisma
prisma migrate diff --from-schema-datasource prisma/schema.prisma \
  --to-schema-datamodel prisma/schema.prisma --script > .../migration.sql
# 3. zastosuj
prisma migrate deploy
```

Na co dzień w zwykłym terminalu wystarczy `pnpm db:migrate`.

## Poprawka umowy prompt ↔ podgląd: tryb ciemny

Test „dodaj tryb ciemny” wykrył błąd w umowie z kroku 7. Model robi tryb
ciemny klasą `dark` na elemencie-rodzicu, a Tailwind z CDN domyślnie słucha
tylko ustawień systemu (`darkMode: "media"`). Przełącznik się renderował, ale
nic nie zmieniał.

Poprawka po obu stronach umowy:
- podgląd: własny ukryty `/index.tsx` ustawia `tailwind.config = { darkMode: "class" }`
  i dopiero wtedy renderuje `<App />`. Próba z `<script>` w `index.html` nie
  zadziałała, bo bundler Sandpacka pomija skrypty z `<head>`;
- prompt: jedno zdanie o `darkMode: "class"`. Dotyczy tylko nowych czatów, bo
  prompt systemowy jest zapisany w bazie przy tworzeniu czatu.

## Testy w przeglądarce

| Test | Wynik |
|---|---|
| „Dodaj tryb ciemny...” w czacie z licznikiem wody | stream ruszył po 0,4 s, przycisk „Wyślij” zablokowany; wersja 2 po 5 s |
| Podgląd wersji 2 | ciemne tło `rgb(2, 6, 23)`; po kliknięciu przełącznika jasne |
| Klik „Wersja 1” | podgląd wraca do wersji 1 (jasne tło) |
| Druga wiadomość z rzędu (curl, z pominięciem UI) | „Poczekaj na odpowiedź na poprzednią wiadomość”, baza bez zmian |
| Stary czat (lista zakupów) | działa jak wcześniej |
