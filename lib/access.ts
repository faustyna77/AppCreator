// Ochrona naszego klucza Together na publicznym serwerze (krok 11).
//
// Dwie warstwy:
//   1. Kod dostępu (ACCESS_CODE): bez niego modele Together są niedostępne.
//      Kto nie ma kodu, może używać własnego klucza OpenRouter (wtedy płaci sam).
//   2. Limity: nawet z kodem najwyżej N generowań na godzinę z jednego IP
//      i M na dobę łącznie. Gdy kod wycieknie, rachunek i tak ma sufit.
//
// Lokalnie (bez ACCESS_CODE w .env) kod nie jest wymagany, ale limity działają.
import { timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";

export const ACCESS_CODE_HEADER = "x-access-code";

export function isAccessCodeRequired() {
  return Boolean(process.env.ACCESS_CODE);
}

/** null = w porządku; inaczej odpowiedź z błędem do zwrócenia. */
export function checkAccessCode(request: Request): Response | null {
  const problem = accessCodeProblem(request.headers.get(ACCESS_CODE_HEADER));
  if (!problem) return null;
  return new Response(problem.message, { status: problem.status });
}

// Wersja dla server actions (tam nie ma nagłówków żądania, kod przychodzi jako argument).
export function accessCodeProblem(given: unknown): { status: 401 | 403; message: string } | null {
  const expected = process.env.ACCESS_CODE;
  if (!expected) return null;
  if (typeof given !== "string" || !given) return { status: 401, message: "Podaj kod dostępu" };
  // timingSafeEqual porównuje w stałym czasie. Zwykłe === kończy na pierwszej
  // różnicy, więc po czasie odpowiedzi dałoby się zgadywać kod znak po znaku.
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { status: 403, message: "Nieprawidłowy kod dostępu" };
  }
  return null;
}

// Adres IP klienta. Na Vercelu ustawia go ich proxy w x-forwarded-for
// (pierwszy adres na liście). Lokalnie nagłówka nie ma, więc "local".
function clientIp(request: Request) {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** Liczy i zapisuje jedno generowanie. null = w limicie; inaczej odpowiedź 429. */
export async function checkRateLimit(request: Request): Promise<Response | null> {
  const perIpHour = Number(process.env.RATE_LIMIT_PER_IP_HOUR ?? 10);
  const globalDay = Number(process.env.RATE_LIMIT_GLOBAL_DAY ?? 100);
  const ipKey = `ip:${clientIp(request)}`;
  const now = Date.now();

  const [ipCount, globalCount] = await Promise.all([
    prisma.rateLimitHit.count({
      where: { key: ipKey, createdAt: { gt: new Date(now - HOUR) } },
    }),
    prisma.rateLimitHit.count({
      where: { key: "global", createdAt: { gt: new Date(now - DAY) } },
    }),
  ]);
  if (ipCount >= perIpHour) {
    return new Response(
      `Limit: ${perIpHour} generowań na godzinę. Spróbuj później albo użyj własnego klucza OpenRouter.`,
      { status: 429 },
    );
  }
  if (globalCount >= globalDay) {
    return new Response(
      "Dzienny limit aplikacji wyczerpany. Wróć jutro albo użyj własnego klucza OpenRouter.",
      { status: 429 },
    );
  }

  // UPROSZCZENIE: między liczeniem a zapisem dwa żądania naraz mogą oba przejść.
  // Przy takich limitach to najwyżej jedno generowanie ponad, więc wystarczy.
  await prisma.rateLimitHit.createMany({
    data: [{ key: ipKey }, { key: "global" }],
  });
  // Sprzątanie starych wpisów, żeby tabela nie rosła bez końca.
  await prisma.rateLimitHit.deleteMany({ where: { createdAt: { lt: new Date(now - DAY) } } });
  return null;
}
