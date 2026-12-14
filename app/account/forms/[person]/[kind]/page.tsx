import Link from "next/link";
import { readDocument, SAMPLE_LINE, type Kind } from "@/lib/forms";
import { requirePerson } from "@/lib/session";
import { AppBar } from "../../../../AppBar";
import { PageHead } from "../../../../ui";
import { signForm } from "../../actions";
import { NOT_YOURS, errorText } from "../../labels";

export const dynamic = "force-dynamic";

export default async function DocumentPage({ params, searchParams }: { params: Promise<{ person: string; kind: string }>; searchParams: Promise<{ error?: string | string[] }> }) {
  const me = await requirePerson();
  const { person, kind } = await params;
  const { error } = await searchParams;
  const doc = await readDocument(me.id, person, kind as Kind);
  const err = errorText(error);
  const forOther = person !== me.id;

  return (
    <>
      <AppBar who={me} current="account" />
      <main className="page">
        <PageHead eyebrow="Account · Forms" title={doc ? doc.title : "Forms"}
          sub={doc ? `For ${doc.subjectName}${doc.season ? ` · ${doc.season}` : ""} · version ${doc.version}` : undefined}>
          <Link className="rq-btn" href="/account/forms">All forms</Link>
        </PageHead>
        {!doc ? (
          <div className="rq-card"><span className="empty">{NOT_YOURS}</span></div>
        ) : (
          <div className="split">
            <section className="rq-card forms__doc" aria-label={doc.title}>
              <p className="forms__sample">{SAMPLE_LINE}</p>
              {doc.body.split(/\n{2,}/).filter((para) => para.trim() !== SAMPLE_LINE).map((para, i) => <p key={i}>{para}</p>)}
            </section>
            <aside className="section" aria-label="Sign">
              {kind === "medical" ? (
                <div className="rq-card"><Link className="rq-btn rq-btn--primary" href={`/account/forms/${person}/medical`}>Open the medical form</Link></div>
              ) : !doc.canSign ? (
                <div className="rq-card"><span className="small muted">{doc.minor && !forOther ? "A parent or guardian signs this for you." : "You can read this but can't sign it."}</span></div>
              ) : !doc.season ? (
                <div className="rq-card"><span className="empty">No season is open, so there&apos;s nothing to sign right now.</span></div>
              ) : (
                <form action={signForm} className="rq-card rq-stack">
                  {err && <p className="formerror" role="alert">{err}</p>}
                  <input type="hidden" name="person" value={person} />
                  <input type="hidden" name="kind" value={kind} />
                  {kind === "photo" && (
                    <fieldset className="rq-field">
                      <legend className="rq-field__label">{`Photos of ${doc.subjectName}`}</legend>
                      <label className="row small"><input type="radio" name="choice" value="yes" defaultChecked={doc.choice === true} required /> Yes, photos are fine</label>
                      <label className="row small"><input type="radio" name="choice" value="no" defaultChecked={doc.choice === false} /> No photos, please</label>
                    </fieldset>
                  )}
                  <label className="rq-field">
                    <span className="rq-field__label">Type your full name to sign</span>
                    <input className="rq-input" name="signedName" required maxLength={100} defaultValue={`${me.firstName} ${me.lastName}`} />
                    {forOther && <span className="rq-field__hint">{`I'm signing as ${doc.subjectName}'s parent or guardian.`}</span>}
                  </label>
                  <button className="rq-btn rq-btn--primary" type="submit">{doc.done && kind !== "photo" ? "Sign again" : kind === "photo" ? "Save my choice" : "Sign"}</button>
                  <span className="small muted">Demo: sample text, and nothing is sent.</span>
                </form>
              )}
            </aside>
          </div>
        )}
      </main>
    </>
  );
}
