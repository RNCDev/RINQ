/** The three QuickBooks files. 404 for anyone without accounts.export, and for any other name. */
import type { NextRequest } from "next/server";
import { nowLocal } from "@/lib/cal";
import { download, FILE_KEYS, parseRange, type FileKey } from "@/lib/accounting-data";
import { currentPerson } from "@/lib/session";

export async function GET(request: NextRequest, ctx: { params: Promise<{ file: string }> }) {
  const { file } = await ctx.params;
  const key = file.replace(/\.csv$/, "");
  const me = await currentPerson();
  if (!file.endsWith(".csv") || !(FILE_KEYS as string[]).includes(key) || !me) return new Response("Not found", { status: 404 });
  const q = request.nextUrl.searchParams;
  const range = parseRange(q.get("from"), q.get("to"), nowLocal().today);
  const out = await download(me.id, key as FileKey, range);
  if (!out) return new Response("Not found", { status: 404 });
  return new Response(out.body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${out.name}"`,
      "Cache-Control": "no-store",
    },
  });
}
