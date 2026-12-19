import { GuideView } from "@/components/public/GuideView";
import { getGuide } from "@/lib/guides";
import { publicMetadata } from "@/lib/publicPages";

export const metadata = publicMetadata("/guides/python-2-to-3-checklist/");

export default function Page() {
  return <GuideView guide={getGuide("python-2-to-3-checklist")} />;
}
