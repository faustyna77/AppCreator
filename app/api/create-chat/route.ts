// POST /api/create-chat
// Route Handler: plik route.ts w folderze app/api/... = endpoint backendu.
// Działa TYLKO na serwerze, więc może używać bazy i klucza API.
//
// Wejście:  { prompt: string, model: string, provider?: "together" | "openrouter" }
// Wyjście:  { chatId: string, lastMessageId: string }
//
// Odpowiednik app/api/create-chat/route.ts w oryginale (bez zrzutów ekranu,
// rate limitingu i logowania do Braintrusta).
import { prisma } from "@/lib/prisma";
import { resolveModel, resolveOpenRouterModel } from "@/lib/models";
import { SYSTEM_PROMPT } from "@/lib/prompts";
import { checkAccessCode } from "@/lib/access";

const MAX_PROMPT_CHARS = 5000;

export async function POST(request: Request) {
  // 1. Walidacja. Nigdy nie ufamy temu, co przysłała przeglądarka:
  //    każdy może wysłać tu dowolne dane, np. przez curl.
  const body = await request.json().catch(() => null);
  const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
  // Klucza OpenRouter tu NIE potrzebujemy i go nie przyjmujemy. Czat zapamiętuje
  // tylko, z którego dostawcy korzysta. Klucz przyjdzie dopiero przy generowaniu.
  const provider = body?.provider === "openrouter" ? "openrouter" : "together";
  const model =
    provider === "openrouter" ? resolveOpenRouterModel(body?.model) : resolveModel(body?.model);

  if (!prompt || prompt.length > MAX_PROMPT_CHARS) {
    return Response.json({ error: "Nieprawidłowy prompt" }, { status: 400 });
  }
  if (!model) {
    return Response.json({ error: "Nieznany model" }, { status: 400 });
  }
  // Czat na naszym kluczu: sprawdzamy kod już tutaj, żeby nie tworzyć czatów,
  // dla których i tak nie da się wygenerować odpowiedzi (krok 11).
  if (provider === "together") {
    const denied = checkAccessCode(request);
    if (denied) return Response.json({ error: await denied.text() }, { status: denied.status });
  }

  // 2. Zapis czatu i dwóch pierwszych wiadomości jednym zapytaniem.
  //    Prompt systemowy zapisujemy W BAZIE (position 0), a nie doklejamy przy
  //    każdym wywołaniu. Dzięki temu stare czaty zachowują instrukcje, z którymi
  //    powstały, nawet gdy później zmienimy lib/prompts.ts.
  const chat = await prisma.chat.create({
    data: {
      provider,
      model,
      prompt,
      title: makeTitle(prompt),
      messages: {
        create: [
          { role: "system", content: SYSTEM_PROMPT, position: 0 },
          { role: "user", content: prompt, position: 1 },
        ],
      },
    },
    include: { messages: { where: { role: "user" }, select: { id: true } } },
  });

  // 3. Zwracamy ID czatu (do URL) i ID wiadomości użytkownika. W kroku 5
  //    przeglądarka poprosi o wygenerowanie odpowiedzi właśnie na tę wiadomość.
  return Response.json({
    chatId: chat.id,
    lastMessageId: chat.messages[0].id,
  });
}

// Tymczasowy tytuł z początku promptu. Oryginał później prosi model AI
// o ładniejszy tytuł (api/generate-chat-title), co możemy dodać na końcu.
function makeTitle(prompt: string) {
  const firstLine = prompt.split("\n")[0];
  return firstLine.length > 60 ? firstLine.slice(0, 57) + "..." : firstLine;
}
