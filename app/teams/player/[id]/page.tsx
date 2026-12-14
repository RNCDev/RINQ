import Link from "next/link";
import { medicalFor } from "@/lib/forms";
import { requirePerson } from "@/lib/session";
import { AppBar } from "../../../AppBar";
import { PageHead } from "../../../ui";
import { MedicalCards } from "../MedicalCards";

export const dynamic = "force-dynamic";

/** A player's emergency contacts, and medical details when shared. Every look at details is recorded (lib/forms.ts). */
export default async function PlayerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ team?: string | string[] }> }) {
  const me = await requirePerson();
  const { id } = await params;
  const { team } = await searchParams;
  const m = await medicalFor(me.id, id);
  const back = typeof team === "string" && /^[0-9a-f-]{36}$/i.test(team) ? `/teams?team=${team}` : "/teams";
  return (
    <>
      <AppBar who={me} current="teams" />
      <main className="page">
        <PageHead eyebrow="Teams · Player" title={m?.name ?? "Player"}
          sub={m ? "Emergency contacts, and medical details if the family shares them with coaches." : undefined}>
          <Link className="rq-btn" href={back}>Back to the roster</Link>
        </PageHead>
        {!m ? (
          <div className="rq-card"><span className="empty">That isn&apos;t someone you can see forms for, or the link is broken.</span></div>
        ) : (
          <MedicalCards m={m} />
        )}
      </main>
    </>
  );
}
