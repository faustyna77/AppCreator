"use server";
// Server Actions: funkcje, które działają na SERWERZE, ale przeglądarka woła je
// jak zwykłe funkcje: `await saveAssistantMessage(chatId, text)`.
// Next.js sam zamienia takie wywołanie na żądanie POST i odsyła wynik.
// To wygodniejsze niż ręczny route.ts + fetch dla prostych zapisów.
//
// UWAGA: każdy może wywołać tę funkcję bezpośrednim POST-em, z pominięciem
// naszego UI. Dlatego, tak jak w route.ts, sprawdzamy wszystko od nowa.
//
// Odpowiednik app/(main)/actions.ts w oryginale.
import { refresh } from "next/cache";
import { asResult, UserError } from "@/lib/action-result";
import { prisma } from "@/lib/prisma";
import { extractCodeFiles, type CodeFile } from "@/lib/code-blocks";
import { hasGenerationClaim, releaseGeneration } from "@/lib/generation-claims";

const MAX_REPLY_CHARS = 200_000;
const MAX_MESSAGE_CHARS = 5000; // ten sam limit co dla pierwszego promptu

// Krok 8: kolejna wiadomość użytkownika w istniejącym czacie ("dodaj tryb ciemny").
// Po zapisie refresh() renderuje stronę od nowa. Ostatnia wiadomość jest wtedy
// od użytkownika, więc chat-client sam rusza po odpowiedź, tą samą drogą co
// przy pierwszym prompcie. Nie trzeba nowego mechanizmu streamingu.
export async function createMessage(chatId: string, text: string) {
  return asResult(() => createMessageImpl(chatId, text));
}

async function createMessageImpl(chatId: string, text: string) {
  if (typeof chatId !== "string" || typeof text !== "string") {
    throw new UserError("Nieprawidłowe dane");
  }
  const content = text.trim();
  if (!content || content.length > MAX_MESSAGE_CHARS) {
    throw new UserError("Nieprawidłowa długość wiadomości");
  }

  const lastMessage = await prisma.message.findFirst({
    where: { chatId },
    orderBy: { position: "desc" },
    select: { role: true, position: true },
  });
  if (!lastMessage) throw new UserError("Nie ma takiego czatu");
  // Rozmowa musi iść na zmianę: użytkownik, AI, użytkownik, AI...
  // Gdy ostatnia jest od użytkownika, odpowiedź jeszcze powstaje (albo padła
  // i czeka na "Spróbuj ponownie"). Druga wiadomość z rzędu zgubiłaby pierwszą.
  if (lastMessage.role === "user") {
    throw new UserError("Poczekaj na odpowiedź na poprzednią wiadomość");
  }

  await prisma.message.create({
    data: { chatId, role: "user", content, position: lastMessage.position + 1 },
  });
  refresh();
}

// Zapisuje odpowiedź AI, gdy stream w przeglądarce się skończy.
export async function saveAssistantMessage(chatId: string, text: string) {
  return asResult(() => saveAssistantMessageImpl(chatId, text));
}

async function saveAssistantMessageImpl(chatId: string, text: string) {
  if (typeof chatId !== "string" || typeof text !== "string") {
    throw new UserError("Nieprawidłowe dane");
  }
  if (!text.trim() || text.length > MAX_REPLY_CHARS) {
    throw new UserError("Nieprawidłowa długość odpowiedzi");
  }

  // 1. Zapis wolno zrobić tylko raz, jako odpowiedź na OSTATNIĄ wiadomość
  //    użytkownika, i tylko jeśli serwer naprawdę rozpoczął dla niej generowanie.
  const lastMessage = await prisma.message.findFirst({
    where: { chatId },
    orderBy: { position: "desc" },
  });
  if (lastMessage?.role !== "user" || !(await hasGenerationClaim(lastMessage.id))) {
    throw new UserError("Brak oczekującego generowania w tym czacie");
  }

  // 2. Składamy PEŁNY zestaw plików tej wersji aplikacji.
  //    Przy poprawkach model wysyła tylko zmienione pliki (tak mówi prompt),
  //    więc zaczynamy od plików poprzedniej wersji i nadpisujemy zmienione.
  //    Każda wiadomość asystenta ma potem komplet plików swojej wersji, więc
  //    podgląd dowolnej wersji to po prostu odczyt jednej wiadomości.
  const previousVersion = await prisma.message.findFirst({
    where: { chatId, role: "assistant" },
    orderBy: { position: "desc" },
    select: { files: true },
  });
  const files = new Map<string, CodeFile>();
  for (const file of (previousVersion?.files as CodeFile[] | null) ?? []) {
    files.set(file.path, file);
  }
  // Pliki wyciąga SERWER z tekstu, nie przyjmujemy gotowej listy od przeglądarki.
  for (const file of extractCodeFiles(text)) {
    files.set(file.path, file);
  }

  await prisma.message.create({
    data: {
      chatId,
      role: "assistant",
      content: text,
      files: [...files.values()],
      position: lastMessage.position + 1,
    },
  });
  // Odpowiedź zapisana, zgłoszenie już niepotrzebne. Ponowne generowanie i tak
  // zablokuje to, że ostatnia wiadomość jest teraz od AI.
  await releaseGeneration(lastMessage.id);

  // 3. Każemy Next.js wyrenderować stronę czatu od nowa. page.tsx przeczyta
  //    bazę jeszcze raz i przeglądarka dostanie nową wiadomość w tej samej
  //    odpowiedzi co wynik akcji (jedno żądanie, bez dodatkowego fetch).
  refresh();
}
