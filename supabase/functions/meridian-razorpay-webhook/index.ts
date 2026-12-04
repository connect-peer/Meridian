import { adminClient, corsHeaders, hmacHex, json, safeEqual } from "../_shared/meridian.ts";

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error: "Use POST." });
  try {
    const raw = await req.text(), signature = req.headers.get("x-razorpay-signature") || "", eventId = req.headers.get("x-razorpay-event-id") || "";
    const secret = Deno.env.get("RAZORPAY_WEBHOOK_SECRET");
    if (!secret || !signature || !eventId) return json(401, { error: "Webhook authentication is missing." });
    if (!safeEqual(await hmacHex(secret, raw), signature.toLowerCase())) return json(401, { error: "Webhook signature is invalid." });
    const body = JSON.parse(raw), eventName = String(body.event || ""), db = adminClient();
    let orderId: string | null = null, paymentId: string | null = null, amountPaise: number | null = null, providerStatus: string | null = null;
    let refundPaymentId: string | null = null;
    if (eventName === "payment.authorized" || eventName === "payment.captured") {
      const payment = body.payload?.payment?.entity;
      if (!payment || typeof payment.id !== "string" || typeof payment.order_id !== "string") return json(400, { error: "Payment event is incomplete." });
      const parsedAmount = Number(payment.amount);
      if (!Number.isSafeInteger(parsedAmount) || parsedAmount < 0) return json(400, { error: "Payment event amount is invalid." });
      orderId = payment.order_id; paymentId = payment.id; amountPaise = parsedAmount; providerStatus = String(payment.status || "");
    } else if (eventName === "refund.processed") {
      const refund = body.payload?.refund?.entity;
      refundPaymentId = typeof refund?.payment_id === "string" ? refund.payment_id : null;
    }
    // Claiming the event and applying its database changes happen in one
    // transaction in PostgreSQL. A retry after a failed update can then safely
    // try again, and concurrent duplicate deliveries cannot double-apply it.
    const { data: processed, error } = await db.rpc("meridian_process_payment_webhook", {
      p_event_id: eventId, p_event_name: eventName, p_order_id: orderId,
      p_payment_id: paymentId, p_amount_paise: amountPaise,
      p_provider_status: providerStatus, p_refund_payment_id: refundPaymentId,
    });
    if (error) throw error;
    return json(200, { received: true, ...(processed === false ? { duplicate: true } : {}) });
  } catch (error) { console.error("Razorpay webhook processing failed.", error instanceof Error ? error.name : "UnknownError"); return json(500, { error: "Could not process webhook." }); }
});
