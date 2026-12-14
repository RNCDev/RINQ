import Link from "next/link";
import { myForms } from "@/lib/forms";
import { organizationName } from "@/lib/queries";
import { requirePerson } from "@/lib/session";
import { AppBar } from "../../AppBar";
import { Insight, PageHead } from "../../ui";
import { STATUS } from "./labels";

export const dynamic = "force-dynamic";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });

export default async function FormsPage({ searchParams }: { searchParams: Promise<{ signed?: string }> }) {
  const me = await requirePerson();
  const { signed } = await searchParams;
  const [org, { season, people }] = await Promise.all([organizationName(me.organizationId), myForms(me.id)]);

  return (
    <>
      <AppBar who={me} current="account" />
      <main className="page">
        <PageHead eyebrow={`${org} · Account`} title="Forms"
          sub={season
            ? `Waivers, code of conduct and medical details for ${season.name}, for you and the kids you're a guardian of. Missing forms don't stop anyone registering; coaches see who still owes them.`
            : "No season is open, so there's nothing to sign right now."}>
          <Link className="rq-btn" href="/account">Back to account</Link>
        </PageHead>

        {typeof signed === "string" && signed && (
          <div className="insights">
            <Insight tone="ok" icon="spark" eyebrow="Saved" title="Thanks, that's recorded" text="Demo only: the text is sample text and nothing is sent." />
          </div>
        )}

        <div className="forms">
          {people.map((p) => (
            <section key={p.id} className="rq-card forms__person" aria-label={p.name}>
              <div className="row">
                <span className="rq-h grow">{p.id === me.id ? `You (${p.name})` : p.name}</span>
                {p.asked
                  ? <span className={`rq-badge ${STATUS[p.status].badge}`}>{STATUS[p.status].text}</span>
                  : <span className="small muted">Not on a roster this season</span>}
              </div>
              {!p.canSign && p.id === me.id && <span className="small muted">A parent or guardian signs your forms.</span>}
              <table className="rq-table">
                <tbody>{p.docs.map((d) => {
                  const href = `/account/forms/${p.id}/${d.kind}`;
                  const can = d.kind === "medical" ? p.canEditMedical : p.canSign;
                  const state = d.kind === "photo"
                    ? (d.choice === null ? "Not answered" : d.choice ? "Photos allowed" : "No photos")
                    : d.done ? `Signed ${day(d.signedAt!)}` : d.kind === "medical" ? "Not reviewed this season" : "Not signed this season";
                  return (
                    <tr key={d.kind}>
                      <td>{d.title} <span className="small muted">· version {d.version}</span></td>
                      <td className={d.done || d.kind === "photo" ? "muted" : ""}>{state}</td>
                      <td className="rq-num">{season && (can
                        ? <Link href={href}>{d.kind === "medical" ? (d.done ? "Update" : "Review") : d.kind === "photo" ? "Choose" : d.done ? "Read" : "Read and sign"}</Link>
                        : <Link href={href}>Read</Link>)}</td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </section>
          ))}
        </div>
      </main>
    </>
  );
}
