import { Player } from "@/bunker/ui/Player";

export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <Player code={code.replace(/\D/g, "").slice(0, 5)} />;
}
