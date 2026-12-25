import { Phone } from "@/delo/ui/Phone";

export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <Phone code={code.replace(/\D/g, "").slice(0, 5)} />;
}
