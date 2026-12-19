import { GuideView } from "@/components/public/GuideView";
import { getGuide } from "@/lib/guides";
import { publicMetadata } from "@/lib/publicPages";

export const metadata = publicMetadata("/guides/java-8-to-17-checklist/");

export default function Page() {
  return <GuideView guide={getGuide("java-8-to-17-checklist")} />;
}
