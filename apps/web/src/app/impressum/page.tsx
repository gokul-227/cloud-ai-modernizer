import { Imprint } from "@/components/public/Imprint";
import { publicMetadata } from "@/lib/publicPages";
export const metadata = publicMetadata("/impressum/");
export default function Page() { return <Imprint />; }
