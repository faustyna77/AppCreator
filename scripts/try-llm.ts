// Ćwiczenie: pierwsze wywołanie modelu AI, bez przeglądarki.
// Uruchom: pnpm tsx --env-file=.env scripts/try-llm.ts "kalkulator napiwków"
//
// Pokazuje trzy rzeczy, na których stoi cała aplikacja:
//   1. wiadomości: [system, user] → model
//   2. streaming: tekst przychodzi kawałkami (tokenami), nie w całości na końcu
//   3. parsowanie: z markdownu wycinamy pliki
import { mkdirSync, writeFileSync } from "node:fs";
import Together from "together-ai";
import { extractCodeFiles, extractProse } from "../lib/code-blocks";
import { DEFAULT_MODEL } from "../lib/models";
import { SYSTEM_PROMPT } from "../lib/prompts";

const prompt = process.argv[2] ?? "Prosty kalkulator napiwków z suwakiem procentów";

async function main() {
  // Klient sam czyta TOGETHER_API_KEY ze zmiennych środowiskowych.
  const together = new Together();

  console.log(`Model: ${DEFAULT_MODEL}\nPrompt: ${prompt}\n${"-".repeat(60)}`);
  const startedAt = Date.now();
  let firstTokenAt = 0;
  let fullText = "";

  // 1. Historia rozmowy. Na razie dwie wiadomości, w czacie będzie ich więcej.
  const stream = await together.chat.completions.create({
    model: DEFAULT_MODEL,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: prompt },
    ],
    stream: true, // 2. chcemy dostawać tekst na bieżąco
    temperature: 0.4, // niżej = bardziej przewidywalny kod (oryginał też 0.4)
    max_tokens: 12000,
    reasoning: { enabled: false }, // bez "myślenia na głos": szybciej, taniej
  });

  for await (const chunk of stream) {
    const delta = chunk.choices[0]?.delta?.content ?? "";
    if (delta && !firstTokenAt) firstTokenAt = Date.now();
    fullText += delta;
    process.stdout.write(delta); // widzisz tokeny tak, jak przychodzą
  }

  const seconds = (ms: number) => (ms / 1000).toFixed(1) + "s";
  console.log(`\n${"-".repeat(60)}`);
  console.log(`Pierwszy token po: ${seconds(firstTokenAt - startedAt)}`);
  console.log(`Całość po:         ${seconds(Date.now() - startedAt)}`);

  // 3. Parsowanie: to samo zrobi serwer po zakończeniu streamu (krok 6).
  const files = extractCodeFiles(fullText);
  console.log(`\nOpis od modelu: ${extractProse(fullText)}`);
  console.log(`Wycięte pliki (${files.length}):`);
  for (const f of files) {
    console.log(`  ${f.path}  (${f.language}, ${f.code.split("\n").length} linii)`);
  }

  // Zapis surowej odpowiedzi, żeby można było ją spokojnie obejrzeć.
  mkdirSync("tmp", { recursive: true });
  writeFileSync("tmp/last-response.md", fullText);
  console.log("\nSurowa odpowiedź zapisana w tmp/last-response.md");
}

main();
