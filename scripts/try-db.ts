// Ćwiczenie: zapis i odczyt czatu tak, jak zrobi to aplikacja.
// Uruchom: pnpm tsx --env-file=.env scripts/try-db.ts
import { prisma } from "../lib/prisma";

async function main() {
  // 1. Tworzymy czat RAZEM z dwiema wiadomościami w jednym zapytaniu
  //    ("nested write"). Dokładnie to robi oryginał w api/create-chat/route.ts.
  const chat = await prisma.chat.create({
    data: {
      model: "test-model",
      prompt: "kalkulator napiwków",
      title: "Kalkulator napiwków",
      messages: {
        create: [
          { role: "system", content: "Jesteś programistą React...", position: 0 },
          { role: "user", content: "kalkulator napiwków", position: 1 },
        ],
      },
    },
  });
  console.log("Utworzono czat:", chat.id);

  // 2. Odczyt czatu z wiadomościami posortowanymi po kolejności.
  //    Tak będzie ładować strona /chats/[id].
  const loaded = await prisma.chat.findUnique({
    where: { id: chat.id },
    include: { messages: { orderBy: { position: "asc" } } },
  });
  for (const m of loaded!.messages) {
    console.log(`  [${m.position}] ${m.role}: ${m.content}`);
  }

  // 3. Sprzątamy. Dzięki onDelete: Cascade wiadomości znikają razem z czatem.
  await prisma.chat.delete({ where: { id: chat.id } });
  console.log("Usunięto. Wiadomości w bazie:", await prisma.message.count());
}

main().finally(() => prisma.$disconnect());
