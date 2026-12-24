# Krok 6: zapis odpowiedzi AI jako wersji aplikacji

## Przepływ

```
 chat-client.tsx (przeglądarka)
   stream .on("end")
     └─ await saveAssistantMessage(chatId, fullText)   ← wygląda jak zwykła funkcja...
                 │  ...ale Next.js wysyła POST /chats/<id> z nagłówkiem Next-Action: <id akcji>
                 ▼
 app/chats/[id]/actions.ts ("use server", działa na serwerze)
   1. ostatnia wiadomość = user? generowanie dla niej wystartowało? (claim)
   2. pliki = pliki poprzedniej wersji + pliki wycięte z nowej odpowiedzi
   3. prisma.message.create({ role: "assistant", content, files })
   4. refresh() → page.tsx czyta bazę od nowa → nowe dane wracają w TEJ SAMEJ odpowiedzi
```

## Server Action czy Route Handler?

| | Route Handler (`route.ts`) | Server Action (`"use server"`) |
|---|---|---|
| Wywołanie | `fetch("/api/...", {...})` | `await mojaFunkcja(arg1, arg2)` |
| Adres URL | sam go wybierasz | generuje Next.js (ukryty ID) |
| Dobre do | streamingu, API dla innych | zapisów wywoływanych z naszego UI |
| Odświeżenie strony | osobny krok | `refresh()` w tej samej odpowiedzi |

W obu przypadkach **każdy może wywołać endpoint ręcznie**. Test w terminalu wysłał
akcję `curl`-em z nagłówkiem `Next-Action`, więc walidacja w akcji jest obowiązkowa.

## Dlaczego każda wersja ma komplet plików

Przy poprawkach model wysyła tylko zmienione pliki. Serwer dokleja do nich pliki
poprzedniej wersji, więc `Message.files` zawsze opisuje **całą** aplikację w tej wersji.
Podgląd dowolnej wersji (krok 7) to odczyt jednej wiadomości, bez sklejania historii.

## Dlaczego pliki wycina serwer

Przeglądarka przysyła tylko tekst odpowiedzi. Listę plików serwer tworzy sam
(`extractCodeFiles`) i nie przyjmuje jej od przeglądarki.

## Uwaga: przeglądarka przysyła tekst odpowiedzi AI

Tak działa oryginał i tak zostawiamy. Ktoś mógłby podmienić tekst, ale tylko we
własnym czacie i tylko raz, zaraz po prawdziwym generowaniu (claim).
Bezpieczniejsza alternatywa: serwer sam zapisuje odpowiedź po końcu streamu w `route.ts`.
