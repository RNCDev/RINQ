"use server";
import { redirect } from "next/navigation";
import { postMessage, removeMessage, setPinned } from "@/lib/messages";
import { requirePerson } from "@/lib/session";

const str = (f: FormData, k: string) => String(f.get(k) ?? "");
const back = (id: string, error?: string) => redirect(`/messages/${encodeURIComponent(id)}${error ? `?error=${error}` : ""}#end`);

/** Each action checks membership and permission inside lib/messages.ts. */
export async function send(f: FormData) {
  const me = await requirePerson();
  const id = str(f, "conversationId");
  const r = await postMessage(me.id, id, str(f, "body"), { announcement: f.get("announcement") === "on" });
  back(id, r === "ok" ? undefined : r);
}

export async function pin(f: FormData) {
  const me = await requirePerson();
  const r = await setPinned(me.id, str(f, "messageId"), str(f, "pinned") === "1");
  back(str(f, "conversationId"), r === "ok" ? undefined : r);
}

export async function remove(f: FormData) {
  const me = await requirePerson();
  const r = await removeMessage(me.id, str(f, "messageId"));
  back(str(f, "conversationId"), r === "ok" ? undefined : r);
}
