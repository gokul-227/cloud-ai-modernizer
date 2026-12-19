import { publicMetadata } from "@/lib/publicPages";

export const metadata = publicMetadata("/login/");

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return children;
}
