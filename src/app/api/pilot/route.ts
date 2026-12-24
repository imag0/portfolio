import { NextRequest, NextResponse } from "next/server";
import { CONTACT_EMAIL } from "@/site/i18n";

/**
 * Sends a pilot request to the contact address through Resend.
 * Needs RESEND_API_KEY, and PILOT_FROM set to a sender on a domain verified there.
 * Without them it answers 503 and the form offers a ready-made email instead.
 */
const headers = { "Cache-Control": "no-store" };
const limits = { name: 120, email: 200, organisation: 160, interest: 120, message: 4000, locale: 5 } as const;
type Field = keyof typeof limits;

const reply = (body: object, status: number) => NextResponse.json(body, { status, headers });

function isSameSite(request: NextRequest) {
  try {
    return new URL(request.headers.get("origin") ?? "").host === request.headers.get("host");
  } catch {
    return false;
  }
}

export async function POST(request: NextRequest) {
  if (!isSameSite(request)) return reply({ error: "forbidden" }, 403);

  const raw = await request.text();
  if (raw.length > 16_384) return reply({ error: "too_large" }, 413);

  let input: Record<string, unknown>;
  try {
    input = JSON.parse(raw);
  } catch {
    return reply({ error: "invalid" }, 400);
  }
  if (typeof input !== "object" || input === null) return reply({ error: "invalid" }, 400);
  if (input.website) return reply({ ok: true }, 200);

  const read = (field: Field) => (typeof input[field] === "string" ? input[field].trim().slice(0, limits[field]) : "");
  const oneLine = (field: Field) => read(field).replace(/\s+/g, " ");
  const name = oneLine("name");
  const email = oneLine("email");
  const message = read("message");
  if (!name || !message || !/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(email)) return reply({ error: "invalid" }, 400);

  const key = process.env.RESEND_API_KEY;
  const from = process.env.PILOT_FROM;
  if (!key || !from) return reply({ error: "not_configured" }, 503);

  const organisation = oneLine("organisation");
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: [CONTACT_EMAIL],
        reply_to: email,
        subject: `Pilot request: ${organisation || name}`,
        text: [`Name: ${name}`, `Email: ${email}`, `Organisation: ${organisation || "-"}`, `Interest: ${oneLine("interest") || "-"}`, `Site language: ${oneLine("locale") || "-"}`, "", message].join("\n"),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    return response.ok ? reply({ ok: true }, 200) : reply({ error: "send_failed" }, 502);
  } catch {
    return reply({ error: "send_failed" }, 502);
  }
}
