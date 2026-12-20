import { GuideView } from "@/components/public/GuideView";
import { getGuide } from "@/lib/guides";
import { publicMetadata } from "@/lib/publicPages";

export const metadata = publicMetadata("/guides/angularjs-to-angular-or-react/");

export default function Page() {
  return <GuideView guide={getGuide("angularjs-to-angular-or-react")} />;
}
