import { GuideView } from "@/components/public/GuideView";
import { getGuide } from "@/lib/guides";
import { publicMetadata } from "@/lib/publicPages";

export const metadata = publicMetadata("/guides/assessing-a-legacy-codebase/");

export default function Page() {
  return <GuideView guide={getGuide("assessing-a-legacy-codebase")} />;
}
