/**
 * A small "has anything changed?" stamp for the Messages pages to poll (see ../Poll.tsx), so they rerun the
 * whole page only when a message was posted, removed or pinned. With ?c=<conversation> it covers that
 * conversation; without, the club office threads (the shared inbox). Only for people who may read them.
 */
import type { NextRequest } from "next/server";
import { sqlClient as sql } from "@/db/client";
import { mayRead } from "@/lib/messages";
import { can } from "@/lib/rbac";
import { currentPerson } from "@/lib/session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest) {
  const me = await currentPerson();
  if (!me) return Response.json({ stamp: null }, { status: 401 });
  const c = request.nextUrl.searchParams.get("c");
  // The same rules as reading: a conversation the person may open, or the office threads for inbox holders.
  const allowed = c === null ? await can(me.id, "messages.inbox") : UUID.test(c) && (await mayRead(me.id, c));
  if (!allowed) return Response.json({ stamp: null }, { status: 404 });
  const [{ stamp }] = await sql<{ stamp: string }[]>`
    select count(*)::text || '/' || coalesce(max(greatest(m.created_at, m.removed_at, m.pinned_at))::text, '') as stamp
    from message m join conversation cv on cv.id = m.conversation_id
    where cv.organization_id = ${me.organizationId}
      and ${c === null ? sql`cv.kind = 'office'` : sql`cv.id = ${c}`}`;
  return Response.json({ stamp }, { headers: { "Cache-Control": "no-store" } });
}
