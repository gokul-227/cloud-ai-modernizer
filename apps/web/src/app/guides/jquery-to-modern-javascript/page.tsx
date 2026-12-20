import { GuideView } from "@/components/public/GuideView";
import { getGuide } from "@/lib/guides";
import { publicMetadata } from "@/lib/publicPages";

export const metadata = publicMetadata("/guides/jquery-to-modern-javascript/");

export default function Page() {
  return <GuideView guide={getGuide("jquery-to-modern-javascript")} />;
}
