// Rejestr rozpoczętych generowań: messageId wiadomości użytkownika, dla których
// serwer już zawołał model.
//
// Używają go dwa miejsca:
//   - app/api/stream-reply/route.ts: jedno generowanie na wiadomość (koszty!)
//   - app/chats/[id]/actions.ts: odpowiedź AI wolno zapisać tylko wtedy, gdy
//     generowanie naprawdę ruszyło. Inaczej każdy mógłby wpisać do czatu
//     dowolną "odpowiedź AI".
//
// Do kroku 11 był to Set w pamięci procesu. To działało na jednym serwerze, ale
// na Vercelu każde żądanie może trafić do innej kopii aplikacji, z inną pamięcią.
// Dlatego rejestr siedzi teraz w bazie (tabela GenerationClaim), tak jak w oryginale.
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

// maxDuration w /api/stream-reply to 300 s. Starsze zgłoszenie nie może już
// należeć do trwającego generowania.
const STALE_AFTER_MS = 6 * 60 * 1000;

/** Zwraca true, jeśli to pierwsze zgłoszenie tej wiadomości. */
export async function claimGeneration(messageId: string): Promise<boolean> {
  try {
    await prisma.generationClaim.create({ data: { messageId } });
    return true;
  } catch (err) {
    // P2002 = naruszenie unikalności: ktoś już zgłosił tę wiadomość.
    // Baza rozstrzyga to atomowo, więc dwa równoczesne żądania nie przejdą oba.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      // Wyjątek: zgłoszenie starsze niż najdłuższe możliwe generowanie to
      // pozostałość po żądaniu, które urwało się, zanim stream w ogóle ruszył
      // (wtedy nikt go nie zwolnił). Przejmujemy je jednym UPDATE z warunkiem,
      // więc też atomowo: z dwóch równoczesnych prób wygra jedna.
      const takenOver = await prisma.generationClaim.updateMany({
        where: { messageId, createdAt: { lt: new Date(Date.now() - STALE_AFTER_MS) } },
        data: { createdAt: new Date() },
      });
      return takenOver.count === 1;
    }
    throw err;
  }
}

export async function hasGenerationClaim(messageId: string): Promise<boolean> {
  return (await prisma.generationClaim.count({ where: { messageId } })) > 0;
}

// Zwolnienie zgłoszenia, gdy generowanie się NIE udało (np. zły klucz,
// brak środków, zamknięta karta). Bez tego czat utknąłby na zawsze z 409.
export async function releaseGeneration(messageId: string) {
  await prisma.generationClaim.deleteMany({ where: { messageId } });
}
