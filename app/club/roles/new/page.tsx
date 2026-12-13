import Link from "next/link";
import { organizationName } from "@/lib/queries";
import { roleList } from "@/lib/roles-admin";
import { AppBar } from "../../../AppBar";
import { PageHead } from "../../../ui";
import { createRoleAction } from "../actions";
import { ERRORS, requireRoleAdmin } from "../guard";
import { RoleFields } from "../RoleForm";

export const dynamic = "force-dynamic";

export default async function NewRolePage({ searchParams }: { searchParams: Promise<{ error?: string; name?: string }> }) {
  const me = await requireRoleAdmin();
  const { error, name } = await searchParams;
  const [org, roles] = await Promise.all([organizationName(me.organizationId), roleList(me.organizationId)]);
  const categories = [...new Set(roles.map((r) => r.category).filter((c): c is string => Boolean(c)))];
  return (
    <>
      <AppBar who={me} current="club" />
      <main className="page">
        <PageHead eyebrow={<><Link href="/club">{org} · Club</Link> › <Link href="/club/roles">Roles</Link></>} title="New role"
          sub="Name it, tick what it may do, then give it to people on the next page." />
        {error && <p className="formerror" role="alert">{ERRORS[error] ?? "That didn't work."}</p>}
        <form action={createRoleAction} className="rq-card rq-stack">
          <RoleFields name={name?.slice(0, 60)} categories={categories} />
          <div className="row"><button className="rq-btn rq-btn--primary" type="submit">Create role</button><Link className="rq-btn rq-btn--quiet" href="/club/roles">Cancel</Link></div>
        </form>
      </main>
    </>
  );
}
