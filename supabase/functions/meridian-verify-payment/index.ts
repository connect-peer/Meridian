import { adminClient, basicRazorpay, caller, handleOptions, hmacHex, json, razorpay, safeEqual, safeFailure } from "../_shared/meridian.ts";

Deno.serve(async (req) => {
  const options = handleOptions(req); if (options) return options;
  if (req.method !== "POST") return json(405, { error: "Use POST." });
  try {
    const user = await caller(req), body = await req.json();
    const sessionId = String(body.sessionId || ""), orderId = String(body.orderId || ""), paymentId = String(body.paymentId || ""), signature = String(body.signature || "");
    if (!sessionId || !/^order_[A-Za-z0-9]+$/.test(orderId) || !/^pay_[A-Za-z0-9]+$/.test(paymentId) || !/^[a-f0-9]{64}$/i.test(signature)) return json(400, { error: "Payment confirmation is incomplete or invalid." });
    const db = adminClient();
    const { data: session, error } = await db.from("peer_sessions").select("id,learner_id,status,payment_status,price_inr,razorpay_order_id,razorpay_payment_id").eq("id", sessionId).maybeSingle();
    if (error || !session || session.learner_id !== user.id || session.status !== "pending" || session.razorpay_order_id !== orderId) return json(404, { error: "This payment does not match an open booking." });
    if (session.razorpay_payment_id && session.razorpay_payment_id !== paymentId) return json(409, { error: "A different payment is already attached to this booking." });
    if (!session.razorpay_payment_id && session.payment_status !== "checkout_pending") return json(409, { error: "This booking is no longer waiting for a payment." });
    const { secret } = basicRazorpay();
    const expected = await hmacHex(secret, `${orderId}|${paymentId}`);
    if (!safeEqual(expected, signature.toLowerCase())) return json(403, { error: "Payment signature could not be verified." });
    const payment = await razorpay(`/payments/${encodeURIComponent(paymentId)}`);
    if (payment.order_id !== orderId || Number(payment.amount) !== Math.round(Number(session.price_inr) * 100) || !["authorized", "captured"].includes(String(payment.status))) return json(409, { error: "Payment is not authorized for this booking." });
    const paymentState = payment.status === "captured" ? "captured" : "held";
    if (session.razorpay_payment_id === paymentId && ["held", "captured"].includes(session.payment_status)) return json(200, { ok: true, status: session.payment_status });
    const saved = await db.from("peer_sessions").update({ razorpay_payment_id: paymentId, payment_status: paymentState }).eq("id", sessionId).eq("learner_id", user.id).eq("status", "pending").eq("razorpay_order_id", orderId).eq("payment_status", session.payment_status).is("razorpay_payment_id", null).select("id").maybeSingle();
    if (saved.error) throw saved.error;
    if (!saved.data) return json(409, { error: "This booking’s payment state changed. Refresh the booking before retrying." });
    return json(200, { ok: true, status: paymentState });
  } catch (error) { return safeFailure(error, "Payment verification", "Could not verify payment. Please refresh the booking and try again."); }
});
