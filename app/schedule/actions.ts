"use server";
import { refresh } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { sqlClient as sql } from "@/db/client";
import { applyActivationRule } from "@/db/sample-schedule";
import { canSignUp } from "@/lib/schedule";
import { requirePerson } from "@/lib/session";

/** Sign up for (or drop out of) a shared-ice session, as a skater or as its host. */
export async function toggleSignup(formData: FormData) {
  const me = await requirePerson();
  const sessionId = String(formData.get("sessionId") ?? "");
  const role = formData.get("role") === "host" ? "host" : "participant";
  if (!/^[0-9a-f-]{36}$/i.test(sessionId) || !(await canSignUp(me.id, sessionId))) {
    // Usually a stale page: the session has started or been cancelled since it loaded. Say so; don't crash.
    redirect("/schedule?signup=closed", RedirectType.replace);
  }
  await sql`
    insert into session_participant (organization_id, session_id, person_id, role, status)
    values (${me.organizationId}, ${sessionId}, ${me.id}, ${role}, 'signed_up')
    on conflict (session_id, person_id, role) do update
      set status = case when session_participant.status = 'signed_up' then 'cancelled' else 'signed_up' end::participant_status`;
  await applyActivationRule(undefined, sessionId);
  refresh();
}
