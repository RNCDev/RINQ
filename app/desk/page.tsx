import { notFound } from "next/navigation";
import { can } from "@/lib/rbac";
import { requirePerson } from "@/lib/session";
import { AppBar } from "../AppBar";
import { PageHead } from "../ui";

export const dynamic = "force-dynamic";

export default async function Desk() {
  const me = await requirePerson();
  if (!(await can(me.id, "tickets.sell"))) notFound();
  return (
    <>
      <AppBar who={me} current="desk" />
      <main className="page">
        <PageHead eyebrow="Front desk" title="Front desk" sub="Check people in, sell walk-ins and look up members." />
      </main>
    </>
  );
}
