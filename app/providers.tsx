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
export function requestReplyStream(messageId: string): Promise<ReadableStream> {
  return fetch("/api/stream-reply", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messageId }),
  }).then((response) => {
    if (!response.ok || !response.body) {
      throw new Error(`Generowanie nie wystartowało (HTTP ${response.status})`);
    }
    return response.body;
  });
}
