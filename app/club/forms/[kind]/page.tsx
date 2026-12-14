import Link from "next/link";
import { redirect } from "next/navigation";
import { formsOverview, KINDS, type Kind } from "@/lib/forms";
import { requirePerson } from "@/lib/session";
import { AppBar } from "../../../AppBar";
import { PageHead } from "../../../ui";
import { publishForm } from "../actions";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  invalid: "Write the document's text (up to 20,000 characters) and try again.",
  denied: "You can't manage forms.",
  notfound: "That isn't one of the club's forms.",
};

export default async function EditFormPage({ params, searchParams }: { params: Promise<{ kind: string }>; searchParams: Promise<{ error?: string | string[] }> }) {
  const me = await requirePerson();
  const { kind } = await params;
  const { error } = await searchParams;
  const o = await formsOverview(me.id);
  if (!o) redirect("/home");
  const doc = (KINDS as string[]).includes(kind) ? o.docs.find((d) => d.kind === (kind as Kind)) : undefined;
  const err = typeof error === "string" && Object.hasOwn(ERRORS, error) ? ERRORS[error] : null;
  return (
    <>
      <AppBar who={me} current="club" />
      <main className="page">
        <PageHead eyebrow={<><Link href="/club/forms">Club › Forms</Link> › Edit</>} title={doc ? doc.title : "Forms"}
          sub={doc ? `Now on version ${doc.version}. Publishing makes a new version; the old ones stay on record with their signatures.` : undefined} />
        {!doc ? (
          <div className="rq-card"><span className="empty">That isn&apos;t one of the club&apos;s forms.</span></div>
        ) : (
          <form action={publishForm} className="rq-card rq-stack">
            {err && <p className="formerror" role="alert">{err}</p>}
            <input type="hidden" name="kind" value={doc.kind} />
            <label className="rq-field">
              <span className="rq-field__label">Text</span>
              <textarea className="rq-input" name="body" rows={16} maxLength={20000} required defaultValue={doc.body} />
              <span className="rq-field__hint">Plain text. A blank line starts a new paragraph. The first paragraph here is the demo&apos;s &ldquo;Sample text&rdquo; notice.</span>
            </label>
            {doc.kind !== "photo" && (
              <label className="row small"><input type="checkbox" name="resign" defaultChecked /> Ask everyone to sign again (leave unticked for a typo fix: earlier signatures keep counting)</label>
            )}
            <button className="rq-btn rq-btn--primary" type="submit">{`Publish version ${doc.version + 1}`}</button>
          </form>
        )}
      </main>
    </>
  );
}
