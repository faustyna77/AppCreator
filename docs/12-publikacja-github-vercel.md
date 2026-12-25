# Krok 12: publikacja aplikacji (GitHub + Vercel)

Przycisk **„Opublikuj: Wersja N”** nad podglądem zamienia wybraną wersję w
prawdziwą stronę: prywatne repo na Twoim GitHubie i projekt na Vercelu z
publicznym adresem.

## Przepływ

```
"Opublikuj" → publishVersion(chatId, wersja, kod)          (server action)
  1. accessCodeProblem(kod)             publikacja idzie na Twoje konto → tylko z kodem
  2. buildProjectFiles(pliki wersji)    pliki z AI + szablon Vite (package.json, index.html...)
  3. GitHub  ensureRepo()               prywatne repo appcreator-<tytuł>-<id czatu>
  4. Vercel  ensureProject()            projekt podpięty pod repo (framework: vite)
  5. GitHub  commitFiles()              jeden commit = komplet plików tej wersji
       └─► webhook GitHuba → Vercel: npm install && vite build → <nazwa>.vercel.app
  6. zapis w Chat: repo, projekt, adres, commit

przeglądarka: getPublishStatus() co 4 s → QUEUED / BUILDING / READY / ERROR
```

Kolejna publikacja (np. wersji 3) to nowy commit w tym samym repo. Vercel
sam zbuduje nową wersję. Twoje ręczne zmiany w repo też się wdrażają, bo
projekt jest podpięty pod gita.

## Najważniejsze decyzje

**Szablon odpowiada podglądowi.** Użytkownik widział aplikację w Sandpacku,
więc produkcja ma to samo środowisko: React 18, te same paczki
(`PREVIEW_DEPENDENCIES`), Tailwind 3 z `darkMode: "class"`, wejście `src/App.tsx`.
Różnica: w Sandpacku Tailwind generuje CSS w locie (CDN), a tu buduje się raz
z klas znalezionych w `src/`. `vite build` nie sprawdza typów, tak jak Sandpack,
więc drobny błąd typów nie blokuje wdrożenia.

**AI pisze tylko pliki w `src/`.** Ścieżki wymyśla model, a modelem da się
manipulować promptem („zapisz package.json ze skryptem build: ...”). Vercel
uruchamia skrypty z `package.json` na Twoim koncie, więc `isSafeSourcePath()`
przepuszcza tylko `src/**/*.{tsx,ts,jsx,js,css}`. `package.json`, konfiguracje
i `index.html` pochodzą zawsze z szablonu.

**Git Data API zamiast `git` na serwerze.** Na Vercelu nie ma gdzie trzymać
klonu repo. Robimy to, co `git commit` robi w środku: tree (lista plików) →
commit (tree + rodzic) → przesunięcie gałęzi. Drzewo bez `base_tree`, więc
każdy commit zawiera dokładnie publikowaną wersję.

**Kolejność: projekt Vercel przed commitem.** Webhook wyzwala wdrożenie przy
pushu. Gdyby projekt powstał po commicie, nic by się nie zbudowało.

**Droga awaryjna.** Jeśli aplikacja Vercel na GitHubie nie ma dostępu do nowych
repo (ustawienie „Only select repositories”), projekt powstaje bez gita, a pliki
lecą prosto do Vercela (`POST /v13/deployments`). Repo i tak dostaje commit.

**Adres produkcyjny, nie adres wdrożenia.** Adresy pojedynczych wdrożeń
(`...-hash-....vercel.app`) są domyślnie chronione logowaniem Vercela.
Pokazujemy domenę projektu (`nazwa.vercel.app`), która jest publiczna.

## Zmienne środowiskowe (tylko Production)

| Zmienna | Co |
|---|---|
| `GITHUB_TOKEN` | fine-grained, All repositories, Administration + Contents: read & write |
| `VERCEL_TOKEN` | token konta, scope faustyna77s-projects |
| `VERCEL_TEAM_ID` | `team_...` (z `.vercel/project.json`, nie jest tajny) |

Bez tokenów przycisk się nie pokazuje (np. lokalnie).

**Uwaga:** te tokeny dają dużą władzę nad Twoim GitHubem i Vercelem. Trzymaj
je jako Sensitive, ustaw im datę ważności i unieważnij, jeśli podejrzewasz wyciek.

## Testy przed wdrożeniem

| Test | Wynik |
|---|---|
| `isSafeSourcePath` | `src/App.tsx`, `src/components/A.tsx` przechodzą; `package.json`, `../x.ts`, `src/../package.json`, `/etc/passwd`, `src/a.sh` odrzucone |
| szablon + wersja 2 licznika wody → `npm install && npm run build` | build w 3,1 s, klasy `dark:` w CSS |
| zbudowana strona w przeglądarce | przełącznik trybu działa, licznik liczy, brak błędów |

## Poprawki po pierwszym teście na produkcji

- **Ukryte komunikaty błędów.** W produkcji Next.js nie pokazuje przeglądarce
  treści wyjątków z server actions (mogłyby zawierać np. tokeny). Lokalnie widać
  je normalnie, więc problem wyszedł dopiero na Vercelu. Teraz akcje zwracają
  `{ error }` dla błędów przeznaczonych dla użytkownika (`UserError`,
  `lib/action-result.ts`). Inne błędy idą do logów, a użytkownik widzi ogólny komunikat.
  Dotyczy też `createMessage` i `saveAssistantMessage` z kroków 6 i 8.
- **Region funkcji.** Funkcje działały we Frankfurcie (`fra1`), a baza Neon i
  Together są w USA, więc każde zapytanie do bazy leciało przez Atlantyk.
  `vercel.json` ustawia `regions: ["iad1"]`, ten sam region co baza.
- **Token GitHuba bez uprawnień.** `POST /user/repos` zwrócił 403 „Resource not
  accessible by personal access token”. Fine-grained token musi mieć
  „All repositories” i „Administration: Read and write”.

## Test na produkcji (po poprawkach)

Czat z licznikiem kliknięć na https://appcreator-chi.vercel.app, przycisk „Opublikuj: Wersja 2”:

| Etap | Wynik |
|---|---|
| kliknięcie bez zapamiętanego kodu | pyta o kod |
| po podaniu kodu (10 s) | prywatne repo `faustyna77/appcreator-prosty-licznik-klikniec-z-duzym-okraglym-vkagvh`, commit „Wersja 2: ...”, projekt Vercel podpięty pod gita |
| po 41 s | „Wersja 2 online” + link https://appcreator-prosty-licznik-klikniec.vercel.app |
| strona online | działa, przycisk zielony (gradient z wersji 2) |

Vercel sam skrócił domenę projektu (długie nazwy dostają krótszy alias), dlatego
adres bierzemy z API (`productionDomain()`), a nie składamy go z nazwy.
