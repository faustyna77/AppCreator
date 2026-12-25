// Rejestr rozpoczętych generowań: messageId wiadomości użytkownika, dla których
// serwer już zawołał model.
//
// Używają go dwa miejsca:
//   - app/api/stream-reply/route.ts: jedno generowanie na wiadomość (koszty!)
//   - app/chats/[id]/actions.ts: odpowiedź AI wolno zapisać tylko wtedy, gdy
//     generowanie naprawdę ruszyło. Inaczej każdy mógłby wpisać do czatu
//     dowolną "odpowiedź AI".
//
// UPROSZCZENIE: Set w pamięci działa dla jednego procesu i znika po restarcie
// serwera. Oryginał trzyma te "claimy" w bazie (tabela RateLimit,
// lib/server-rate-limit.ts), bo na Vercelu działa wiele instancji naraz.
// globalThis: ten sam powód co w lib/prisma.ts (przeładowania w trybie dev).
const g = globalThis as unknown as { generationClaims?: Set<string> };
const claims = (g.generationClaims ??= new Set<string>());

/** Zwraca true, jeśli to pierwsze zgłoszenie tej wiadomości. */
export function claimGeneration(messageId: string): boolean {
  if (claims.has(messageId)) return false;
  claims.add(messageId);
  return true;
}

export function hasGenerationClaim(messageId: string): boolean {
  return claims.has(messageId);
}

// Zwolnienie zgłoszenia, gdy generowanie się NIE udało (np. zły klucz,
// brak środków, zamknięta karta). Bez tego czat utknąłby na zawsze z 409.
export function releaseGeneration(messageId: string) {
  claims.delete(messageId);
}
