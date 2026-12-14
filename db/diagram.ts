/**
 * Generate db/SCHEMA.md: Mermaid ER diagrams straight from the Drizzle schema,
 * one overview plus one per area. GitHub renders Mermaid in Markdown.
 *
 *   pnpm db:diagram           write db/SCHEMA.md
 *   pnpm db:diagram --check   exit 1 if db/SCHEMA.md is out of date
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getTableConfig, PgEnum, PgTable } from "drizzle-orm/pg-core";
import * as accounting from "./schema/accounting";
import * as operations from "./schema/operations";
import * as audit from "./schema/audit";
import * as messages from "./schema/messages";
import * as forms from "./schema/forms";
import * as commerce from "./schema/commerce";
import * as enums from "./schema/enums";
import * as facility from "./schema/facility";
import * as money from "./schema/money";
import * as people from "./schema/people";
import * as policy from "./schema/policy";
import * as schedule from "./schema/schedule";
import * as tenancy from "./schema/tenancy";
import * as tickets from "./schema/tickets";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "SCHEMA.md");

const AREAS: { key: string; title: string; blurb: string; mod: Record<string, unknown> }[] = [
  { key: "tenancy", title: "Tenancy", blurb: "The organization (club) is the tenant. Every other table carries `organization_id`.", mod: tenancy },
  { key: "people", title: "Who", blurb: "People, how they log in, households and guardians, the Groups they belong to, and their roles: a role is a set of permissions (`role_permission`), held for the whole club or for one group.", mod: people },
  { key: "facility", title: "Where", blurb: "Facilities and their spaces. A space can be split (a half rink's parent is the full rink). Sports and seasons are shared vocabulary.", mod: facility },
  { key: "schedule", title: "When", blurb: "The yearly allocation plan, the recurring blocks in it, the dated sessions people attend, who may attend, who signed up or hosts, and ice trades.", mod: schedule },
  { key: "commerce", title: "What you can buy and hold", blurb: "One catalog of offerings with prices. An entitlement is what someone holds after buying one: a membership, pass, punch card, registration or guest pass.", mod: commerce },
  { key: "money", title: "Money", blurb: "House accounts belong to a household or an outside org. Charges go on the account, roll up into a monthly invoice, and payments settle it. All amounts are integer cents.", mod: money },
  { key: "policy", title: "Rules", blurb: "Each club's rules as versioned settings with an effective date.", mod: policy },
  { key: "messages", title: "Messages", blurb: "Group chats, each person's thread with the club office, and club announcements. Pins, removals and who has read up to when.", mod: messages },
  { key: "forms", title: "Forms", blurb: "The club's versioned waiver, code of conduct, medical form and photo release; who signed which version each season; medical details and emergency contacts.", mod: forms },
  { key: "tickets", title: "Tickets", blurb: "Public skating tickets. A series holds prices, member discount and capacity for its sessions, and a session can override any of them. Orders stand alone (guests have no house account): a code, a buyer, lines priced when sold, a total, and valid, checked in or void.", mod: tickets },
  { key: "operations", title: "Operations", blurb: "The building's plant and upkeep: equipment with readings, recurring maintenance, numbered work orders and their notes, closures of a space (each cancels its sessions, refunds tickets and messages families once), and locker rooms given to teams around sessions.", mod: operations },
  { key: "accounting", title: "Accounting", blurb: "How RINQ's money maps to QuickBooks account names (only where the default was changed), and which date ranges were exported.", mod: accounting },
  { key: "audit", title: "Change log", blurb: "Who changed what and when, with the before and after. Role and permission changes write here.", mod: audit },
];

const snake = (s: string) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const tablesOf = (mod: Record<string, unknown>) => Object.values(mod).filter((v): v is PgTable => v instanceof PgTable);
const HIDDEN = new Set(["organization_id", "created_at"]);

type Rel = { parent: string; child: string; column: string; nullable: boolean };

function describe(t: PgTable) {
  const cfg = getTableConfig(t);
  const fkCols = new Map<string, string>();
  const rels: Rel[] = [];
  for (const fk of cfg.foreignKeys) {
    const ref = fk.reference();
    const col = ref.columns[0];
    const parent = getTableConfig(ref.foreignTable).name;
    fkCols.set(snake(col.name), parent);
    if (parent !== "organization") rels.push({ parent, child: cfg.name, column: snake(col.name), nullable: !col.notNull });
  }
  const uniqueCols = new Set<string>();
  for (const c of cfg.columns) if (c.isUnique) uniqueCols.add(snake(c.name));
  for (const i of cfg.indexes) if (i.config.unique && i.config.columns.length === 1) uniqueCols.add(snake((i.config.columns[0] as { name: string }).name));
  const cols = cfg.columns
    .filter((c) => !HIDDEN.has(snake(c.name)) || cfg.name === "organization")
    .map((c) => {
      const name = snake(c.name);
      const type = c.getSQLType().replace(/\[\]$/, "_array").replace(/\(.*\)/, "").replace("timestamp with time zone", "timestamptz").replace(/\s+/g, "_");
      const keys = [c.primary && "PK", fkCols.has(name) && "FK", uniqueCols.has(name) && "UK"].filter(Boolean).join(", ");
      const note = c.notNull || c.primary ? "" : "nullable";
      return `    ${type} ${name}${keys ? ` ${keys}` : ""}${note ? ` "${note}"` : ""}`;
    });
  const multiUnique = cfg.indexes.filter((i) => i.config.unique && i.config.columns.length > 1)
    .map((i) => i.config.columns.map((c) => snake((c as { name: string }).name)).join(", "));
  const checks = cfg.checks.map((c) => c.name);
  return { name: cfg.name, cols, rels, multiUnique, checks };
}

const relLine = (r: Rel) => `  ${r.parent} ${r.nullable ? "|o" : "||"}--o{ ${r.child} : "${r.column}"`;

function render() {
  const all = AREAS.flatMap((a) => tablesOf(a.mod).map((t) => ({ area: a, d: describe(t) })));
  const out: string[] = [];
  out.push("# RINQ schema", "");
  out.push("<!-- Generated by `pnpm db:diagram` from db/schema. Do not edit by hand. -->", "");
  out.push(`${all.length} tables in ${AREAS.length} areas. Every table has \`id\` (uuid), \`organization_id\` and \`created_at\`; the diagrams leave out the last two to stay readable.`, "");
  out.push("Contents: [Overview](#overview)", ...AREAS.map((a) => `· [${a.title}](#${a.title.toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/ /g, "-")})`), "· [Enums](#enums)", "");

  out.push("## Overview", "", "Tables and how they connect, without columns. Each area below shows its columns. A line is labeled with the foreign-key column; `|o` means the key is optional.", "");
  out.push("```mermaid", "erDiagram");
  for (const { d } of all) for (const r of d.rels) out.push(relLine(r));
  out.push("```", "");

  for (const a of AREAS) {
    const ds = tablesOf(a.mod).map(describe);
    const own = new Set(ds.map((d) => d.name));
    out.push(`## ${a.title}`, "", a.blurb, "");
    out.push("```mermaid", "erDiagram");
    for (const d of ds) out.push(`  ${d.name} {`, ...d.cols, "  }");
    for (const d of ds) for (const r of d.rels) out.push(relLine(r));
    // Tables in other areas that point into this one.
    for (const { d } of all) if (!own.has(d.name)) for (const r of d.rels) if (own.has(r.parent)) out.push(relLine(r));
    out.push("```", "");
    const notes = ds.flatMap((d) => [
      ...d.multiUnique.map((u) => `- \`${d.name}\`: unique (${u})`),
      ...(d.checks.length ? [`- \`${d.name}\`: checks ${d.checks.map((c) => `\`${c}\``).join(", ")}`] : []),
    ]);
    if (notes.length) out.push("Constraints:", "", ...notes, "");
  }

  out.push("## Enums", "", "State machines only. Configurable vocabularies (role types, space types, sports) are rows, not enums.", "");
  out.push("| Enum | Values |", "| --- | --- |");
  for (const e of Object.values(enums) as PgEnum<[string, ...string[]]>[]) out.push(`| \`${e.enumName}\` | ${e.enumValues.join(", ")} |`);
  out.push("");
  return out.join("\n");
}

const md = render();
if (process.argv.includes("--check")) {
  let current = "";
  try { current = readFileSync(OUT, "utf8"); } catch {}
  if (current !== md) {
    console.error("db/SCHEMA.md is out of date. Run `pnpm db:diagram`.");
    process.exit(1);
  }
  console.log("db/SCHEMA.md is up to date.");
} else {
  writeFileSync(OUT, md);
  console.log(`Wrote ${OUT}`);
}
