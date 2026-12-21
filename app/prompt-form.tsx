"use client";
// "use client" = ten komponent działa w przeglądarce. Potrzebujemy tego, bo
// formularz ma stan (useState) i reaguje na kliknięcia. Server Component tego nie umie.
//
// Odpowiednik app/(main)/prompt-form.tsx w oryginale.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { DEFAULT_MODEL, MODELS } from "@/lib/models";
import { requestReplyStream, useStreamContext } from "./providers";

export default function PromptForm() {
  const router = useRouter();
  const { setPending } = useStreamContext();
  const [prompt, setPrompt] = useState("");
  const [model, setModel] = useState<string>(DEFAULT_MODEL);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault(); // bez tego przeglądarka przeładowałaby stronę
    if (!prompt.trim() || isLoading) return;

    setIsLoading(true);
    setError(null);
    try {
      // Przeglądarka → nasz serwer. Klucz Together NIE jest tu potrzebny
      // i nigdy nie trafia do przeglądarki: zna go tylko serwer.
      const response = await fetch("/api/create-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, model }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error ?? "Nie udało się utworzyć czatu");
      }
      const { chatId, lastMessageId } = await response.json();

      // Trik z oryginału: zamawiamy odpowiedź AI JUŻ TERAZ, bez await.
      // Model zaczyna pisać w trakcie przechodzenia na stronę czatu,
      // a ta odbierze gotowy Promise ze wspólnego Contextu (providers.tsx).
      setPending({
        messageId: lastMessageId,
        promise: requestReplyStream(lastMessageId),
      });

      // Nawigacja do strony czatu bez przeładowania całej strony.
      router.push(`/chats/${chatId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Coś poszło nie tak");
      setIsLoading(false);
    }
    // Przy sukcesie NIE wyłączamy isLoading: przycisk zostaje zablokowany,
    // dopóki nowa strona się nie załaduje, więc nie da się kliknąć dwa razy.
  }

  return (
    <form onSubmit={handleSubmit} className="mt-10 w-full">
      <textarea
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        onKeyDown={(e) => {
          // Enter wysyła, Shift+Enter robi nową linię.
          if (e.key === "Enter" && !e.shiftKey) handleSubmit(e);
        }}
        rows={4}
        maxLength={5000}
        placeholder="Np. kalkulator napiwków z suwakiem procentów"
        className="w-full resize-none rounded-xl border border-gray-300 bg-white p-4 shadow-sm outline-none focus:border-blue-500"
      />

      <div className="mt-3 flex gap-3">
        <select
          value={model}
          onChange={(e) => setModel(e.target.value)}
          className="rounded-xl border border-gray-300 bg-white px-3 text-sm"
        >
          {MODELS.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>
        <button
          type="submit"
          disabled={!prompt.trim() || isLoading}
          className="flex-1 rounded-xl bg-blue-600 px-4 py-3 font-medium text-white transition hover:bg-blue-700 disabled:opacity-50"
        >
          {isLoading ? "Tworzę czat..." : "Generuj"}
        </button>
      </div>

      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
    </form>
  );
}
