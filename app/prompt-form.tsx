"use client";
// "use client" = ten komponent działa w przeglądarce. Potrzebujemy tego, bo
// formularz ma stan (useState) i reaguje na kliknięcia. Server Component tego nie umie.
//
// Odpowiednik app/(main)/prompt-form.tsx w oryginale.
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { DEFAULT_MODEL, MODELS, resolveOpenRouterModel } from "@/lib/models";
import {
  forgetOpenRouterKey,
  getAccessCode,
  getOpenRouterKey,
  saveAccessCode,
  getOpenRouterModel,
  isOpenRouterKeyRemembered,
  saveOpenRouterKey,
  saveOpenRouterModel,
} from "@/lib/browser-secrets";
import { requestReplyStream, useStreamContext } from "./providers";

// Specjalna wartość w liście modeli: "chcę podać własny model z OpenRouter".
const CUSTOM = "openrouter";

export default function PromptForm({ accessCodeRequired }: { accessCodeRequired: boolean }) {
  const router = useRouter();
  const { setPending } = useStreamContext();
  const [prompt, setPrompt] = useState("");
  const [model, setModel] = useState<string>(DEFAULT_MODEL);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Pola własnego modelu (OpenRouter)
  const [customModel, setCustomModel] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [remember, setRemember] = useState(false);
  // Kod dostępu do naszych modeli Together (gdy serwer go wymaga, krok 11)
  const [accessCode, setAccessCode] = useState("");

  // Schowki przeglądarki istnieją tylko w przeglądarce, a komponent najpierw
  // renderuje się na serwerze. Dlatego czytamy je w useEffect, który działa
  // dopiero w przeglądarce, po pierwszym renderze.
  useEffect(() => {
    setCustomModel(getOpenRouterModel());
    setApiKey(getOpenRouterKey() ?? "");
    setRemember(isOpenRouterKeyRemembered());
    setAccessCode(getAccessCode() ?? "");
  }, []);

  const isCustom = model === CUSTOM;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault(); // bez tego przeglądarka przeładowałaby stronę
    if (!prompt.trim() || isLoading) return;

    let key: string | null = null;
    if (isCustom) {
      // Sprawdzamy w przeglądarce dla wygody; serwer i tak sprawdzi jeszcze raz.
      if (!resolveOpenRouterModel(customModel.trim())) {
        setError("Podaj identyfikator modelu w formacie autor/nazwa, np. qwen/qwen3-coder");
        return;
      }
      key = apiKey.trim();
      if (!key) {
        setError("Podaj klucz API OpenRouter");
        return;
      }
      saveOpenRouterModel(customModel.trim());
      saveOpenRouterKey(key, remember);
    } else if (accessCodeRequired) {
      if (!accessCode.trim()) {
        setError("Podaj kod dostępu albo wybierz własny model z OpenRouter");
        return;
      }
      saveAccessCode(accessCode.trim(), true); // kod to nie klucz płatniczy, pamiętamy go
    }
    const code = !isCustom && accessCodeRequired ? accessCode.trim() : null;

    setIsLoading(true);
    setError(null);
    try {
      // Przeglądarka → nasz serwer. Klucz Together NIE jest tu potrzebny
      // i nigdy nie trafia do przeglądarki: zna go tylko serwer.
      const response = await fetch("/api/create-chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(code ? { "X-Access-Code": code } : {}),
        },
        // Klucz OpenRouter NIE leci tutaj: tworzenie czatu go nie potrzebuje.
        body: JSON.stringify(
          isCustom
            ? { prompt, provider: "openrouter", model: customModel.trim() }
            : { prompt, provider: "together", model },
        ),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error ?? "Nie udało się utworzyć czatu");
      }
      const { chatId, lastMessageId } = await response.json();

      // Trik z oryginału: zamawiamy odpowiedź AI JUŻ TERAZ, bez await.
      // Model zaczyna pisać w trakcie przechodzenia na stronę czatu,
      // a ta odbierze gotowy Promise ze wspólnego Contextu (providers.tsx).
      const promise = requestReplyStream(lastMessageId, {
        openRouterKey: key,
        accessCode: code,
      });
      // Jeśli żądanie padnie, zanim strona czatu podepnie swoje .catch (np. zły
      // klucz odrzucony w 0,3 s), przeglądarka zgłosiłaby "unhandledRejection".
      // Pusty catch oznacza Promise jako obsłużony. Strona czatu i tak dostanie błąd.
      promise.catch(() => {});
      setPending({ messageId: lastMessageId, promise });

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
          <option value={CUSTOM}>Własny model (OpenRouter)…</option>
        </select>
        <button
          type="submit"
          disabled={!prompt.trim() || isLoading}
          className="flex-1 rounded-xl bg-blue-600 px-4 py-3 font-medium text-white transition hover:bg-blue-700 disabled:opacity-50"
        >
          {isLoading ? "Tworzę czat..." : "Generuj"}
        </button>
      </div>

      {!isCustom && accessCodeRequired && (
        <label className="mt-3 block rounded-xl border border-gray-200 bg-white p-4 text-sm">
          <span className="text-gray-600">Kod dostępu</span>
          <input
            type="password"
            autoComplete="off"
            value={accessCode}
            onChange={(e) => setAccessCode(e.target.value)}
            placeholder="Wpisz otrzymany kod"
            className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 font-mono outline-none focus:border-blue-500"
          />
          <span className="mt-1 block text-xs text-gray-400">
            Nie masz kodu? Wybierz „Własny model (OpenRouter)” i użyj swojego klucza.
          </span>
        </label>
      )}

      {isCustom && (
        <fieldset className="mt-3 space-y-3 rounded-xl border border-gray-200 bg-white p-4 text-sm">
          <legend className="px-1 font-medium">Własny model z OpenRouter</legend>
          <label className="block">
            <span className="text-gray-600">Identyfikator modelu</span>
            <input
              value={customModel}
              onChange={(e) => setCustomModel(e.target.value)}
              placeholder="np. qwen/qwen3-coder"
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 font-mono outline-none focus:border-blue-500"
            />
            <span className="mt-1 block text-xs text-gray-400">
              Skopiuj go ze strony modelu na{" "}
              <a href="https://openrouter.ai/models" target="_blank" rel="noreferrer" className="underline">
                openrouter.ai/models
              </a>
              .
            </span>
          </label>
          <label className="block">
            <span className="text-gray-600">Klucz API</span>
            <input
              type="password"
              autoComplete="off"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="sk-or-v1-..."
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 font-mono outline-none focus:border-blue-500"
            />
            <span className="mt-1 block text-xs text-gray-400">
              Utworzysz go na{" "}
              <a href="https://openrouter.ai/settings/keys" target="_blank" rel="noreferrer" className="underline">
                openrouter.ai/settings/keys
              </a>
              . Koszty idą z Twojego konta OpenRouter. Klucz zostaje w tej przeglądarce i nie
              zapisujemy go na serwerze.
            </span>
          </label>
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-2 text-gray-600">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
              />
              Zapamiętaj klucz na tym urządzeniu
            </label>
            {apiKey && (
              <button
                type="button"
                onClick={() => {
                  forgetOpenRouterKey();
                  setApiKey("");
                  setRemember(false);
                }}
                className="text-xs text-red-600 hover:underline"
              >
                Usuń zapisany klucz
              </button>
            )}
          </div>
        </fieldset>
      )}

      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
    </form>
  );
}
