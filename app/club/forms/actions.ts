"use server";
import { redirect, RedirectType } from "next/navigation";
import { publish, type Kind } from "@/lib/forms";
import { requirePerson } from "@/lib/session";

/** Publishes a new version; lib/forms.ts checks Manage forms. */
export async function publishForm(f: FormData) {
  const me = await requirePerson();
  const kind = String(f.get("kind") ?? "") as Kind;
  const r = await publish(me.id, kind, String(f.get("body") ?? ""), f.get("resign") === "on");
  if (r === "ok") redirect(`/club/forms?published=${encodeURIComponent(kind)}`, RedirectType.replace);
  redirect(`/club/forms/${encodeURIComponent(kind)}?error=${r}`, RedirectType.replace);
}
