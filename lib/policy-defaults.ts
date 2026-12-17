/**
 * Wissahickon's rules as data (see db/schema/policy.ts). Every way a club is created (db/seed.ts and the TeamSnap
 * import, through db/base.ts) and the demo reset make sure these exist, so behaviour driven by policy, such as
 * pausing a house account after half a season unpaid, works the same whichever way the data was loaded.
 */
import type postgres from "postgres";
import { sqlClient as sql } from "@/db/client";

export const POLICY_EFFECTIVE_FROM = "2026-09-01T00:00:00-04:00";

export const CLUB_POLICIES: { kind: "access" | "capacity" | "guest" | "account" | "activation"; settings: Record<string, unknown> }[] = [
  { kind: "access", settings: { membership: "application_only", sponsorsRequired: 2, boardApproval: true } },
  { kind: "capacity", settings: { memberCap: 1200, countedBy: "person" } },
  { kind: "guest", settings: { nominatedBy: "member", maxVisitsPerGuestPerSeason: 3, sponsorPays: true } },
  { kind: "account", settings: { policy: "credit", cycle: "monthly", agingLimit: "half_season", enforcement: "block_charging" } },
  { kind: "activation", settings: { appliesTo: "shared", minHosts: 1, minSignups: 8, cutoffHoursBefore: 9, onFail: "auto_cancel" } },
];

/** Adds each default policy the club has no version of yet. Never changes a policy the club already has. */
export async function ensureClubPolicies(orgId: string, tx: postgres.Sql | postgres.TransactionSql = sql): Promise<void> {
  await tx`
    insert into policy (organization_id, kind, version, settings, effective_from)
    select ${orgId}, p.kind::policy_kind, 1, p.settings, ${POLICY_EFFECTIVE_FROM}::timestamptz
    from json_to_recordset(${JSON.stringify(CLUB_POLICIES)}::json) as p(kind text, settings jsonb)
    where not exists (select 1 from policy x where x.organization_id = ${orgId} and x.kind::text = p.kind)`;
}
