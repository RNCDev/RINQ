import { redirect } from "next/navigation";
import { myConversations } from "@/lib/messages";
import { requirePerson } from "@/lib/session";

export const dynamic = "force-dynamic";

/** Opens the first conversation with something unread, else the Club office thread. */
export default async function MessagesPage() {
  const me = await requirePerson();
  const convs = await myConversations(me.id);
  const first = convs.find((c) => c.unread > 0) ?? convs[0];
  redirect(first ? `/messages/${first.id}` : "/home");
}
