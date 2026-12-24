import { Imprint } from "@/components/public/Imprint";
import { publicMetadata } from "@/lib/publicPages";
// The older address keeps working; search engines are pointed at /impressum/.
export const metadata = publicMetadata("/impressum/");
export default function Page() { return <Imprint />; }
