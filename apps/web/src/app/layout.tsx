import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "./providers";

import { BRAND as brand } from "@/components/Brand";

export const metadata: Metadata = {
  title: { default: brand, template: `%s · ${brand}` },
  robots: { index: false, follow: false },
  referrer: "no-referrer",
  description: "Review code, map your architecture and compare cloud options with Cloud AI Modernizer.",
};

// Applies the saved or system colour scheme before first paint to avoid a flash.
const themeScript = `try{const t=localStorage.getItem('acf.theme');if(t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="font-sans">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
