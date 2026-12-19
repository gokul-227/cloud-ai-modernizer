import type { Metadata } from "next";

export const origin = "https://ai-software-modernizer.com";
export const pages = {
  "/": "Cloud AI Modernizer",
  "/login/": "Sign in or sign up",
  "/pricing/": "Pricing",
  "/terms/": "Terms",
  "/privacy/": "Privacy notice",
};

export function publicMetadata(path: keyof typeof pages): Metadata {
  const title = pages[path];
  const url = origin + path;
  return {
    title: path === "/" ? { absolute: title } : title,
    alternates: { canonical: url },
    openGraph: { title, url, siteName: pages["/"] },
    robots: { index: true, follow: true },
  };
}
