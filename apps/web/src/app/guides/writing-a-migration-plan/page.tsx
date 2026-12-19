import { GuideView } from "@/components/public/GuideView";
import { getGuide } from "@/lib/guides";
import { publicMetadata } from "@/lib/publicPages";

export const metadata = publicMetadata("/guides/writing-a-migration-plan/");

export default function Page() {
  return <GuideView guide={getGuide("writing-a-migration-plan")} />;
}
