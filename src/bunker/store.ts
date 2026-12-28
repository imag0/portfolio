import { openTable } from "@/lib/table";
import type { Claim, Inbox, Room } from "./engine";

const table = openTable<Room, Inbox, Claim>({ prefix: "bunker2", ttl: 6 * 3600, game: "bunker-room", box: "bunker-inbox", claim: "bunker-claim" });

export const { load: loadRoom, save: saveRoom, loadBox, loadBoxes, saveBox, loadClaim, saveClaim, loadMail } = table;
