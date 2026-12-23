"use client";

import { useState, type FormEvent } from "react";
import type { Dictionary } from "./content";
import { CONTACT_EMAIL, type Locale } from "./i18n";

type Status = "idle" | "sending" | "sent" | "failed" | "invalid";

export function PilotForm({ copy, locale }: { copy: Dictionary["pilot"]["form"]; locale: Locale }) {
  const [status, setStatus] = useState<Status>("idle");
  const [replyTo, setReplyTo] = useState("");
  const [mailto, setMailto] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.checkValidity()) {
      setStatus("invalid");
      form.querySelector<HTMLElement>(":invalid")?.focus();
      return;
    }
    const values = Object.fromEntries(new FormData(form)) as Record<string, string>;
    const body = [`${copy.name}: ${values.name}`, `${copy.email}: ${values.email}`, `${copy.organisation}: ${values.organisation || "-"}`, `${copy.interest} ${values.interest}`, "", values.message].join("\n");
    setMailto(`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(copy.subject)}&body=${encodeURIComponent(body)}`);
    setReplyTo(values.email);
    setStatus("sending");
    try {
      const response = await fetch("/api/pilot", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...values, locale }) });
      if (!response.ok) throw new Error(String(response.status));
      form.reset();
      setStatus("sent");
    } catch {
      setStatus("failed");
    }
  }

  return (
    <form className="pilot-form" onSubmit={submit} noValidate>
      <label htmlFor="pilot-name">{copy.name}<input id="pilot-name" name="name" autoComplete="name" required maxLength={120} /></label>
      <label htmlFor="pilot-email">{copy.email}<input id="pilot-email" name="email" type="email" autoComplete="email" required maxLength={200} /></label>
      <label htmlFor="pilot-organisation"><span>{copy.organisation} <small>({copy.optional})</small></span><input id="pilot-organisation" name="organisation" autoComplete="organization" maxLength={160} /></label>
      <label htmlFor="pilot-interest">{copy.interest}
        <select id="pilot-interest" name="interest">{copy.interests.map((item) => <option key={item}>{item}</option>)}</select>
      </label>
      <label className="wide" htmlFor="pilot-message">{copy.message}<textarea id="pilot-message" name="message" rows={5} required maxLength={4000} /></label>
      {/* Hidden from people; a filled value marks an automated submission. */}
      <label className="trap" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
      <div className="wide send">
        <button className="button course" type="submit" disabled={status === "sending"} aria-busy={status === "sending"}>{status === "sending" ? copy.sending : copy.send}</button>
        <p>{copy.privacy}</p>
      </div>
      <div className="wide" role="status">
        {status === "invalid" && <p className="notice">{copy.invalid}</p>}
        {status === "sent" && <p className="notice">{copy.sent.replace("{email}", replyTo)}</p>}
        {status === "failed" && <p className="notice">{copy.failed} <a href={mailto}>{copy.openMail}</a> ({CONTACT_EMAIL})</p>}
      </div>
    </form>
  );
}
