import { HomePage } from "@/site/HomePage";
import { pageMetadata } from "@/site/metadata";

export const metadata = pageMetadata("en", "home");

export default function Page() {
  return <HomePage locale="en" />;
}
