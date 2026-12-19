import { GuideView } from "@/components/public/GuideView";
import { getGuide } from "@/lib/guides";
import { publicMetadata } from "@/lib/publicPages";

export const metadata = publicMetadata("/guides/modernising-etl-data-pipelines/");

export default function Page() {
  return <GuideView guide={getGuide("modernising-etl-data-pipelines")} />;
}
