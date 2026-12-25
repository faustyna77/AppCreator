"use client";
// Pasek nad podglądem: "Opublikuj tę wersję" + stan wdrożenia na Vercelu.
import { useEffect, useState, useTransition } from "react";
import { getAccessCode, saveAccessCode } from "@/lib/browser-secrets";
import { getPublishStatus, publishVersion } from "./publish-actions";

type DeployState = Awaited<ReturnType<typeof getPublishStatus>>;

export type PublishInfo = {
  publishedUrl: string | null;
  publishedRepo: string | null;
  publishedMessageId: string | null;
  publishedAt: Date | null;
};

export default function PublishBar({
  chatId,
  versionId,
  versionLabel,
  publishedLabel,
  info,
  accessCodeRequired,
}: {
  chatId: string;
  versionId: string; // wersja pokazana teraz w panelu
  versionLabel: string; // "Wersja 2"
  publishedLabel: string | null; // "Wersja 1", jeśli coś już opublikowano
  info: PublishInfo;
  accessCodeRequired: boolean;
}) {
  const [isPending, startPublishing] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [askCode, setAskCode] = useState(false);
  const [code, setCode] = useState("");
  const [state, setState] = useState<DeployState>(null);

  // Po każdej publikacji (zmienia się publishedAt) pytamy serwer o stan
  // wdrożenia co 4 s, aż Vercel skończy. Tzw. polling: prosty i wystarczający,
  // bo budowanie trwa kilkadziesiąt sekund.
  const publishedAt = info.publishedAt?.toString();
  useEffect(() => {
    if (!publishedAt) return;
    let stopped = false;
    let tries = 0;
    async function poll() {
      const s = await getPublishStatus(chatId).catch(() => null);
      if (stopped) return;
      setState(s);
      const finished = s === "READY" || s === "ERROR" || s === "CANCELED";
      if (!finished && ++tries < 75) setTimeout(poll, 4000); // najwyżej ~5 min
    }
    poll();
    return () => {
      stopped = true;
    };
  }, [chatId, publishedAt]);

  function publish(withCode?: string) {
    const accessCode = withCode ?? (accessCodeRequired ? getAccessCode() : null);
    if (accessCodeRequired && !accessCode) {
      setAskCode(true);
      return;
    }
    setError(null);
    setState(null);
    startPublishing(async () => {
      try {
        const result = await publishVersion(chatId, versionId, accessCode);
        if (result.error) throw new Error(result.error);
        if (withCode) saveAccessCode(withCode, true);
        setAskCode(false);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Publikacja się nie udała");
      }
    });
  }

  const building = isPending || (info.publishedAt && state !== "READY" && state !== "ERROR" && state !== "CANCELED");

  return (
    <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border bg-white px-3 py-2 text-sm">
      <button
        onClick={() => publish()}
        disabled={isPending}
        className="rounded-lg bg-gray-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-700 disabled:opacity-50"
      >
        {isPending ? "Publikuję..." : `Opublikuj: ${versionLabel}`}
      </button>

      {info.publishedUrl && !isPending && (
        <span className="flex flex-wrap items-center gap-x-2 text-xs text-gray-600">
          <StateDot state={state} />
          {publishedLabel ?? "Opublikowano"}
          {state === "READY" && (
            <a href={info.publishedUrl} target="_blank" rel="noreferrer" className="font-medium text-blue-600 hover:underline">
              {info.publishedUrl.replace("https://", "")}
            </a>
          )}
          {building && state !== "READY" && <span>· Vercel buduje ({stateLabel(state)})...</span>}
          {state === "ERROR" && <span className="text-red-600">· budowanie nie wyszło (zobacz logi w Vercelu)</span>}
          {info.publishedRepo && (
            <a href={`https://github.com/${info.publishedRepo}`} target="_blank" rel="noreferrer" className="text-gray-500 hover:underline">
              · repo
            </a>
          )}
        </span>
      )}

      {askCode && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (code.trim()) publish(code.trim());
          }}
          className="flex w-full items-center gap-2"
        >
          <input
            type="password"
            autoComplete="off"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Kod dostępu (wymagany do publikacji)"
            className="flex-1 rounded-lg border border-gray-300 px-3 py-1.5 text-xs outline-none focus:border-blue-500"
          />
          <button className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs text-white">OK</button>
        </form>
      )}
      {error && <p className="w-full text-xs text-red-600">{error}</p>}
    </div>
  );
}

function stateLabel(state: DeployState) {
  const labels: Record<string, string> = { QUEUED: "w kolejce", BUILDING: "trwa", PENDING: "czekam na start" };
  return labels[state ?? "PENDING"] ?? "trwa";
}

function StateDot({ state }: { state: DeployState }) {
  const color =
    state === "READY" ? "bg-green-500" : state === "ERROR" || state === "CANCELED" ? "bg-red-500" : "animate-pulse bg-amber-400";
  return <span className={`inline-block h-2 w-2 rounded-full ${color}`} />;
}
