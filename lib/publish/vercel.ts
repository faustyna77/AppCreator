// Minimalny klient Vercel REST API.
// VERCEL_TOKEN: token konta (vercel.com/account/settings/tokens).
// VERCEL_TEAM_ID: zespół, w którym powstają projekty. Konta Hobby też są
// zespołami ("faustyna77s-projects"); bez teamId API szukałoby gdzie indziej.
//
// Dwie drogi wdrożenia:
//   git    projekt podpięty pod repo: każdy push na main = nowe wdrożenie
//          (również Twoje ręczne zmiany w repo). Wymaga, żeby aplikacja Vercel
//          na GitHubie miała dostęp do nowych repozytoriów.
//   files  awaryjnie, gdy Vercel nie widzi repo: wysyłamy pliki prosto do Vercela.
//          Repo na GitHubie i tak dostaje commit, tylko nie wyzwala wdrożenia.
const API = "https://api.vercel.com";

async function vc<T>(path: string, init: RequestInit = {}): Promise<T> {
  const url = new URL(API + path);
  if (process.env.VERCEL_TEAM_ID) url.searchParams.set("teamId", process.env.VERCEL_TEAM_ID);
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${process.env.VERCEL_TOKEN}`,
      "Content-Type": "application/json",
      ...init.headers,
    },
    cache: "no-store",
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new VercelError(res.status, `Vercel ${init.method ?? "GET"} ${path}: ${res.status} ${body.slice(0, 300)}`);
  }
  return (await res.json()) as T;
}

export class VercelError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

type Project = { id: string; name: string; link?: { type: string; repo?: string } };

/** Zwraca projekt (tworzy go, jeśli trzeba) i informację, czy jest podpięty pod git. */
export async function ensureProject(name: string, repoFullName: string) {
  try {
    const project = await vc<Project>(`/v9/projects/${name}`);
    return { project, gitLinked: project.link?.type === "github" };
  } catch (err) {
    if (!(err instanceof VercelError && err.status === 404)) throw err;
  }
  try {
    const project = await vc<Project>("/v11/projects", {
      method: "POST",
      body: JSON.stringify({
        name,
        framework: "vite",
        gitRepository: { type: "github", repo: repoFullName },
      }),
    });
    return { project, gitLinked: true };
  } catch (err) {
    // Najczęściej: aplikacja Vercel na GitHubie ma dostęp tylko do wybranych repo.
    console.warn("Vercel nie może podpiąć repo, wdrażam z plików:", (err as Error).message);
    const project = await vc<Project>("/v11/projects", {
      method: "POST",
      body: JSON.stringify({ name, framework: "vite" }),
    });
    return { project, gitLinked: false };
  }
}

/** Wdrożenie z plików (droga awaryjna). Zwraca ID wdrożenia. */
export async function deployFiles(projectName: string, files: Record<string, string>) {
  const deployment = await vc<{ id: string }>("/v13/deployments", {
    method: "POST",
    body: JSON.stringify({
      name: projectName,
      project: projectName,
      target: "production",
      projectSettings: { framework: "vite" },
      files: Object.entries(files).map(([file, data]) => ({ file, data })),
    }),
  });
  return deployment.id;
}

export type DeployState = "QUEUED" | "BUILDING" | "READY" | "ERROR" | "CANCELED" | "PENDING";

type Deployment = {
  uid?: string;
  id?: string;
  readyState?: DeployState;
  state?: DeployState;
  meta?: { githubCommitSha?: string };
};

/**
 * Stan wdrożenia: po ID (droga "files") albo po commicie (droga "git", bo
 * wdrożenie tworzy webhook GitHuba i nie znamy jego ID z góry).
 * "PENDING" = Vercel jeszcze nie zauważył commita.
 */
export async function deploymentState(
  projectId: string,
  ref: { deploymentId?: string | null; commitSha?: string | null },
): Promise<DeployState> {
  if (ref.deploymentId) {
    const d = await vc<Deployment>(`/v13/deployments/${ref.deploymentId}`);
    return d.readyState ?? "QUEUED";
  }
  const { deployments } = await vc<{ deployments: Deployment[] }>(
    `/v6/deployments?projectId=${projectId}&limit=10`,
  );
  const d = deployments.find((x) => x.meta?.githubCommitSha === ref.commitSha);
  return d?.state ?? d?.readyState ?? "PENDING";
}

/**
 * Publiczny adres: domena produkcyjna projektu (np. nazwa.vercel.app).
 * NIE adres pojedynczego wdrożenia: te są domyślnie chronione logowaniem Vercela.
 */
export async function productionDomain(projectId: string) {
  const { domains } = await vc<{ domains: { name: string }[] }>(`/v9/projects/${projectId}/domains`);
  const name = domains.find((d) => d.name.endsWith(".vercel.app"))?.name ?? domains[0]?.name;
  return name ? `https://${name}` : null;
}
