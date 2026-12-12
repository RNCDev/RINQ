import { currentPerson, devLoginEnabled } from "@/lib/session";
import { organizationName } from "@/lib/queries";
import { sqlClient as sql } from "@/db/client";
import { AppBar } from "../AppBar";
import { PageHead } from "../ui";
import { SignupForm } from "./SignupForm";

export const dynamic = "force-dynamic";

export default async function SignupPage() {
  const me = await currentPerson();
  const [org] = await sql<{ id: string }[]>`select id from organization order by created_at limit 1`;
  const club = org ? await organizationName(org.id) : "";
  return (
    <>
      <AppBar who={me ?? undefined} current="signup" />
      <main className="page">
        <PageHead eyebrow={club ? `${club} · New account` : "New account"} title="Create your account"
          sub="One account for you and your family: schedules, sign-ups and the house account in one place." />
        {!devLoginEnabled() ? <div className="rq-card"><span className="empty">Sign-up isn&apos;t open yet.</span></div> : (
          <div className="signup">
            <SignupForm />
            <aside className="rq-card" aria-labelledby="next">
              <h2 id="next" className="rq-card__title">What happens next</h2>
              <ol className="steps">
                <li><span className="steps__n">1</span><span>We set up your household and a house account with a $0.00 balance. Nothing is charged today.</span></li>
                <li><span className="steps__n">2</span><span>Your kids are linked to you as their guardian.</span></li>
                <li><span className="steps__n">3</span><span>When a coach or the front desk adds anyone to a roster, their ice appears on your schedule.</span></li>
              </ol>
              <p className="small muted" style={{ margin: 0 }}>Development build: no password yet. You&apos;re logged in as the new person straight away.</p>
            </aside>
          </div>
        )}
      </main>
    </>
  );
}
