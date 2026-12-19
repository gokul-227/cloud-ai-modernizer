import { GuideView } from "@/components/public/GuideView";
import { getGuide } from "@/lib/guides";
import { publicMetadata } from "@/lib/publicPages";

export const metadata = publicMetadata("/guides/dotnet-framework-to-dotnet-checklist/");

export default function Page() {
  return <GuideView guide={getGuide("dotnet-framework-to-dotnet-checklist")} />;
}
