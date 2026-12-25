"use server";
// Publikacja wersji aplikacji: repo na GitHubie + hosting na Vercelu.
//
//   przycisk "Opublikuj" → publishVersion()
//     1. GitHub: repo (prywatne, zakładane przy pierwszej publikacji)
//     2. Vercel: projekt podpięty pod repo (albo bez gita, awaryjnie)
//     3. GitHub: commit z kompletem plików tej wersji
//        → webhook → Vercel buduje (`npm install && vite build`)
//   przeglądarka co kilka sekund pyta getPublishStatus(), aż wdrożenie będzie gotowe
//
// Publikacja działa na koncie WŁAŚCICIELKI aplikacji (jej tokeny), więc wymaga
// kodu dostępu, tak jak modele Together.
import { refresh } from "next/cache";
import { asResult, UserError } from "@/lib/action-result";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { accessCodeProblem } from "@/lib/access";
import type { CodeFile } from "@/lib/code-blocks";
import { buildProjectFiles, projectNameFor } from "@/lib/publish/template";
import { commitFiles, ensureRepo, GitHubError } from "@/lib/publish/github";
import {
  deployFiles,
  deploymentState,
  ensureProject,
  productionDomain,
  VercelError,
  type DeployState,
} from "@/lib/publish/vercel";

export async function publishVersion(chatId: string, messageId: string, accessCode: string | null) {
  return asResult(async () => {
    try {
      await publishVersionImpl(chatId, messageId, accessCode);
    } catch (err) {
      // Błędy GitHuba/Vercela to najczęściej sprawa tokenów: mówimy wprost, co poprawić.
      // Pełna treść trafia do logów, użytkownik dostaje wskazówkę bez szczegółów API.
      if (err instanceof GitHubError) {
        console.error(err);
        throw new UserError(
          err.status === 401 || err.status === 403
            ? "GitHub odrzucił token. Potrzebny: All repositories + Administration i Contents: read & write."
            : `GitHub zwrócił błąd ${err.status}. Szczegóły w logach Vercela.`,
        );
      }
      if (err instanceof VercelError) {
        console.error(err);
        throw new UserError(
          err.status === 401 || err.status === 403
            ? "Vercel odrzucił token (VERCEL_TOKEN) albo VERCEL_TEAM_ID jest zły."
            : `Vercel zwrócił błąd ${err.status}. Szczegóły w logach Vercela.`,
        );
      }
      throw err;
    }
  });
}

async function publishVersionImpl(chatId: string, messageId: string, accessCode: string | null) {
  if (typeof chatId !== "string" || typeof messageId !== "string") {
    throw new UserError("Nieprawidłowe dane");
  }
  const denied = accessCodeProblem(accessCode);
  if (denied) throw new UserError(denied.message);
  if (!process.env.GITHUB_TOKEN || !process.env.VERCEL_TOKEN) {
    throw new UserError("Publikacja nie jest skonfigurowana (brak GITHUB_TOKEN / VERCEL_TOKEN)");
  }

  const chat = await prisma.chat.findUnique({ where: { id: chatId } });
  const version = await prisma.message.findFirst({
    where: { id: messageId, chatId, role: "assistant" },
    select: { id: true, files: true, position: true },
  });
  if (!chat || !version) throw new UserError("Nie ma takiej wersji");
  const versionNumber =
    (await prisma.message.count({
      where: { chatId, role: "assistant", position: { lte: version.position } },
    })) || 1;

  // Nazwa raz wymyślona zostaje (tytuł czatu mógłby się kiedyś zmienić).
  const name = chat.publishedRepo?.split("/")[1] ?? projectNameFor(chat.title, chat.id);
  const origin = await requestOrigin();
  const files = buildProjectFiles((version.files as CodeFile[] | null) ?? [], {
    name,
    title: chat.title,
    chatUrl: `${origin}/chats/${chat.id}`,
  });

  const repo = await ensureRepo(name, `AppCreator: ${chat.title}`.slice(0, 300));
  // Projekt Vercel PRZED commitem: wtedy webhook złapie właśnie ten commit.
  const { project, gitLinked } = await ensureProject(name, repo.full_name);
  const commit = await commitFiles(repo, files, `Wersja ${versionNumber}: ${chat.title}`.slice(0, 200));
  const deploymentId = gitLinked ? null : await deployFiles(project.name, files);

  await prisma.chat.update({
    where: { id: chatId },
    data: {
      publishedRepo: repo.full_name,
      vercelProjectId: project.id,
      publishedUrl: await productionDomain(project.id),
      publishedMessageId: version.id,
      publishedCommitSha: commit.sha,
      publishedDeploymentId: deploymentId,
      publishedAt: new Date(),
    },
  });
  refresh();
}

/** Stan ostatniej publikacji. Wywoływane co kilka sekund, dopóki trwa budowanie. */
export async function getPublishStatus(chatId: string): Promise<DeployState | null> {
  if (typeof chatId !== "string") return null;
  const chat = await prisma.chat.findUnique({
    where: { id: chatId },
    select: { vercelProjectId: true, publishedCommitSha: true, publishedDeploymentId: true },
  });
  if (!chat?.vercelProjectId || !process.env.VERCEL_TOKEN) return null;
  return deploymentState(chat.vercelProjectId, {
    deploymentId: chat.publishedDeploymentId,
    commitSha: chat.publishedCommitSha,
  });
}

// Adres naszej aplikacji (do linku w README opublikowanego repo).
async function requestOrigin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3001";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}`;
}
