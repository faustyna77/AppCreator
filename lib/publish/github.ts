// Minimalny klient GitHub REST API (bez dodatkowych bibliotek, sam fetch).
// Token: GITHUB_TOKEN w zmiennych środowiskowych (fine-grained, uprawnienia
// Administration + Contents: read/write na "All repositories").
//
// Jak wrzucić wiele plików jednym commitem bez `git` na serwerze?
// Git Data API, czyli to samo, co git robi w środku:
//   1. tree   = lista plików (ścieżka + treść)
//   2. commit = tree + rodzic (poprzedni commit) + opis
//   3. ref    = przesunięcie gałęzi main na nowy commit (jak `git push`)
const API = "https://api.github.com";

async function gh<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(API + path, {
    ...init,
    headers: {
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
      ...init.headers,
    },
    cache: "no-store",
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new GitHubError(res.status, `GitHub ${init.method ?? "GET"} ${path}: ${res.status} ${body.slice(0, 200)}`);
  }
  return (res.status === 204 ? null : await res.json()) as T;
}

export class GitHubError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

type Repo = { full_name: string; html_url: string; default_branch: string; owner: { login: string } };

/** Zwraca repo, zakładając je (prywatne), jeśli jeszcze nie istnieje. */
export async function ensureRepo(name: string, description: string): Promise<Repo> {
  const { login } = await gh<{ login: string }>("/user");
  try {
    return await gh<Repo>(`/repos/${login}/${name}`);
  } catch (err) {
    if (!(err instanceof GitHubError && err.status === 404)) throw err;
  }
  // auto_init: GitHub tworzy pierwszy commit (README). Na zupełnie pustym repo
  // Git Data API nie działa, bo nie ma gałęzi, do której można dopiąć commit.
  return gh<Repo>("/user/repos", {
    method: "POST",
    body: JSON.stringify({ name, description, private: true, auto_init: true }),
  });
}

/** Jeden commit z DOKŁADNIE tymi plikami (pliki spoza listy znikają z repo). */
export async function commitFiles(repo: Repo, files: Record<string, string>, message: string) {
  const branch = repo.default_branch;
  const ref = await gh<{ object: { sha: string } }>(`/repos/${repo.full_name}/git/ref/heads/${branch}`);

  // Bez base_tree: drzewo zawiera tylko podane pliki. Każda publikacja to więc
  // dokładnie wybrana wersja aplikacji, bez resztek po poprzednich.
  const tree = await gh<{ sha: string }>(`/repos/${repo.full_name}/git/trees`, {
    method: "POST",
    body: JSON.stringify({
      tree: Object.entries(files).map(([path, content]) => ({
        path,
        mode: "100644", // zwykły plik
        type: "blob",
        content,
      })),
    }),
  });
  const commit = await gh<{ sha: string; html_url: string }>(`/repos/${repo.full_name}/git/commits`, {
    method: "POST",
    body: JSON.stringify({ message, tree: tree.sha, parents: [ref.object.sha] }),
  });
  await gh(`/repos/${repo.full_name}/git/refs/heads/${branch}`, {
    method: "PATCH",
    body: JSON.stringify({ sha: commit.sha }),
  });
  return commit;
}
