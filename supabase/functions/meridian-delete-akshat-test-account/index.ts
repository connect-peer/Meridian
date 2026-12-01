import { adminClient, caller, handleOptions, json } from "../_shared/meridian.ts";

const OWNER_EMAIL = "connectpeer00@gmail.com";
const TARGET_ID = "7b414935-2bc6-4501-a0e6-853e8e35148b";
const CONFIRMATION = "DELETE AKSHAT TEST ACCOUNT";

type SessionRow = {
  session_id: string;
  status: string;
  payment_status: string;
  payout_status: string;
};

async function listObjectPaths(db: ReturnType<typeof adminClient>, bucket: string, prefix: string): Promise<string[]> {
  const paths: string[] = [];
  for (let offset = 0; ; offset += 100) {
    const { data, error } = await db.storage.from(bucket).list(prefix, { limit: 100, offset });
    if (error) throw new Error(`Could not prepare account files for removal (${bucket}): ${error.message}`);
    const objects = data || [];
    for (const item of objects) {
      const path = `${prefix}/${item.name}`;
      if (item.id) paths.push(path);
      else paths.push(...await listObjectPaths(db, bucket, path));
    }
    if (objects.length < 100) break;
  }
  return paths;
}

async function removePrefix(db: ReturnType<typeof adminClient>, bucket: string, prefix: string) {
  const paths = await listObjectPaths(db, bucket, prefix);
  for (let start = 0; start < paths.length; start += 100) {
    const { error } = await db.storage.from(bucket).remove(paths.slice(start, start + 100));
    if (error) throw new Error(`Could not remove account files (${bucket}): ${error.message}`);
  }
}

function hasUnresolvedSession(sessions: SessionRow[]) {
  return sessions.some((session) => {
    const payment = session.payment_status, payout = session.payout_status;
    if (["held", "refund_pending", "credit_pending"].includes(payment)) return true;
    if (payment === "captured" && payout !== "paid") return true;
    return ["captured", "waiting_for_completion", "payout_pending", "refund_pending", "payout_setup_required"].includes(payout || "");
  });
}

Deno.serve(async (req) => {
  const options = handleOptions(req);
  if (options) return options;
  if (req.method !== "POST") return json(405, { error: "Use POST." });

  try {
    const user = await caller(req);
    if (String(user.email || "").toLowerCase() !== OWNER_EMAIL) return json(403, { error: "Only the Meridian owner can run this one-time test-account deletion." });
    const body = await req.json().catch(() => ({}));
    if (body.confirmation !== CONFIRMATION) return json(400, { error: `Type ${CONFIRMATION} to confirm permanent deletion.` });

    const db = adminClient();
    const { data: reviewer, error: reviewerError } = await db.from("verification_admins").select("user_id").eq("user_id", user.id).maybeSingle();
    if (reviewerError) throw reviewerError;
    if (!reviewer) return json(403, { error: "Your owner account must be in Meridian’s reviewer allowlist first." });

    const { data: profile, error: profileError } = await db.from("profiles").select("display_name").eq("id", TARGET_ID).maybeSingle();
    if (profileError) throw profileError;
    if (!profile) return json(404, { error: "Akshat’s test account is already deleted or the target ID is unavailable." });
    if (profile.display_name !== "Akshat Gupta") return json(409, { error: "The locked target account name did not match Akshat Gupta. Nothing was deleted." });

    const { data: sessions, error: sessionCheckError } = await db.rpc("meridian_account_deletion_check", { p_user_id: TARGET_ID });
    if (sessionCheckError) throw new Error(`Could not check the test account’s bookings: ${sessionCheckError.message}`);
    const sessionRows = (sessions || []) as SessionRow[];
    if (hasUnresolvedSession(sessionRows)) return json(409, { error: "The test account has an unresolved payment or payout. Nothing was deleted." });

    for (const bucket of ["profile-media", "post-media", "mentor-achievements", "tutor-verification"]) {
      await removePrefix(db, bucket, TARGET_ID);
    }
    for (const session of sessionRows) {
      await removePrefix(db, "session-chat-files", `${session.session_id}/${TARGET_ID}`);
    }

    const { error: dataError } = await db.rpc("meridian_prepare_account_deletion", { p_user_id: TARGET_ID });
    if (dataError) throw new Error(`Test account data could not be fully removed: ${dataError.message}`);

    const { error: deleteError } = await db.auth.admin.deleteUser(TARGET_ID, false);
    if (deleteError) throw new Error(`Meridian data was removed, but Supabase could not finish deleting the test sign-in account: ${deleteError.message}`);

    return json(200, { ok: true, deletedUserId: TARGET_ID });
  } catch (error) {
    return json(400, { error: error instanceof Error ? error.message : "Could not delete the test account." });
  }
});
