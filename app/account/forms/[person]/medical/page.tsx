import Link from "next/link";
import { medicalFor } from "@/lib/forms";
import { requirePerson } from "@/lib/session";
import { AppBar } from "../../../../AppBar";
import { PageHead } from "../../../../ui";
import { shareMedical } from "../../actions";
import { MedicalForm } from "./MedicalForm";
import { NOT_YOURS, errorText } from "../../labels";

export const dynamic = "force-dynamic";

export default async function MedicalPage({ params, searchParams }: { params: Promise<{ person: string }>; searchParams: Promise<{ error?: string | string[]; shared?: string }> }) {
  const me = await requirePerson();
  const { person } = await params;
  const { error, shared } = await searchParams;
  const m = await medicalFor(me.id, person, { editorsOnly: true });
  const view = m?.canEdit ? m : null;
  const err = errorText(error);

  return (
    <>
      <AppBar who={me} current="account" />
      <main className="page">
        <PageHead eyebrow="Account · Forms" title="Medical and emergency form"
          sub={view ? `For ${view.name}. Saving confirms these details are current for the season.` : undefined}>
          <Link className="rq-btn" href="/account/forms">All forms</Link>
        </PageHead>
        {!view ? (
          <div className="rq-card"><span className="empty">{NOT_YOURS}</span></div>
        ) : (
          <div className="split">
            <MedicalForm person={person} initial={{
              ...Object.fromEntries(Object.entries(view.details ?? {}).map(([k, x]) => [k, String(x ?? "")])),
              ...Object.fromEntries(view.contacts.flatMap((c, i) => [[`c${i + 1}name`, c.name], [`c${i + 1}rel`, c.relationship], [`c${i + 1}phone`, c.phone]])),
            }} />
            <aside className="section" aria-label="Sharing">
              <form action={shareMedical} className="rq-card rq-stack">
                <input type="hidden" name="person" value={person} />
                <input type="hidden" name="share" value={view.share ? "0" : "1"} />
                <span className="rq-label">Share with coaches</span>
                <span className="small">{view.share
                  ? "Coaches can see these medical details on the roster. Each look is recorded."
                  : "Coaches see only that details are on file and to ask the office. Club staff with access can see them; each look is recorded."}</span>
                {err && <p className="formerror" role="alert">{err}</p>}
                {shared && <span className="small muted">Saved.</span>}
                <button className="rq-btn" type="submit">{view.share ? "Stop sharing with coaches" : "Share with coaches"}</button>
              </form>
            </aside>
          </div>
        )}
      </main>
    </>
  );
}
