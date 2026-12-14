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

export type MedicalValues = Record<string, string>;
export type MedicalState = { error: string | null; values: MedicalValues | null; n: number };

const MEDICAL_ERRORS: Record<string, string> = {
  invalid: "Each emergency contact needs a name and a phone, and each answer can be up to 500 characters.",
  noseason: "No season is open, so these details can't be confirmed right now.",
  notfound: "That isn't someone whose medical form you can edit.",
};

/** Saves the medical form; on a problem, returns the message and what was typed so nothing is lost. */
export async function saveMedicalForm(prev: MedicalState, f: FormData): Promise<MedicalState> {
  const me = await requirePerson();
  const person = str(f, "person");
  const values = Object.fromEntries([...f.entries()].filter(([k]) => !k.startsWith("$")).map(([k, v]) => [k, String(v)]));
  const contacts = [1, 2, 3].map((i) => ({ name: str(f, `c${i}name`), relationship: str(f, `c${i}rel`), phone: str(f, `c${i}phone`) }));
  const r = await saveMedical(me.id, person, {
    allergies: str(f, "allergies"), conditions: str(f, "conditions"), medications: str(f, "medications"),
    doctorName: str(f, "doctorName"), doctorPhone: str(f, "doctorPhone"), contacts,
  });
  if (r === "ok") redirect(`/account/forms?signed=medical`, RedirectType.replace);
  return { error: MEDICAL_ERRORS[r] ?? MEDICAL_ERRORS.invalid, values, n: prev.n + 1 };
}

export async function shareMedical(f: FormData) {
  const me = await requirePerson();
  const person = str(f, "person");
  const r = await setShare(me.id, person, str(f, "share") === "1");
  redirect(`/account/forms/${enc(person)}/medical${r === "ok" ? "?shared=1" : `?error=${r}`}`, RedirectType.replace);
}
