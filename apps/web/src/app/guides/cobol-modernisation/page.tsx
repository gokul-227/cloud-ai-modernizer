import { GuideView } from "@/components/public/GuideView";
import { getGuide } from "@/lib/guides";
import { publicMetadata } from "@/lib/publicPages";

export const metadata = publicMetadata("/guides/cobol-modernisation/");

export default function Page() {
  return <GuideView guide={getGuide("cobol-modernisation")} />;
}
