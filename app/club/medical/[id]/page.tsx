import Link from "next/link";
import { redirect } from "next/navigation";
import { medicalFor } from "@/lib/forms";
import { can } from "@/lib/rbac";
import { requirePerson } from "@/lib/session";
import { AppBar } from "../../../AppBar";
import { PageHead } from "../../../ui";
import { MedicalCards } from "../../../teams/player/MedicalCards";

export const dynamic = "force-dynamic";

/** Staff lookup for See medical details. Each look at details is recorded (lib/forms.ts). */
export default async function StaffMedicalPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requirePerson();
  if (!(await can(me.id, "medical.view"))) redirect("/home");
  const { id } = await params;
  const m = await medicalFor(me.id, id);
  return (
    <>
      <AppBar who={me} current="club" />
      <main className="page">
        <PageHead eyebrow={<><Link href="/club">Club</Link> › Medical details</>} title={m?.name ?? "Medical details"}
          sub={m ? "Every look at someone's medical details goes in the change log." : undefined} />
        {!m ? <div className="rq-card"><span className="empty">That isn&apos;t someone in the club, or the link is broken.</span></div> : <MedicalCards m={m} />}
      </main>
    </>
  );
}
