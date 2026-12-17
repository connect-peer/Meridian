import { handleOptions, json } from "../_shared/meridian.ts";

const destination = "connectpeer00@gmail.com";
const topics: Record<string, string> = {
  question: "General question",
  account: "Account help",
  feedback: "Feedback",
  technical: "Technical issue",
  safety: "Safety concern",
  other: "Something else",
};

const recentByAddress = new Map<string, number[]>();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_REQUESTS = 4;

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
}

function clientAddress(req: Request) {
  const forwarded = req.headers.get("x-forwarded-for") || "";
  return (req.headers.get("cf-connecting-ip") || forwarded.split(",").pop()?.trim() || "unknown").slice(0, 100);
}

function isRateLimited(address: string) {
  const now = Date.now();
  const recent = (recentByAddress.get(address) || []).filter((time) => now - time < WINDOW_MS);
  if (recent.length >= MAX_REQUESTS) {
    recentByAddress.set(address, recent);
    return true;
  }
  recent.push(now);
  recentByAddress.set(address, recent);
  if (recentByAddress.size > 1000) {
    for (const [key, times] of recentByAddress) {
      if (!times.some((time) => now - time < WINDOW_MS)) recentByAddress.delete(key);
    }
    while (recentByAddress.size > 1000) recentByAddress.delete(recentByAddress.keys().next().value!);
  }
  return false;
}

Deno.serve(async (req) => {
  const options = handleOptions(req);
  if (options) return options;
  if (req.method !== "POST") return json(405, { error: "Use POST." });

  const allowedOrigin = Deno.env.get("MERIDIAN_ALLOWED_ORIGIN") || "https://connect-peer.github.io";
  if (req.headers.get("origin") !== allowedOrigin) return json(403, { error: "This website cannot send the request." });
  if (Number(req.headers.get("content-length") || 0) > 10_000) return json(413, { error: "Message is too long." });

  const rawBody = await req.text();
  if (rawBody.length > 10_000) return json(413, { error: "Message is too long." });
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(rawBody || "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return json(400, { error: "Check your message and try again." });
    body = parsed as Record<string, unknown>;
  } catch {
    return json(400, { error: "Check your message and try again." });
  }

  const name = String(body.name || "").trim().replace(/\s+/g, " ");
  const email = String(body.email || "").trim().toLowerCase();
  const topic = String(body.topic || "");
  const message = String(body.message || "").trim();
  const website = String(body.website || "").trim();

  if (website) return json(200, { ok: true });
  if (!name || name.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || !topics[topic] || !message || message.length > 3000) {
    return json(400, { error: "Check your name, email, and message, then try again." });
  }
  if (isRateLimited(clientAddress(req))) return json(429, { error: "Too many messages were sent. Please wait a few minutes or email Meridian directly." });

  const apiKey = Deno.env.get("BREVO_API_KEY");
  const senderEmail = Deno.env.get("MERIDIAN_BREVO_SENDER_EMAIL");
  if (!apiKey || !senderEmail) return json(503, { error: "The message form is not configured yet. Please email Meridian directly." });

  const safeName = escapeHtml(name);
  const safeEmail = escapeHtml(email);
  const safeMessage = escapeHtml(message).replace(/\r?\n/g, "<br>");
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": apiKey, accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({
      sender: { name: "Meridian Contact Form", email: senderEmail },
      to: [{ email: destination }],
      replyTo: { email, name },
      subject: "Meridian website message · " + topics[topic],
      textContent: "New message sent through the Meridian website\n\nName: " + name + "\nEmail: " + email + "\nTopic: " + topics[topic] + "\n\nMessage:\n" + message,
      htmlContent: "<html><body style=\"font-family:Arial,sans-serif;color:#171717\"><h2>New Meridian website message</h2><p><b>Name:</b> " + safeName + "</p><p><b>Email:</b> " + safeEmail + "</p><p><b>Topic:</b> " + escapeHtml(topics[topic]) + "</p><p><b>Message:</b><br>" + safeMessage + "</p></body></html>",
      tags: ["meridian-contact"],
    }),
  }).catch(() => null);

  if (!response?.ok) return json(502, { error: "Meridian could not deliver the message. Please email connectpeer00@gmail.com." });
  return json(200, { ok: true });
});
