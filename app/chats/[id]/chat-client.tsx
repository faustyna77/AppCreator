"use client";
// Interaktywna część strony czatu: odbiera stream i pokazuje tokeny na żywo.
// Odpowiednik app/(main)/chats/[id]/page.client.tsx w oryginale.
//
// Podział pracy:
//   page.tsx (serwer)        czyta czat z bazy → przekazuje go tu jako props
//   chat-client.tsx (klient) streaming, stan, interakcje
import dynamic from "next/dynamic";
import { startTransition, useCallback, useEffect, useRef, useState, useTransition } from "react";
import { ChatCompletionStream } from "together-ai/lib/ChatCompletionStream";
import { extractCodeFiles, extractProse, type CodeFile } from "@/lib/code-blocks";
import {
  forgetAccessCode,
  forgetOpenRouterKey,
  getAccessCode,
  getOpenRouterKey,
  saveAccessCode,
  saveOpenRouterKey,
} from "@/lib/browser-secrets";
import { ReplyError, requestReplyStream, useStreamContext } from "../../providers";
import { createMessage, saveAssistantMessage } from "./actions";
import { buildFixRequest, fixRequestError, isFixRequest } from "@/lib/fix-request";
import PublishBar, { type PublishInfo } from "./publish-bar";

// Sandpack dotyka window/document już przy imporcie, więc ładujemy go tylko
// w przeglądarce (ssr: false) i w osobnym pliku JS, żeby nie spowalniał startu strony.
const CodeViewer = dynamic(() => import("@/components/code-viewer"), {
  ssr: false,
  loading: () => <PanelPlaceholder text="Ładuję podgląd..." />,
});

type ChatMessage = {
  id: string;
  role: string;
  content: string;
  position: number;
  files: unknown; // JSON z bazy; dla odpowiedzi AI to CodeFile[]
};
type Chat = {
  id: string;
  title: string;
  provider: string;
  model: string;
  messages: ChatMessage[];
} & PublishInfo;

export default function ChatClient({
  chat,
  accessCodeRequired,
  publishEnabled,
}: {
  chat: Chat;
  accessCodeRequired: boolean; // czy nasze modele Together wymagają kodu (krok 11)
  publishEnabled: boolean; // czy serwer ma tokeny GitHub i Vercel
}) {
  const { pending, setPending } = useStreamContext();
  const [streamText, setStreamText] = useState("");
  const [status, setStatus] = useState<"idle" | "streaming" | "saving" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  // Która wersja jest w panelu. null = najnowsza (domyślnie, także po zapisie nowej).
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Czat z własnym modelem potrzebuje klucza użytkownika z przeglądarki.
  const isOpenRouter = chat.provider === "openrouter";
  const [needsKey, setNeedsKey] = useState(false);
  // Licznik prób: zwiększenie go uruchamia efekt generowania jeszcze raz
  // (po podaniu klucza albo kliknięciu "Spróbuj ponownie").
  const [attempt, setAttempt] = useState(0);
  const startedRef = useRef<string | null>(null);
  const codeBoxRef = useRef<HTMLPreElement>(null);
  const chatScrollRef = useRef<HTMLDivElement>(null);

  const lastMessage = chat.messages.at(-1);
  // Odpowiedź jest potrzebna, gdy ostatnie słowo należy do użytkownika.
  const needsReply = lastMessage?.role === "user";

  useEffect(() => {
    // useRef przetrwa ponowne uruchomienie efektu. W trybie dev React celowo
    // odpala efekty dwa razy (Strict Mode), a my chcemy JEDNO generowanie.
    // Ref pamięta, którą próbę już uruchomiliśmy ("idWiadomości:numerPróby").
    const attemptId = `${lastMessage?.id}:${attempt}`;
    if (!needsReply || !lastMessage || startedRef.current === attemptId) return;
    startedRef.current = attemptId;

    // Promise od formularza (trik z providers.tsx) albo, np. po odświeżeniu
    // strony, nowe żądanie wysłane stąd.
    let promise: Promise<ReadableStream>;
    if (pending?.messageId === lastMessage.id) {
      promise = pending.promise;
    } else {
      // Czat OpenRouter potrzebuje klucza, czat Together (na serwerze z kodem) kodu.
      const key = isOpenRouter ? getOpenRouterKey() : null;
      const code = !isOpenRouter && accessCodeRequired ? getAccessCode() : null;
      if ((isOpenRouter && !key) || (!isOpenRouter && accessCodeRequired && !code)) {
        // Np. inna przeglądarka albo zamknięta karta: sekretu nie ma, pytamy o niego.
        setNeedsKey(true);
        return;
      }
      promise = requestReplyStream(lastMessage.id, { openRouterKey: key, accessCode: code });
    }
    setPending(null);
    setError(null);
    setStatus("streaming");

    promise
      .then((body) => {
        // fromReadableStream składa z powrotem to, co serwer wysłał przez
        // toReadableStream(). Zdarzenie "content" przychodzi przy każdym
        // kawałku: delta = nowy kawałek, snapshot = cały tekst do tej pory.
        let fullText = "";
        ChatCompletionStream.fromReadableStream(body)
          .on("content", (_delta, snapshot) => {
            fullText = snapshot;
            setStreamText(snapshot);
          })
          .on("end", () => {
            setStatus("saving");
            // Krok 6: stream skończony → zapis w bazie przez Server Action.
            // startTransition: React traktuje to jako jedną aktualizację, więc
            // nowa wiadomość z bazy (przez refresh() w akcji) i wyczyszczenie
            // podglądu streamu pojawią się na ekranie naraz, bez mrugnięcia.
            startTransition(async () => {
              try {
                const result = await saveAssistantMessage(chat.id, fullText);
                if (result.error) throw new Error(result.error);
                startTransition(() => {
                  setStreamText("");
                  setStatus("idle");
                });
              } catch (err) {
                setError(err instanceof Error ? err.message : "Zapis się nie udał");
                setStatus("error");
              }
            });
          })
          .on("error", (err) => {
            setError(err.message);
            setStatus("error");
          });
      })
      .catch((err: Error) => {
        setError(err.message);
        // 401/403 = brak sekretu albo sekret odrzucony (klucz OpenRouter albo kod).
        // Odrzuconego nie ma sensu trzymać ani wysyłać ponownie.
        const status = err instanceof ReplyError ? err.status : 0;
        if (isOpenRouter && status === 401) {
          forgetOpenRouterKey();
          setNeedsKey(true);
          setStatus("idle");
        } else if (!isOpenRouter && (status === 401 || status === 403)) {
          forgetAccessCode();
          setNeedsKey(true);
          setStatus("idle");
        } else {
          setStatus("error");
        }
      });
  }, [needsReply, lastMessage, pending, setPending, chat.id, isOpenRouter, accessCodeRequired, attempt]);

  // Przewijanie kodu na dół w miarę, jak przybywa tekstu.
  useEffect(() => {
    codeBoxRef.current?.scrollTo({ top: codeBoxRef.current.scrollHeight });
  }, [streamText]);

  // Rozmowa przewija się na dół, gdy przybywa wiadomości albo zmienia się stan.
  useEffect(() => {
    chatScrollRef.current?.scrollTo({ top: chatScrollRef.current.scrollHeight, behavior: "smooth" });
  }, [chat.messages.length, status, needsKey]);

  const finishedFiles = extractCodeFiles(streamText);
  const assistantMessages = chat.messages.filter((m) => m.role === "assistant");
  const shownVersion =
    assistantMessages.find((m) => m.id === selectedId) ?? assistantMessages.at(-1);
  const latestVersion = assistantMessages.at(-1);

  // Wspólne wysyłanie wiadomości: z pola tekstowego i z "Spróbuj naprawić".
  async function sendMessage(text: string) {
    const result = await createMessage(chat.id, text);
    if (result.error) throw new Error(result.error);
    setSelectedId(null); // po nowej odpowiedzi pokaż najnowszą wersję
  }

  // ── Krok 9: błąd z podglądu → model ─────────────────────────────────────
  // Błąd zapamiętujemy razem z ID wersji, której dotyczy.
  const [previewError, setPreviewError] = useState<{ versionId: string; message: string } | null>(null);
  const shownVersionId = shownVersion?.id;
  // useCallback: ta sama funkcja między renderami. Inaczej efekt w CodeViewer
  // odpalałby się przy każdym renderze, a setState w nim wywoływałby kolejny render.
  const handlePreviewError = useCallback(
    (message: string | null) => {
      setPreviewError((prev) => {
        if (!message || !shownVersionId) return null;
        if (prev?.versionId === shownVersionId && prev.message === message) return prev;
        return { versionId: shownVersionId, message };
      });
    },
    [shownVersionId],
  );
  const errorOfShown = previewError && previewError.versionId === shownVersionId ? previewError.message : null;
  // Naprawiać ma sens tylko NAJNOWSZĄ wersję: poprawka i tak powstaje na jej podstawie.
  const canFix = Boolean(errorOfShown) && shownVersionId === latestVersion?.id && status === "idle" && !needsReply;

  // Jedna automatyczna próba na wersję (jak w oryginale). Nie próbujemy, gdy
  // ta wersja sama była odpowiedzią na prośbę o naprawę: wtedy model mógłby
  // kręcić się w kółko na nasz koszt. Kolejne próby tylko przyciskiem.
  const autoFixedRef = useRef(new Set<string>());
  const [autoFixNote, setAutoFixNote] = useState<string | null>(null);
  useEffect(() => {
    if (!canFix || !latestVersion || !errorOfShown) return;
    if (autoFixedRef.current.has(latestVersion.id)) return;
    const askedFor = chat.messages[chat.messages.indexOf(latestVersion) - 1];
    if (askedFor?.role === "user" && isFixRequest(askedFor.content)) return;
    // Odczekaj chwilę: błąd musi się utrzymać (Sandpack bywa w trakcie ładowania).
    const timer = setTimeout(() => {
      autoFixedRef.current.add(latestVersion.id);
      setAutoFixNote("Błąd został automatycznie wysłany do modelu z prośbą o poprawkę (raz na wersję).");
      sendMessage(buildFixRequest(errorOfShown)).catch((err) => setError((err as Error).message));
    }, 1500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canFix, errorOfShown, latestVersion?.id]);

  return (
    // Dwie kolumny: czat po lewej, panel aplikacji po prawej (od ekranów lg).
    <main className="grid h-dvh grid-cols-1 gap-4 p-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      {/* Lewa kolumna: przewijana rozmowa + pole wiadomości przyklejone na dole. */}
      <div className="flex min-h-0 flex-col">
        <div ref={chatScrollRef} className="min-h-0 flex-1 overflow-y-auto pr-1">
          <a href="/" className="text-sm text-blue-600 hover:underline">
            ← Nowa aplikacja
          </a>
          <h1 className="mt-4 text-2xl font-bold">{chat.title}</h1>
          <p className="mt-1 text-sm text-gray-500">
            Model: {chat.model}
            {isOpenRouter && " · OpenRouter (Twój klucz)"}
          </p>

          <ol className="mt-8 space-y-4">
            {chat.messages
              .filter((m) => m.role !== "system") // prompt systemowy to kulisy
              .map((m) =>
                m.role === "user" && isFixRequest(m.content) ? (
                  // Prośba o naprawę (krok 9): zwięźle, szczegóły błędu po kliknięciu.
                  <li key={m.id} className="ml-auto max-w-[80%]">
                    <details className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                      <summary className="cursor-pointer">
                        Prośba o naprawę: {fixRequestError(m.content).split("\n")[0]}
                      </summary>
                      <pre className="mt-2 whitespace-pre-wrap text-xs">{fixRequestError(m.content)}</pre>
                    </details>
                  </li>
                ) : m.role === "user" ? (
                  <li key={m.id} className="ml-auto max-w-[80%]">
                    <div className="whitespace-pre-wrap rounded-xl bg-blue-600 p-4 text-sm text-white">
                      {m.content}
                    </div>
                  </li>
                ) : (
                  <li key={m.id} className="rounded-xl border bg-white p-4 text-sm">
                    <p>{extractProse(m.content)}</p>
                    {/* Każda odpowiedź AI = nowa wersja aplikacji. Klik = pokaż ją w panelu. */}
                    <button
                      onClick={() => setSelectedId(m.id)}
                      className={`mt-3 rounded-lg px-3 py-1.5 text-left text-xs ${
                        shownVersion?.id === m.id
                          ? "bg-blue-100 text-blue-800 ring-1 ring-blue-300"
                          : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                      }`}
                    >
                      Wersja {versionNumber(chat.messages, m.id)} ·{" "}
                      {((m.files as CodeFile[] | null) ?? []).map((f) => f.path).join(", ")}
                    </button>
                  </li>
                ),
              )}
          </ol>

          {status !== "idle" && (
            <section className="mt-4 rounded-xl border bg-white p-4">
              <div className="flex items-center gap-2 text-sm">
                {status === "streaming" && (
                  <span className="h-2 w-2 animate-pulse rounded-full bg-blue-600" />
                )}
                <span className="font-medium">
                  {status === "streaming" && "AI pisze kod..."}
                  {status === "saving" && "Zapisuję wersję..."}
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

              {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
              {status === "error" && (
                // Serwer zwalnia zgłoszenie po nieudanym starcie, więc można ponowić.
                <button
                  onClick={() => setAttempt((a) => a + 1)}
                  className="mt-3 rounded-lg bg-gray-900 px-3 py-1.5 text-xs text-white hover:bg-gray-700"
                >
                  Spróbuj ponownie
                </button>
              )}
            </section>
          )}

          {needsKey && (
            <KeyPrompt
              kind={isOpenRouter ? "openrouter" : "access"}
              error={error}
              onSubmit={(key, remember) => {
                if (isOpenRouter) saveOpenRouterKey(key, remember);
                else saveAccessCode(key, remember);
                setNeedsKey(false);
                setAttempt((a) => a + 1);
              }}
            />
          )}
        </div>

        {errorOfShown && (
          <FixBox
            error={errorOfShown}
            canFix={canFix}
            note={autoFixNote}
            onFix={() => sendMessage(buildFixRequest(errorOfShown))}
          />
        )}

        <ChatBox
          // Pisać można tylko, gdy AI skończyło (rozmowa idzie na zmianę).
          disabled={needsReply || status !== "idle"}
          onSend={sendMessage}
        />
      </div>

      {/* Prawa kolumna. Podczas pisania widać surowy kod na żywo; Sandpack
          dostaje pliki dopiero po zapisie, bo niedokończony kod i tak by się nie
          zbudował, a każda zmiana plików to nowa kompilacja. */}
      <div className="min-h-[60vh] lg:min-h-0">
        {status === "streaming" || status === "saving" ? (
          <pre
            ref={codeBoxRef}
            className="h-full overflow-auto rounded-xl bg-gray-900 p-4 text-xs text-gray-100"
          >
            {streamText || "Czekam na pierwszy fragment..."}
          </pre>
        ) : shownVersion ? (
          <div className="flex h-full flex-col">
            {publishEnabled && (
              <PublishBar
                chatId={chat.id}
                versionId={shownVersion.id}
                versionLabel={`Wersja ${versionNumber(chat.messages, shownVersion.id)}`}
                publishedLabel={
                  chat.publishedMessageId
                    ? `Wersja ${versionNumber(chat.messages, chat.publishedMessageId)} online`
                    : null
                }
                info={chat}
                accessCodeRequired={accessCodeRequired}
              />
            )}
            <div className="min-h-0 flex-1">
              {/* key: inna wersja = świeży Sandpack, bez resztek stanu poprzedniej. */}
              <CodeViewer
                key={shownVersion.id}
                files={(shownVersion.files as CodeFile[]) ?? []}
                onError={handlePreviewError}
              />
            </div>
          </div>
        ) : (
          <PanelPlaceholder text="Tu pojawi się aplikacja." />
        )}
      </div>
    </main>
  );
}

// Krok 8: pole na kolejną wiadomość ("zmień kolor na zielony", "dodaj wykres").
// useTransition daje isPending: true, dopóki akcja i odświeżenie strony trwają.
function ChatBox({
  disabled,
  onSend,
}: {
  disabled: boolean;
  onSend: (text: string) => Promise<void>;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startSending] = useTransition();
  const blocked = disabled || isPending;

  function send() {
    const value = text.trim();
    if (!value || blocked) return;
    setError(null);
    startSending(async () => {
      try {
        await onSend(value);
        setText("");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Nie udało się wysłać");
      }
    });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
      className="mt-3 rounded-xl border border-gray-300 bg-white p-2 shadow-sm focus-within:border-blue-500"
    >
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            send();
          }
        }}
        rows={2}
        maxLength={5000}
        placeholder={disabled ? "Poczekaj, AI jeszcze pisze..." : "Co zmienić? Np. dodaj tryb ciemny"}
        className="w-full resize-none p-2 text-sm outline-none"
      />
      <div className="flex items-center justify-between gap-2">
        <p className="px-2 text-xs text-red-600">{error}</p>
        <button
          disabled={blocked || !text.trim()}
          className="rounded-lg bg-blue-600 px-4 py-1.5 text-sm text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {isPending ? "Wysyłam..." : "Wyślij"}
        </button>
      </div>
    </form>
  );
}

// Krok 9: czerwone pole z błędem podglądu i przyciskiem "Spróbuj naprawić".
function FixBox({
  error,
  canFix,
  note,
  onFix,
}: {
  error: string;
  canFix: boolean;
  note: string | null;
  onFix: () => Promise<void>;
}) {
  const [isPending, startFixing] = useTransition();
  const [fixError, setFixError] = useState<string | null>(null);
  return (
    <div className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm">
      <p className="font-medium text-red-800">Podgląd zgłasza błąd</p>
      <pre className="mt-1 max-h-24 overflow-auto whitespace-pre-wrap text-xs text-red-700">{error}</pre>
      {note && <p className="mt-2 text-xs text-gray-600">{note}</p>}
      {canFix ? (
        <button
          onClick={() =>
            startFixing(async () => {
              setFixError(null);
              try {
                await onFix();
              } catch (err) {
                setFixError((err as Error).message);
              }
            })
          }
          disabled={isPending}
          className="mt-2 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
        >
          {isPending ? "Wysyłam..." : "Spróbuj naprawić"}
        </button>
      ) : (
        <p className="mt-2 text-xs text-gray-500">Naprawiać można najnowszą wersję, gdy AI nie pisze.</p>
      )}
      {fixError && <p className="mt-1 text-xs text-red-600">{fixError}</p>}
    </div>
  );
}

// Mini-formularz klucza, gdy czat z OpenRouter nie ma go w tej przeglądarce.
function KeyPrompt({
  kind,
  error,
  onSubmit,
}: {
  kind: "openrouter" | "access";
  error: string | null;
  onSubmit: (key: string, remember: boolean) => void;
}) {
  const [key, setKey] = useState("");
  const [remember, setRemember] = useState(false);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (key.trim()) onSubmit(key.trim(), remember);
      }}
      className="mt-4 space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm"
    >
      <p className="font-medium">
        {kind === "openrouter"
          ? "Ten czat używa Twojego modelu z OpenRouter. Podaj klucz API."
          : "Ten czat używa modeli aplikacji. Podaj kod dostępu."}
      </p>
      {error && <p className="text-red-600">{error}</p>}
      <input
        type="password"
        autoComplete="off"
        value={key}
        onChange={(e) => setKey(e.target.value)}
        placeholder={kind === "openrouter" ? "sk-or-v1-..." : "Kod dostępu"}
        className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 font-mono outline-none focus:border-blue-500"
      />
      <div className="flex items-center justify-between">
        <label className="flex items-center gap-2 text-gray-600">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          Zapamiętaj na tym urządzeniu
        </label>
        <button className="rounded-lg bg-blue-600 px-4 py-2 text-white hover:bg-blue-700">
          Generuj
        </button>
      </div>
    </form>
  );
}

function PanelPlaceholder({ text }: { text: string }) {
  return (
    <div className="flex h-full items-center justify-center rounded-xl border border-dashed text-sm text-gray-400">
      {text}
    </div>
  );
}

// Numer wersji = która z kolei to odpowiedź AI w czacie (1, 2, 3...).
function versionNumber(messages: ChatMessage[], messageId: string) {
  const assistantIds = messages.filter((m) => m.role === "assistant").map((m) => m.id);
  return assistantIds.indexOf(messageId) + 1;
}
