import { adminClient, caller, handleOptions, json, safeFailure } from "../_shared/meridian.ts";

type ConsentRequest = {
  status?: string;
  request_id?: string;
  guardian_email?: string;
  guardian_name?: string;
  learner_name?: string;
  expires_at?: string;
};

function base64Url(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

async function hashToken(token: string) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
}

async function sendGuardianEmail(request: ConsentRequest, token: string) {
  const apiKey = Deno.env.get("BREVO_API_KEY");
  const senderEmail = Deno.env.get("MERIDIAN_BREVO_SENDER_EMAIL");
  const siteUrl = Deno.env.get("MERIDIAN_SITE_URL");
  if (!apiKey || !senderEmail || !siteUrl || !request.request_id || !request.guardian_email) {
    throw new Error("Guardian email is not configured.");
  }
  const base = new URL(siteUrl);
  if (base.protocol !== "https:") throw new Error("The Meridian site URL must use HTTPS.");
  const logoBase = new URL(siteUrl);
  logoBase.pathname = logoBase.pathname.replace(/\/+$/, "") + "/";
  const logoUrl = escapeHtml(new URL("assets/brand/meridian-wordmark-white.svg", logoBase).toString());
  base.pathname = `${base.pathname.replace(/\/$/, "")}/guardian-consent.html`;
  const confirmUrl = new URL(base); confirmUrl.hash = new URLSearchParams({ token, choice: "confirm" }).toString();
  const cancelUrl = new URL(base); cancelUrl.hash = new URLSearchParams({ token, choice: "cancel" }).toString();
  const childName = escapeHtml(request.learner_name || "Your child");
  const confirmHref = escapeHtml(confirmUrl.toString());
  const cancelHref = escapeHtml(cancelUrl.toString());
  const guardianName = escapeHtml(request.guardian_name || "Parent or guardian");
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": apiKey, "accept": "application/json", "content-type": "application/json" },
    body: JSON.stringify({
      sender: { name: "Meridian", email: senderEmail },
      to: [{ email: request.guardian_email, name: request.guardian_name, contactPixelTrackingConsent: false }],
      subject: "Your child wants to be part of Meridian",
      textContent: `Hello ${request.guardian_name || "Parent or guardian"},\n\n${request.learner_name || "Your child"} wants to be part of Meridian for learning guidance. Please confirm that you are their parent or guardian and choose whether to approve this request.\n\nConfirm: ${confirmUrl}\nCancel: ${cancelUrl}\n\nThis secure link expires in 48 hours. If you did not expect this message, you can cancel it or ignore it.`,
      htmlContent: `<html><body style="margin:0;background:#0b0b0c;color:#f5f2e9;font-family:Arial,sans-serif"><main style="max-width:560px;margin:32px auto;padding:28px;background:#151518;border:1px solid #454545"><img src="${logoUrl}" width="160" alt="Meridian" style="display:block;width:160px;max-width:100%;height:auto;margin:0 0 20px;border:0;color:#f5f2e9;font-size:23px;font-weight:700;letter-spacing:2px"/><p>Hello ${guardianName},</p><p><strong>${childName} wants to be part of Meridian.</strong></p><p>Please confirm that you are this child’s parent or guardian and choose whether to approve their Meridian account for learning guidance.</p><p style="margin:28px 0"><a href="${confirmHref}" style="display:inline-block;padding:13px 20px;margin:0 8px 8px 0;background:#ffe747;color:#111;text-decoration:none;font-weight:700">Confirm</a><a href="${cancelHref}" style="display:inline-block;padding:12px 20px;border:1px solid #ddd;color:#f5f2e9;text-decoration:none;font-weight:700">Cancel</a></p><p style="color:#b9b5aa;font-size:13px">The link expires in 48 hours. Each button opens a page where you must confirm your choice. If you did not expect this email, cancel it or ignore it.</p></main></body></html>`,
      tags: ["meridian-guardian-consent"],
    }),
  });
  if (!response.ok) throw new Error("Brevo did not accept the guardian email.");
  return await response.json().catch(() => ({})) as { messageId?: string };
}

Deno.serve(async (req) => {
  const options = handleOptions(req);
  if (options) return options;
  if (req.method !== "POST") return json(405, { error: "Use POST." });
  const db = adminClient();

  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || "");

    if (action === "request") {
      const user = await caller(req);
      const apiKey = Deno.env.get("BREVO_API_KEY");
      const senderEmail = Deno.env.get("MERIDIAN_BREVO_SENDER_EMAIL");
      const siteUrl = Deno.env.get("MERIDIAN_SITE_URL");
      if (!apiKey || !senderEmail || !siteUrl) return json(503, { error: "Guardian email is not configured yet." });

      const tokenBytes = crypto.getRandomValues(new Uint8Array(32));
      const token = base64Url(tokenBytes);
      const { data, error } = await db.rpc("meridian_create_guardian_consent_request", {
        p_user_id: user.id,
        p_token_hash: await hashToken(token),
      });
      if (error) {
        if (error.code === "53300") return json(429, { error: "Too many requests. Please wait before sending another guardian email." });
        console.error("Guardian consent request failed", error.code || "DatabaseError");
        return json(500, { error: "Guardian email could not be prepared. Please try again shortly." });
      }
      const consentRequest = data as ConsentRequest;
      if (consentRequest.status === "confirmed") return json(200, { ok: true, status: "confirmed" });
      try {
        await sendGuardianEmail(consentRequest, token);
      } catch (_mailError) {
        if (consentRequest.request_id) {
          await db.rpc("meridian_record_guardian_email_result", { p_request_id: consentRequest.request_id, p_sent: false });
        }
        return json(502, { error: "Meridian could not send the guardian email. Check the sender setup and try again." });
      }
      await db.rpc("meridian_record_guardian_email_result", { p_request_id: consentRequest.request_id, p_sent: true });
      return json(200, { ok: true, status: "sent", expiresAt: consentRequest.expires_at });
    }

    if (action === "decision") {
      const token = String(body.token || "");
      const choice = String(body.choice || "");
      if (!/^[A-Za-z0-9_-]{43}$/.test(token) || !["confirm", "cancel"].includes(choice)) {
        return json(400, { error: "This link is invalid or incomplete." });
      }
      const tokenHash = await hashToken(token);
      const { data: linkData, error: linkError } = await db.rpc("meridian_guardian_consent_link_status", {
        p_token_hash: tokenHash,
      });
      if (linkError) return json(503, { error: "Meridian could not check this link yet. Please try again." });
      const linkStatus = (linkData as { status?: string }).status;
      if (linkStatus !== "pending") {
        const errorCode = linkStatus === "expired" || linkStatus === "superseded" ? linkStatus : "already_used";
        const message = linkStatus === "confirmed"
          ? "This link has already been used. Guardian approval is recorded. You can close this tab."
          : linkStatus === "cancelled"
            ? "This link has already been used. The request was cancelled. You can close this tab."
            : linkStatus === "expired"
              ? "This link has expired. Ask the student to request a new email."
              : linkStatus === "superseded"
                ? "This link is no longer active because guardian details changed or a newer link was sent."
                : "This link is invalid or has already been used. Ask the student to request a new email.";
        return json(410, { error: message, code: errorCode });
      }
      const { data, error } = await db.rpc("meridian_decide_guardian_consent", {
        p_token_hash: tokenHash, p_decision: choice,
      });
      if (error) return json(500, { error: "Meridian could not record your choice. Please try again." });
      const result = data as { status?: string };
      if (result.status === "expired") return json(410, { error: "This link has expired. Ask the student to request a new email." });
      if (result.status === "superseded") return json(410, { error: "This link was replaced after the guardian details changed. Ask the student to request a new email." });
      if (result.status === "confirmed") return json(200, { ok: true, status: "confirmed" });
      if (result.status === "cancelled") return json(200, { ok: true, status: "cancelled" });
      return json(410, { error: "This link is invalid or has already been used. Ask the student to request a new email." });
    }

    if (action === "status") {
      const token = String(body.token || "");
      if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
        return json(200, { status: "invalid" });
      }
      const { data, error } = await db.rpc("meridian_guardian_consent_link_status", {
        p_token_hash: await hashToken(token),
      });
      if (error) return json(503, { error: "Meridian could not check this link yet. Please refresh and try again." });
      const result = data as { status?: string };
      return json(200, { status: result.status || "invalid" });
    }

    return json(400, { error: "Choose a valid guardian consent action." });
  } catch (error) {
    return safeFailure(error, "Guardian consent", "Could not process this guardian consent request. Please try again shortly.");
  }
});
