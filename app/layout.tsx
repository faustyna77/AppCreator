// Root layout: obejmuje KAŻDĄ stronę aplikacji. Renderuje <html> i <body>.
// To Server Component (domyślnie w App Routerze): działa na serwerze,
// do przeglądarki trafia gotowy HTML.
import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "./providers";

export const metadata: Metadata = {
  title: "AppCreator",
  description: "Opisz aplikację, a AI ją napisze.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pl">
      <body className="min-h-screen bg-gray-50 text-gray-900 antialiased">
        {/* Providers jest Client Componentem, ale może owijać Server Components. */}
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
