import Link from "next/link";
import { notFound } from "next/navigation";
import { facilityCatchUpFor, workOrders } from "@/lib/facility-data";
import { organizationName } from "@/lib/queries";
import { requirePerson } from "@/lib/session";
import { AppBar } from "../../AppBar";
import { PageHead } from "../../ui";
import { WorkOrderTable } from "./Table";

export const dynamic = "force-dynamic";

export default async function WorkOrders() {
  const me = await requirePerson();
  await facilityCatchUpFor(me.id);
  const rows = await workOrders(me.id);
  if (!rows) notFound();
  const org = await organizationName(me.organizationId);
  const open = rows.filter((r) => r.status !== "done" && r.status !== "cancelled");

  return (
    <>
      <AppBar who={me} current="facility" />
      <main className="page">
        <PageHead eyebrow={`${org} · Facility · Work orders`} title="Work orders"
          sub={`${open.length} open. Anyone at the club can report a problem; maintenance plans open their own when service comes due.`}>
          <Link className="rq-btn" href="/facility">Back to the building</Link>
        </PageHead>
        <WorkOrderTable rows={rows} />
      </main>
    </>
  );
}
