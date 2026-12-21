// POST /api/stream-reply   { messageId }
// Generuje odpowiedź AI na wiadomość użytkownika i STRUMIENIUJE ją do przeglądarki.
//
// Odpowiednik app/api/get-next-completion-stream-promise/route.ts w oryginale.
//
//   przeglądarka ◄── tokeny ── nasz serwer ◄── tokeny ── Together AI
//
// Serwer jest pośrednikiem: przeglądarka nie może wołać Together sama,
// bo musiałaby znać klucz API.
import Together from "together-ai";
import { prisma } from "@/lib/prisma";
import { DEFAULT_MODEL, resolveModel } from "@/lib/models";

// Ochrona przed podwójnym generowaniem tej samej odpowiedzi (np. dwa kliknięcia,
// dwie karty). Każde generowanie kosztuje, więc pilnujemy, żeby na jedną
// wiadomość poszło jedno wywołanie.
// UPROSZCZENIE: Set w pamięci działa dla jednego procesu serwera. Oryginał trzyma
// takie "claimy" w bazie (lib/server-rate-limit.ts), bo na Vercelu działa wiele
// instancji naraz i każda ma własną pamięć.
const startedGenerations = new Set<string>();

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const messageId = typeof body?.messageId === "string" ? body.messageId : null;
  if (!messageId) return new Response("Brak messageId", { status: 400 });

  // 1. Wiadomość musi istnieć, być od użytkownika i być OSTATNIA w czacie.
  //    Nie generujemy ponownie odpowiedzi na stare wiadomości.
  const message = await prisma.message.findUnique({
    where: { id: messageId },
    include: { chat: { select: { model: true } } },
  });
  if (!message) return new Response("Nie ma takiej wiadomości", { status: 404 });
  if (message.role !== "user") {
    return new Response("To nie jest wiadomość użytkownika", { status: 400 });
  }
  const newer = await prisma.message.count({
    where: { chatId: message.chatId, position: { gt: message.position } },
  });
  if (newer > 0 || startedGenerations.has(messageId)) {
    return new Response("Odpowiedź już powstała lub powstaje", { status: 409 });
  }
  startedGenerations.add(messageId);

  // 2. Składamy historię rozmowy: system + wszystkie wiadomości do tej włącznie.
  //    Model nic nie pamięta, więc za każdym razem dostaje całość (krok 3).
  const history = await prisma.message.findMany({
    where: { chatId: message.chatId, position: { lte: message.position } },
    orderBy: { position: "asc" },
    select: { role: true, content: true },
  });

  // 3. Wywołanie modelu ze streamingiem.
  const together = new Together();
  const stream = together.chat.completions.stream(
    {
      model: resolveModel(message.chat.model) ?? DEFAULT_MODEL,
      messages: history.map((m) => ({
        role: m.role as "system" | "user" | "assistant",
        content: m.content,
      })),
      temperature: 0.4,
      max_tokens: 16000,
      reasoning: { enabled: false },
    },
    // Gdy przeglądarka się rozłączy (zamknięta karta), przerywamy też
    // wywołanie Together, żeby nie płacić za odpowiedź, której nikt nie zobaczy.
    { signal: request.signal },
  );

  // 4. Oddajemy stream od razu, bez czekania na całą odpowiedź.
  //    toReadableStream() zamienia go na standardowy ReadableStream (Web API),
  //    który Next.js wysyła kawałek po kawałku. Przeglądarka po drugiej stronie
  //    złoży go z powrotem przez ChatCompletionStream.fromReadableStream().
  return new Response(stream.toReadableStream());
}

// Generowanie może potrwać. Domyślny limit czasu funkcji bywa krótszy,
// więc podnosimy go (ważne zwłaszcza na Vercelu; oryginał ma też 300 s).
export const maxDuration = 300;
