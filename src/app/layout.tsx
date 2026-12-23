import type { Metadata } from "next";
import { cookies } from "next/headers";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "IDC Task", template: "%s · IDC Task" },
  icons: { icon: "/logo.svg" },
};

// Follows the OS theme when the user picked "system".
const systemThemeScript = `try{if(matchMedia('(prefers-color-scheme: dark)').matches)document.documentElement.classList.add('dark')}catch(e){}`;

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const store = await cookies();
  const theme = store.get("theme")?.value ?? "system";
  const lang = store.get("lang")?.value === "en" ? "en" : "vi";
  return (
    <html
      lang={lang}
      className={theme === "dark" ? "dark" : ""}
      suppressHydrationWarning
    >
      <head>
        {theme === "system" && (
          <script dangerouslySetInnerHTML={{ __html: systemThemeScript }} />
        )}
      </head>
      <body>{children}</body>
    </html>
  );
}
