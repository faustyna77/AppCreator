// Błędy w server actions a produkcja.
//
// W trybie produkcyjnym Next.js celowo NIE przekazuje przeglądarce treści błędów
// rzuconych w server action. Mógłby tam być np. fragment zapytania SQL albo
// token. Przeglądarka dostaje tylko ogólny komunikat i "digest" (numer w logach).
// Lokalnie (next dev) treść widać, więc ten problem wychodzi dopiero po wdrożeniu.
//
// Dlatego dzielimy błędy na dwa rodzaje:
//   UserError     komunikat dla użytkownika ("Poczekaj na odpowiedź...")
//                 → wraca jako wynik { error }, a nie jako wyjątek
//   każdy inny    nieprzewidziany → do logów serwera, użytkownik widzi ogólny tekst
export class UserError extends Error {}

export type ActionResult = { error: string } | { error?: undefined };

export async function asResult(fn: () => Promise<void>): Promise<ActionResult> {
  try {
    await fn();
    return {};
  } catch (err) {
    if (err instanceof UserError) return { error: err.message };
    console.error(err);
    return { error: "Coś poszło nie tak po stronie serwera. Spróbuj ponownie." };
  }
}
