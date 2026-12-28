import { Phone } from "@/delo/ui/Phone";
import { OWN_ORIGIN } from "@/lib/home";

export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return (
    <>
      <link rel="preconnect" href={OWN_ORIGIN} crossOrigin="anonymous" />
      <Phone code={code.replace(/\D/g, "").slice(0, 5)} />
    </>
  );
}
