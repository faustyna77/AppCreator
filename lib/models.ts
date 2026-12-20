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
