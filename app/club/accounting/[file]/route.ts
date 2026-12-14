/**
 * The three QuickBooks files. 404 for anyone without accounts.export, and for any other name.
 * A download is logged (and feeds the overlap warning), so only a real GET from this site or a
 * typed address counts: HEAD is refused, and so is a request another site started.
 */
import type { NextRequest } from "next/server";
import { askedRange, clubToday, download, FILE_KEYS, type FileKey } from "@/lib/accounting-data";
import { currentPerson } from "@/lib/session";

export function HEAD() {
  return new Response(null, { status: 405, headers: { Allow: "GET" } });
}

export async function GET(request: NextRequest, ctx: { params: Promise<{ file: string }> }) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return new Response("Download this file from Club › Accounting.", { status: 403 });
  const { file } = await ctx.params;
  const key = file.replace(/\.csv$/, "");
  const me = await currentPerson();
  if (!file.endsWith(".csv") || !(FILE_KEYS as string[]).includes(key) || !me) return new Response("Not found", { status: 404 });
  const q = request.nextUrl.searchParams;
  // Never download a different period than the one asked for.
  const { range, changed } = askedRange(q.get("from"), q.get("to"), await clubToday(me.id));
  if (changed) return new Response("Those dates can't be exported. Pick them again on Club › Accounting.", { status: 400 });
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
