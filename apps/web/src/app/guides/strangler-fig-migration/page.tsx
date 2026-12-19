import { GuideView } from "@/components/public/GuideView";
import { getGuide } from "@/lib/guides";
import { publicMetadata } from "@/lib/publicPages";

export const metadata = publicMetadata("/guides/strangler-fig-migration/");

export default function Page() {
  return <GuideView guide={getGuide("strangler-fig-migration")} />;
}
