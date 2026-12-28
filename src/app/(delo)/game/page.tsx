import { Tablet } from "@/delo/ui/Tablet";
import { OWN_ORIGIN } from "@/lib/home";

export default function GamePage() {
  return (
    <>
      <link rel="preconnect" href={OWN_ORIGIN} crossOrigin="anonymous" />
      <Tablet />
    </>
  );
}
