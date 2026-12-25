// POST /api/stream-reply   { messageId }
// Nagłówek X-OpenRouter-Key: klucz użytkownika, tylko dla czatów z OpenRouter.
// Generuje odpowiedź AI na wiadomość użytkownika i STRUMIENIUJE ją do przeglądarki.
//
// Odpowiednik app/api/get-next-completion-stream-promise/route.ts w oryginale.
//
//   przeglądarka ◄── tokeny ── nasz serwer ◄── tokeny ── Together AI
//
// Serwer jest pośrednikiem: przeglądarka nie może wołać Together sama,
// bo musiałaby znać klucz API.
//
// Czat z własnym modelem (OpenRouter) idzie tą samą drogą, tylko z kluczem
// użytkownika, który przyszedł w nagłówku. OpenRouter ma API zgodne z OpenAI,
// tak jak Together, więc wystarczy podmienić adres (baseURL) i klucz.
// Format streamu się nie zmienia, więc przeglądarka nawet nie wie, z kim gada.
import Together, { APIError } from "together-ai";
import { prisma } from "@/lib/prisma";
import {
  DEFAULT_MODEL,
  OPENROUTER_BASE_URL,
  resolveModel,
  resolveOpenRouterModel,
} from "@/lib/models";
import { claimGeneration, releaseGeneration } from "@/lib/generation-claims";
import { checkAccessCode, checkRateLimit } from "@/lib/access";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const messageId = typeof body?.messageId === "string" ? body.messageId : null;
  if (!messageId) return new Response("Brak messageId", { status: 400 });

  // 1. Wiadomość musi istnieć, być od użytkownika i być OSTATNIA w czacie.
  //    Nie generujemy ponownie odpowiedzi na stare wiadomości.
  const message = await prisma.message.findUnique({
    where: { id: messageId },
    include: { chat: { select: { model: true, provider: true } } },
  });
  if (!message) return new Response("Nie ma takiej wiadomości", { status: 404 });
  if (message.role !== "user") {
    return new Response("To nie jest wiadomość użytkownika", { status: 400 });
  }

  // Czat z OpenRouter bez klucza: odmawiamy PRZED zgłoszeniem generowania,
  // żeby po podaniu klucza dało się spróbować jeszcze raz.
  const isOpenRouter = message.chat.provider === "openrouter";
  const userKey = request.headers.get("x-openrouter-key")?.trim();
  if (isOpenRouter && !userKey) {
    return new Response("Podaj klucz API OpenRouter", { status: 401 });
  }
  // Czat na naszym kluczu Together: potrzebny kod dostępu (jeśli ustawiony, krok 11).
  if (!isOpenRouter) {
    const denied = checkAccessCode(request);
    if (denied) return denied;
  }

  const newer = await prisma.message.count({
    where: { chatId: message.chatId, position: { gt: message.position } },
  });
  // Jedno generowanie na wiadomość (dwa kliknięcia, dwie karty = jeden koszt).
  if (newer > 0 || !(await claimGeneration(messageId))) {
    return new Response("Odpowiedź już powstała lub powstaje", { status: 409 });
  }
  // Limit liczymy dopiero po zgłoszeniu, żeby liczyły się tylko prawdziwe
  // generowania (a nie np. odrzucone duplikaty). Za OpenRouter płaci użytkownik,
  // więc limit dotyczy tylko naszego klucza.
  if (!isOpenRouter) {
    const limited = await checkRateLimit(request);
    if (limited) {
      await releaseGeneration(messageId);
      return limited;
    }
  }

  // 2. Składamy historię rozmowy: system + wszystkie wiadomości do tej włącznie.
  //    Model nic nie pamięta, więc za każdym razem dostaje całość (krok 3).
  const history = await prisma.message.findMany({
    where: { chatId: message.chatId, position: { lte: message.position } },
    orderBy: { position: "asc" },
    select: { role: true, content: true },
  });

  // 3. Klient API. Together: nasz klucz z .env. OpenRouter: klucz użytkownika.
  //    Klucz użytkownika żyje tylko w tym żądaniu: nie zapisujemy go w bazie
  //    ani w logach. Znika, gdy żądanie się skończy.
  const client = isOpenRouter
    ? new Together({ apiKey: userKey, baseURL: OPENROUTER_BASE_URL })
    : new Together();
  const model = isOpenRouter
    ? resolveOpenRouterModel(message.chat.model)
    : (resolveModel(message.chat.model) ?? DEFAULT_MODEL);
  if (!model) {
    await releaseGeneration(messageId);
    return new Response("Nieprawidłowy model", { status: 400 });
  }

  // 4. Wywołanie modelu ze streamingiem. create({ stream: true }) czeka na
  //    odpowiedź serwera AI i dopiero potem zwraca stream. Dzięki temu zły klucz
  //    albo brak środków wychodzi tutaj, jako czytelny błąd, a nie w połowie streamu.
  let stream;
  try {
    stream = await client.chat.completions.create(
      {
        model,
        messages: history.map((m) => ({
          role: m.role as "system" | "user" | "assistant",
          content: m.content,
        })),
        temperature: 0.4,
        max_tokens: 16000,
        reasoning: { enabled: false },
        stream: true,
      },
      // Gdy przeglądarka się rozłączy (zamknięta karta), przerywamy też
      // wywołanie modelu, żeby nie płacić za odpowiedź, której nikt nie zobaczy.
      { signal: request.signal },
    );
  } catch (err) {
    await releaseGeneration(messageId); // nie udało się, więc wolno spróbować ponownie
    return new Response(describeError(err, isOpenRouter), {
      status: err instanceof APIError && err.status ? err.status : 502,
    });
  }

  // 5. Oddajemy stream od razu, bez czekania na całą odpowiedź.
  //    toReadableStream() zamienia go na standardowy ReadableStream (Web API),
  //    który Next.js wysyła kawałek po kawałku. Przeglądarka po drugiej stronie
  //    złoży go z powrotem przez ChatCompletionStream.fromReadableStream().
  //    Owijamy go, żeby zwolnić zgłoszenie, gdy stream urwie się w połowie.
  const reader = stream.toReadableStream().getReader();
  return new Response(
    new ReadableStream({
      async pull(controller) {
        try {
          const { done, value } = await reader.read();
          if (done) controller.close();
          else controller.enqueue(value);
        } catch (err) {
          await releaseGeneration(messageId).catch(() => {});
          controller.error(err);
        }
      },
      async cancel(reason) {
        await releaseGeneration(messageId).catch(() => {});
        return reader.cancel(reason);
      },
    }),
  );
}

// Komunikat dla użytkownika. Błędy OpenRouter są najczęściej jego sprawą
// (klucz, środki, nazwa modelu), więc mówimy wprost, co poprawić.
function describeError(err: unknown, isOpenRouter: boolean) {
  if (!(err instanceof APIError)) return "Nie udało się połączyć z modelem AI";
  if (isOpenRouter) {
    if (err.status === 401) return "OpenRouter odrzucił klucz API. Sprawdź, czy jest poprawny.";
    if (err.status === 402) return "Brak środków na koncie OpenRouter.";
    if (err.status === 404 || err.status === 400) {
      return "OpenRouter nie zna tego modelu albo go nie obsługuje. Sprawdź identyfikator.";
    }
    if (err.status === 429) return "OpenRouter: za dużo zapytań, spróbuj za chwilę.";
  }
  return `Błąd modelu AI (HTTP ${err.status ?? "?"})`;
}

// Generowanie może potrwać. Domyślny limit czasu funkcji bywa krótszy,
// więc podnosimy go (ważne zwłaszcza na Vercelu; oryginał ma też 300 s).
export const maxDuration = 300;
