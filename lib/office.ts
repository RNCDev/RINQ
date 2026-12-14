/** Club office messages RINQ sends on its own (billing reminders, closures, work orders). */
import type postgres from "postgres";

type Tx = postgres.Sql | postgres.TransactionSql;

/** Posts a Club office message to a person's office thread, creating the thread if needed. Never dated later than now. */
export async function officeMessage(tx: Tx, org: string, personId: string, body: string, at?: postgres.PendingQuery<postgres.Row[]>): Promise<void> {
  await tx`insert into conversation (organization_id, kind, person_id) values (${org}, 'office', ${personId}) on conflict do nothing`;
  await tx`insert into message (organization_id, conversation_id, as_office, body, created_at)
    select ${org}, id, true, ${body}, ${at ? tx`least(now(), ${at})` : tx`now()`} from conversation where organization_id = ${org} and kind = 'office' and person_id = ${personId}`;
}
