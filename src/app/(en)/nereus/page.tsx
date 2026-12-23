import { NereusPage } from "@/site/NereusPage";
import { pageMetadata } from "@/site/metadata";

export const metadata = pageMetadata("en", "nereus");

export default function Page() {
  return <NereusPage locale="en" />;
}
