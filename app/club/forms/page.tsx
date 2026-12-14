import Link from "next/link";
import { redirect } from "next/navigation";
import { formsOverview } from "@/lib/forms";
import { organizationName } from "@/lib/queries";
import { requirePerson } from "@/lib/session";
import { AppBar } from "../../AppBar";
import { Insight, PageHead } from "../../ui";

export const dynamic = "force-dynamic";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" });

export default async function ClubFormsPage({ searchParams }: { searchParams: Promise<{ published?: string }> }) {
  const me = await requirePerson();
  const { published } = await searchParams;
  const [org, o] = await Promise.all([organizationName(me.organizationId), formsOverview(me.id)]);
  if (!o) redirect("/home");
  const owingCount = new Set(o.owing.flatMap((t) => t.names)).size;
  return (
    <>
      <AppBar who={me} current="club" />
      <main className="page">
        <PageHead eyebrow={<><Link href="/club">{org} · Club</Link> › Forms</>} title="Forms"
          sub={o.season ? `Season ${o.season.name}. Everyone on a roster is asked; missing forms flag on rosters and Home but never block registering.` : "No season is open, so nobody can sign right now."} />
        {typeof published === "string" && published && (
          <div className="insights"><Insight tone="ok" icon="spark" eyebrow="Published" title="New version published" text="It's in the change log." /></div>
        )}
        <section className="section" aria-labelledby="docs">
          <div className="section__head"><h2 id="docs" className="section__title">Documents</h2></div>
          <div className="rq-table-wrap">
            <table className="rq-table">
              <thead><tr><th>Document</th><th>Version</th><th>Published</th><th className="rq-num">{o.season ? `Done in ${o.season.name}` : "Done"}</th><th /></tr></thead>
              <tbody>{o.docs.map((d) => (
                <tr key={d.kind}>
                  <td>{d.title}<div className="small muted">{d.body.split("\n")[0]}</div></td>
                  <td className="rq-reading">{d.version}</td>
                  <td className="small">{day(d.publishedAt)}</td>
                  <td className="rq-num rq-reading">{`${d.done} of ${d.asked}`}</td>
                  <td className="rq-num"><Link href={`/club/forms/${d.kind}`}>Edit</Link></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </section>
        <section className="section" aria-labelledby="owing">
          <div className="section__head">
            <h2 id="owing" className="section__title">Who still owes forms</h2>
            {owingCount > 0 && <span className="rq-badge rq-badge--warn">{`${owingCount} people`}</span>}
          </div>
          {o.owing.length === 0 ? <div className="rq-card"><span className="empty">Everyone on a roster is done for the season.</span></div> : (
            <div className="rq-table-wrap">
              <table className="rq-table">
                <thead><tr><th>Team or program</th><th className="rq-num">Owe</th><th>Who</th></tr></thead>
                <tbody>{o.owing.map((t) => (
                  <tr key={t.teamId}>
                    <td>{t.team}</td>
                    <td className="rq-num rq-reading">{t.names.length}</td>
                    <td className="small">{t.names.slice(0, 8).join(", ")}{t.names.length > 8 ? ` and ${t.names.length - 8} more` : ""}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </>
  );
}
