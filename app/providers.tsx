"use client";
// Wspólny "schowek" na stream, który przetrwa przejście między stronami.
//
// Po co? Trik z oryginału (app/(main)/providers.tsx):
//   1. formularz na stronie głównej tworzy czat
//   2. OD RAZU wysyła żądanie o odpowiedź AI i dostaje Promise streamu
//   3. wkłada ten Promise tutaj i dopiero wtedy przechodzi na /chats/<id>
//   4. strona czatu wyjmuje Promise i czyta tokeny
// Model zaczyna pisać, zanim strona czatu się załaduje, a użytkownik oszczędza
// kilkaset milisekund.
//
// React Context to sposób na przekazanie wartości wielu komponentom naraz,
// bez podawania jej ręcznie przez każdy poziom drzewa.
import { createContext, useContext, useState } from "react";

type PendingStream = { messageId: string; promise: Promise<ReadableStream> };

const StreamContext = createContext<{
  pending: PendingStream | null;
  setPending: (pending: PendingStream | null) => void;
}>({ pending: null, setPending: () => {} });

export function Providers({ children }: { children: React.ReactNode }) {
  const [pending, setPending] = useState<PendingStream | null>(null);
  return (
    <StreamContext.Provider value={{ pending, setPending }}>
      {children}
    </StreamContext.Provider>
  );
}

export const useStreamContext = () => useContext(StreamContext);

// Wspólna funkcja: wyślij żądanie o odpowiedź i zwróć Promise streamu.
// Używa jej formularz (nowy czat) i strona czatu (gdy trzeba zacząć samemu).
// Sekrety lecą w nagłówkach, nie w URL, bo adresy URL lądują w logach serwerów
// i historii przeglądarki:
//   openRouterKey  czat z własnym modelem (krok 7b)
//   accessCode     czat na naszym kluczu Together, gdy serwer wymaga kodu (krok 11)
export type ReplySecrets = { openRouterKey?: string | null; accessCode?: string | null };

export function requestReplyStream(
  messageId: string,
  { openRouterKey, accessCode }: ReplySecrets = {},
): Promise<ReadableStream> {
  return fetch("/api/stream-reply", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(openRouterKey ? { "X-OpenRouter-Key": openRouterKey } : {}),
      ...(accessCode ? { "X-Access-Code": accessCode } : {}),
    },
    body: JSON.stringify({ messageId }),
  }).then(async (response) => {
    if (!response.ok || !response.body) {
      // Serwer zwraca czytelny komunikat w treści (np. "Brak środków...").
      const text = await response.text().catch(() => "");
      throw new ReplyError(
        text || `Generowanie nie wystartowało (HTTP ${response.status})`,
        response.status,
      );
    }
    return response.body;
  });
}

export class ReplyError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
