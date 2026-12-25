// Strona czatu: /chats/<id>. [id] w nazwie folderu = parametr z URL.
//
// Server Component: czyta czat z bazy BEZPOŚREDNIO, bez API, i przekazuje
// dane do interaktywnej części (chat-client.tsx), która działa w przeglądarce.
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { isAccessCodeRequired } from "@/lib/access";
import ChatClient from "./chat-client";

export default async function ChatPage({
  params,
}: {
  params: Promise<{ id: string }>; // w Next.js 16 params to Promise
}) {
  const { id } = await params;

  const chat = await prisma.chat.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      provider: true,
      model: true,
      publishedUrl: true,
      publishedRepo: true,
      publishedMessageId: true,
      publishedAt: true,
      // Wybieramy tylko potrzebne pola: wszystko, co trafia do Client
      // Componentu, jest wysyłane do przeglądarki.
      messages: {
        orderBy: { position: "asc" },
        select: { id: true, role: true, content: true, position: true, files: true },
      },
    },
  });
  if (!chat) notFound(); // nieistniejący czat → strona 404

  return <ChatClient
      chat={chat}
      accessCodeRequired={isAccessCodeRequired()}
      publishEnabled={Boolean(process.env.GITHUB_TOKEN && process.env.VERCEL_TOKEN)}
    />;
}

// Publikacja (server action na tej stronie) woła kilka API GitHuba i Vercela.
export const maxDuration = 60;
