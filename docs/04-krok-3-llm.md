# Krok 3: pierwsze wywołanie modelu AI

```bash
pnpm tsx --env-file=.env scripts/try-llm.ts "twój pomysł na aplikację"
# surowa odpowiedź: tmp/last-response.md
```

## Pliki

| Plik | Rola |
|---|---|
| `lib/prompts.ts` | prompt systemowy: zasady pisania kodu + lista dozwolonych bibliotek |
| `lib/models.ts` | lista modeli i `resolveModel()` (biała lista) |
| `lib/code-blocks.ts` | parser: markdown → `[{ path, language, code }]` |
| `scripts/try-llm.ts` | ćwiczenie: wywołanie, streaming, parsowanie w terminalu |

## Jak rozmawia się z modelem

Model nie pamięta niczego między wywołaniami. Za każdym razem wysyłamy mu
**całą rozmowę** jako listę wiadomości:

```ts
messages: [
  { role: "system",    content: SYSTEM_PROMPT },   // zasady gry
  { role: "user",      content: "kalkulator" },    // prośba
  { role: "assistant", content: "```tsx{path=...}" }, // jego poprzednia odpowiedź
  { role: "user",      content: "dodaj tryb ciemny" }, // kolejna prośba
]
```

Dlatego w bazie trzymamy wszystkie wiadomości z `position`: przy kolejnej prośbie
składamy z nich tę listę. Oryginał przy długich rozmowach wycina stare bloki kodu,
żeby nie płacić za tokeny (`optimizeMessagesForTokens`).

## Streaming

Z `stream: true` odpowiedź przychodzi kawałkami (tokenami). Pierwszy kawałek jest
po ~0,6 s, całość po kilku sekundach. Bez streamingu użytkownik patrzyłby na
pusty ekran aż do końca generowania. W aplikacji te same kawałki popłyną z serwera
do przeglądarki (krok 5).

## Prompt systemowy to kontrakt z podglądem

Trzy miejsca muszą się zgadzać, inaczej aplikacja się nie uruchomi:

1. **Format bloków** `{path=...}` ↔ regex w `lib/code-blocks.ts`
2. **Lista bibliotek** `PREVIEW_DEPENDENCIES` ↔ co zainstaluje Sandpack (krok 7)
3. **Punkt wejścia** `src/App.tsx` z `export default` ↔ jak Sandpack uruchomi aplikację

Dlatego lista bibliotek jest jedną stałą w kodzie, z której korzysta i prompt,
i (w kroku 7) podgląd. Oryginał robi tak samo z `PREVIEW_DEPS`.

## Parametry wywołania

- `temperature: 0.4` – mniej losowości, bardziej przewidywalny kod
- `max_tokens` – twardy limit długości (i kosztu) odpowiedzi
- `reasoning: { enabled: false }` – model nie "myśli na głos" przed odpowiedzią:
  szybciej i taniej, a przy małych aplikacjach jakość jest podobna
