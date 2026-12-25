// Strona główna (URL "/"). To Server Component: sam nie ma interakcji,
// tylko wyświetla nagłówek i osadza interaktywny formularz (Client Component).
import { isAccessCodeRequired } from "@/lib/access";
import PromptForm from "./prompt-form";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col items-center justify-center px-4">
      <h1 className="text-center text-4xl font-bold tracking-tight sm:text-5xl">
        Zamień pomysł w <span className="text-blue-600">aplikację</span>
      </h1>
      <p className="mt-4 text-center text-gray-500">
        Opisz, co chcesz zbudować, a AI napisze kod i od razu go uruchomi.
      </p>

      {/* Serwer wie, czy ACCESS_CODE jest ustawiony; przeglądarka dostaje tylko
          tak/nie, nigdy sam kod. */}
      <PromptForm accessCodeRequired={isAccessCodeRequired()} />
    </main>
  );
}
