"use client";
// Interaktywna część strony czatu: odbiera stream i pokazuje tokeny na żywo.
// Odpowiednik app/(main)/chats/[id]/page.client.tsx w oryginale.
//
// Podział pracy:
//   page.tsx (serwer)        czyta czat z bazy → przekazuje go tu jako props
//   chat-client.tsx (klient) streaming, stan, interakcje
import { useEffect, useRef, useState } from "react";
import { ChatCompletionStream } from "together-ai/lib/ChatCompletionStream";
import { extractCodeFiles, extractProse } from "@/lib/code-blocks";
import { requestReplyStream, useStreamContext } from "../../providers";

type ChatMessage = { id: string; role: string; content: string; position: number };
type Chat = { id: string; title: string; model: string; messages: ChatMessage[] };

export default function ChatClient({ chat }: { chat: Chat }) {
  const { pending, setPending } = useStreamContext();
  const [streamText, setStreamText] = useState("");
  const [status, setStatus] = useState<"idle" | "streaming" | "done" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const startedRef = useRef(false);
  const codeBoxRef = useRef<HTMLPreElement>(null);

  const lastMessage = chat.messages.at(-1);
  // Odpowiedź jest potrzebna, gdy ostatnie słowo należy do użytkownika.
  const needsReply = lastMessage?.role === "user";

  useEffect(() => {
    // useRef przetrwa ponowne uruchomienie efektu. W trybie dev React celowo
    // odpala efekty dwa razy (Strict Mode), a my chcemy JEDNO generowanie.
    if (!needsReply || !lastMessage || startedRef.current) return;
    startedRef.current = true;

    // Promise od formularza (trik z providers.tsx) albo, np. po odświeżeniu
    // strony, nowe żądanie wysłane stąd.
    const promise =
      pending?.messageId === lastMessage.id
        ? pending.promise
        : requestReplyStream(lastMessage.id);
    setPending(null);
    setStatus("streaming");

    promise
      .then((body) => {
        // fromReadableStream składa z powrotem to, co serwer wysłał przez
        // toReadableStream(). Zdarzenie "content" przychodzi przy każdym
        // kawałku: delta = nowy kawałek, snapshot = cały tekst do tej pory.
        ChatCompletionStream.fromReadableStream(body)
          .on("content", (_delta, snapshot) => setStreamText(snapshot))
          .on("end", () => setStatus("done"))
          .on("error", (err) => {
            setError(err.message);
            setStatus("error");
          });
      })
      .catch((err: Error) => {
        setError(err.message);
        setStatus("error");
      });
  }, [needsReply, lastMessage, pending, setPending]);

  // Przewijanie kodu na dół w miarę, jak przybywa tekstu.
  useEffect(() => {
    codeBoxRef.current?.scrollTo({ top: codeBoxRef.current.scrollHeight });
  }, [streamText]);

  const finishedFiles = extractCodeFiles(streamText);

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <a href="/" className="text-sm text-blue-600 hover:underline">
        ← Nowa aplikacja
      </a>
      <h1 className="mt-4 text-2xl font-bold">{chat.title}</h1>
      <p className="mt-1 text-sm text-gray-500">Model: {chat.model}</p>

      <ol className="mt-8 space-y-4">
        {chat.messages
          .filter((m) => m.role !== "system") // prompt systemowy to kulisy
          .map((m) => (
            <li key={m.id} className={m.role === "user" ? "ml-auto max-w-[80%]" : ""}>
              <div
                className={`whitespace-pre-wrap rounded-xl p-4 text-sm ${
                  m.role === "user" ? "bg-blue-600 text-white" : "border bg-white"
                }`}
              >
                {m.role === "user" ? m.content : extractProse(m.content)}
              </div>
            </li>
          ))}
      </ol>

      {status !== "idle" && (
        <section className="mt-4 rounded-xl border bg-white p-4">
          <div className="flex items-center gap-2 text-sm">
            {status === "streaming" && (
              <span className="h-2 w-2 animate-pulse rounded-full bg-blue-600" />
            )}
            <span className="font-medium">
              {status === "streaming" && "AI pisze kod..."}
              {status === "done" && "Gotowe"}
              {status === "error" && "Błąd"}
            </span>
            <span className="text-gray-400">· {streamText.length} znaków</span>
          </div>

          {extractProse(streamText) && (
            <p className="mt-3 text-sm">{extractProse(streamText)}</p>
          )}

          {finishedFiles.length > 0 && (
            <p className="mt-3 text-xs text-gray-500">
              Gotowe pliki: {finishedFiles.map((f) => f.path).join(", ")}
            </p>
          )}

          {streamText && (
            <pre
              ref={codeBoxRef}
              className="mt-3 max-h-96 overflow-auto rounded-lg bg-gray-900 p-4 text-xs text-gray-100"
            >
              {streamText}
            </pre>
          )}

          {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
        </section>
      )}

      {status === "done" && (
        <p className="mt-4 rounded-xl bg-yellow-50 p-4 text-sm text-yellow-800">
          Krok 5: odpowiedź przyszła na żywo, ale nie jest jeszcze zapisana w bazie.
          Zapis dojdzie w kroku 6, a podgląd działającej aplikacji w kroku 7.
        </p>
      )}
    </main>
  );
}
