"use server";
import { redirect, RedirectType } from "next/navigation";
import { saveMedical, setShare, sign, type Kind } from "@/lib/forms";
import { requirePerson } from "@/lib/session";

const str = (f: FormData, k: string) => String(f.get(k) ?? "");
const enc = encodeURIComponent;

/** Each action checks who may act for whom inside lib/forms.ts. */
export async function signForm(f: FormData) {
  const me = await requirePerson();
  const person = str(f, "person"), kind = str(f, "kind") as Kind;
  const choice = f.get("choice") === "yes" ? true : f.get("choice") === "no" ? false : undefined;
  const r = await sign(me.id, person, kind, { signedName: str(f, "signedName"), choice });
  if (r === "ok") redirect(`/account/forms?signed=${enc(kind)}`, RedirectType.replace);
  redirect(`/account/forms/${enc(person)}/${enc(kind)}?error=${r}`, RedirectType.replace);
}

export async function saveMedicalForm(f: FormData) {
  const me = await requirePerson();
  const person = str(f, "person");
  const contacts = [1, 2, 3].map((i) => ({ name: str(f, `c${i}name`), relationship: str(f, `c${i}rel`), phone: str(f, `c${i}phone`) }));
  const r = await saveMedical(me.id, person, {
    allergies: str(f, "allergies"), conditions: str(f, "conditions"), medications: str(f, "medications"),
    doctorName: str(f, "doctorName"), doctorPhone: str(f, "doctorPhone"), contacts,
  });
  if (r === "ok") redirect(`/account/forms?signed=medical`, RedirectType.replace);
  redirect(`/account/forms/${enc(person)}/medical?error=${r}`, RedirectType.replace);
}

export async function shareMedical(f: FormData) {
  const me = await requirePerson();
  const person = str(f, "person");
  const r = await setShare(me.id, person, str(f, "share") === "1");
  redirect(`/account/forms/${enc(person)}/medical${r === "ok" ? "?shared=1" : `?error=${r}`}`, RedirectType.replace);
}
