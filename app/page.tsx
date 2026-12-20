// Strona główna (URL "/"). Plik app/page.tsx = trasa "/".
// W kroku 4 formularz zacznie naprawdę tworzyć czat (odpowiednik
// app/(main)/prompt-form.tsx z oryginału). Na razie to tylko wygląd.
export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col items-center justify-center px-4">
      <h1 className="text-center text-4xl font-bold tracking-tight sm:text-5xl">
        Zamień pomysł w <span className="text-blue-600">aplikację</span>
      </h1>
      <p className="mt-4 text-center text-gray-500">
        Opisz, co chcesz zbudować, a AI napisze kod i od razu go uruchomi.
      </p>

      <form className="mt-10 w-full">
        <textarea
          name="prompt"
          rows={4}
          placeholder="Np. kalkulator napiwków z suwakiem procentów"
          className="w-full resize-none rounded-xl border border-gray-300 bg-white p-4 shadow-sm outline-none focus:border-blue-500"
        />
        <button
          type="submit"
          disabled
          className="mt-3 w-full rounded-xl bg-blue-600 px-4 py-3 font-medium text-white disabled:opacity-50"
        >
          Generuj (działa od kroku 4)
        </button>
      </form>
    </main>
  );
}
