import { brandColors } from "@/lib/brandColors";
import type { Metadata, Viewport } from "next";
import { ViewTransition } from "react";
import "./globals.css";
import "./look.css";
import "./journeys.css";
import { Providers } from "./providers";

import { BRAND as brand } from "@/components/Brand";

export const viewport: Viewport = { themeColor: brandColors.primary };

export const metadata: Metadata = {
  icons: {
    icon: ["light", "dark"].flatMap(theme => [32, 48].map(size => ({
      url: `/${theme}-${size}.png`, sizes: `${size}x${size}`, media: `(prefers-color-scheme: ${theme})`,
    }))),
    apple: "/light-180.png",
  },
  title: { default: brand, template: `%s · ${brand}` },
  robots: { index: false, follow: false },
  referrer: "no-referrer",
  description: "Review code, map your architecture and compare cloud options with AI Software Modernizer.",
};

// Marketing pages start in light mode; an explicit saved choice still wins.
const themeScript = `try{const t=localStorage.getItem('acf.theme');const p=location.pathname;const appArea=p.startsWith('/app')||p.startsWith('/staff');if(t==='dark'||((t==='auto'||(!t&&appArea))&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="font-sans">
        <Providers><ViewTransition>{children}</ViewTransition></Providers>
      </body>
    </html>
  );
}
