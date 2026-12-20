// Jedno wspólne połączenie z bazą dla całej aplikacji.
//
// Dlaczego ta sztuczka z globalThis? W trybie `pnpm dev` Next.js przeładowuje
// moduły po każdej zmianie w kodzie. Bez niej każde przeładowanie tworzyłoby
// nowego klienta, a każdy klient otwiera własną pulę połączeń, aż Postgres
// zgłosi "too many connections". Trzymamy klienta w globalThis, który
// przeładowania przetrwa. (Oryginał robi to samo w lib/prisma.ts.)
import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
