// Modele AI do wyboru (identyfikatory z Together AI).
// Oryginał trzyma to samo w lib/constants.ts. Pierwszy model to domyślny.
export const MODELS = [
  { label: "DeepSeek V4.1 Flash", value: "deepseek-ai/DeepSeek-V4.1-Flash" },
  { label: "GLM 5.3", value: "zai-org/GLM-5.3" },
  { label: "Qwen3 Coder 480B", value: "Qwen/Qwen3-Coder-480B-A35B-Instruct-FP8" },
] as const;

export const DEFAULT_MODEL = MODELS[0].value;

// Zwraca model tylko, jeśli jest na liście. Każdy model przychodzący od
// przeglądarki MUSI przejść przez tę funkcję: inaczej ktoś mógłby wysłać
// dowolny (np. najdroższy) model i płacić Twoim kluczem.
export function resolveModel(model: unknown): string | null {
  return MODELS.some((m) => m.value === model) ? (model as string) : null;
}

// ── Własny model przez OpenRouter ──────────────────────────────────────────
// OpenRouter to jedno API do setek modeli (Claude, GPT, Gemini, Llama...).
// Użytkownik podaje własny klucz i identyfikator modelu, np. "qwen/qwen3-coder".
// Płaci wtedy ze swojego konta OpenRouter, nie z naszego klucza Together.
export const OPENROUTER_BASE_URL = "https://openrouter.ai/api";

export type Provider = "together" | "openrouter";

// Model z OpenRouter nie przejdzie przez listę MODELS (może być dowolny),
// więc sprawdzamy przynajmniej kształt: "autor/nazwa", bez dziwnych znaków.
// "~" na początku to aliasy OpenRouter (np. "~z-ai/glm-latest"), ":free" to darmowe warianty.
// Koszt i tak ponosi właściciel klucza, więc lista dozwolonych nie jest potrzebna.
export function resolveOpenRouterModel(model: unknown): string | null {
  return typeof model === "string" &&
    model.length <= 100 &&
    /^~?[a-z0-9][\w.-]*\/[\w.:-]+$/i.test(model)
    ? model
    : null;
}
