// Strona czatu: /chats/<id>. [id] w nazwie folderu = parametr z URL.
//
// To Server Component, więc może czytać bazę BEZPOŚREDNIO, bez żadnego API.
// Przeglądarka dostaje gotowy HTML z treścią czatu.
//
// Na razie tylko pokazuje zapisane wiadomości. W kroku 5 dołożymy Client
// Component, który uruchomi generowanie i pokaże tokeny na żywo.
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";

export default async function ChatPage({
  params,
}: {
  params: Promise<{ id: string }>; // w Next.js 16 params to Promise
}) {
  const { id } = await params;

  const chat = await prisma.chat.findUnique({
    where: { id },
    include: { messages: { orderBy: { position: "asc" } } },
  });
  if (!chat) notFound(); // nieistniejący czat → strona 404

  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <a href="/" className="text-sm text-blue-600 hover:underline">
        ← Nowa aplikacja
      </a>
      <h1 className="mt-4 text-2xl font-bold">{chat.title}</h1>
      <p className="mt-1 text-sm text-gray-500">Model: {chat.model}</p>

      <ol className="mt-8 space-y-4">
        {chat.messages.map((message) => (
          <li key={message.id} className="rounded-xl border bg-white p-4">
            <p className="text-xs font-semibold uppercase text-gray-400">
              [{message.position}] {message.role}
            </p>
            <p className="mt-2 whitespace-pre-wrap text-sm">
              {message.role === "system"
                ? message.content.slice(0, 200) + "... (prompt systemowy, skrócony)"
                : message.content}
            </p>
          </li>
        ))}
      </ol>

      <p className="mt-8 rounded-xl bg-yellow-50 p-4 text-sm text-yellow-800">
        Krok 4: czat jest zapisany w bazie. Odpowiedź AI pojawi się tu w kroku 5.
      </p>
    </main>
  );
}
