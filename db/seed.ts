/**
 * Seed rinq_dev with Wissahickon and the "Alex" acceptance case (doc 02 §2).
 *
 * Alex Rivera is a member, works the front desk, sits on the board, figure
 * skates, plays Men's Hockey and Old-Timers, and is a parent of Sam (Mites).
 * Sam lives in two households (Alex's and Jordan's) and Mites fees split 50/50.
 *
 * Wipes every table first, so it refuses any database but rinq_dev.
 */
import { assertDevDatabase, db, sqlClient } from "./client";
import * as s from "./schema";

const WEEK = "2026-12-14"; // Monday of the demo week (America/New_York, EST = -05:00)
const at = (day: string, time: string) => new Date(`${day}T${time}:00-05:00`);
const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

async function main() {
  const dbName = await assertDevDatabase();
  const tables = await sqlClient<{ t: string }[]>`
    select tablename as t from pg_tables where schemaname = 'public'`;
  await sqlClient.unsafe(`truncate ${tables.map((r) => `"${r.t}"`).join(", ")} restart identity cascade`);

  // ── Tenant ──────────────────────────────────────────────────────────────
  const [org] = await db.insert(s.organization).values({
    name: "Wissahickon Skating Club", slug: "wissahickon", timezone: "America/New_York", template: "members_club",
  }).returning();
  const o = { organizationId: org.id };

  // ── Facility ────────────────────────────────────────────────────────────
  const [fac] = await db.insert(s.facility).values({ ...o, name: "Wissahickon Skating Club", address: "550 W Willow Grove Ave, Philadelphia, PA" }).returning();
  const [rinkT, halfT, lockerT, snackT] = await db.insert(s.spaceType).values([
    { ...o, key: "rink", name: "Rink" },
    { ...o, key: "half_rink", name: "Half rink" },
    { ...o, key: "locker_room", name: "Locker room", schedulable: true },
    { ...o, key: "snack_bar", name: "Snack bar", schedulable: false },
  ]).returning();
  const [mainRink] = await db.insert(s.space).values({ ...o, facilityId: fac.id, spaceTypeId: rinkT.id, name: "Main rink", capacity: 120, bufferMinutes: 15, attributes: { surface: "200x85" } }).returning();
  const [eastHalf] = await db.insert(s.space).values([
    { ...o, facilityId: fac.id, spaceTypeId: halfT.id, parentSpaceId: mainRink.id, name: "Main rink, east half", capacity: 60 },
    { ...o, facilityId: fac.id, spaceTypeId: halfT.id, parentSpaceId: mainRink.id, name: "Main rink, west half", capacity: 60 },
  ]).returning();
  await db.insert(s.space).values([
    { ...o, facilityId: fac.id, spaceTypeId: lockerT.id, name: "Locker room A", capacity: 25 },
    { ...o, facilityId: fac.id, spaceTypeId: snackT.id, name: "Snack bar" },
  ]);

  const [hockey, figure] = await db.insert(s.sport).values([
    { ...o, key: "hockey", name: "Hockey" },
    { ...o, key: "figure", name: "Figure skating" },
  ]).returning();
  const [season] = await db.insert(s.season).values({ ...o, name: "2026–27", startsOn: "2026-10-01", endsOn: "2027-03-31" }).returning();

  // ── People ──────────────────────────────────────────────────────────────
  const [alex, jordan, sam, pat, chris] = await db.insert(s.person).values([
    { ...o, firstName: "Alex", lastName: "Rivera", email: "alex@example.com", phone: "+12155550101", dateOfBirth: "1984-03-02", lifecycleStage: "member" },
    { ...o, firstName: "Jordan", lastName: "Kim", email: "jordan@example.com", dateOfBirth: "1985-07-19", lifecycleStage: "member" },
    { ...o, firstName: "Sam", lastName: "Rivera-Kim", dateOfBirth: "2018-05-11", lifecycleStage: "member" },
    { ...o, firstName: "Pat", lastName: "Okafor", email: "pat@example.com", lifecycleStage: "member" },
    { ...o, firstName: "Chris", lastName: "Lane", email: "chris@example.com", lifecycleStage: "lead" },
  ]).returning();

  // Sam is under 13: no login identity.
  await db.insert(s.loginIdentity).values([
    { ...o, personId: alex.id, kind: "email", value: "alex@example.com", isPrimary: true, verifiedAt: new Date("2025-09-01") },
    { ...o, personId: alex.id, kind: "phone", value: "+12155550101" },
    { ...o, personId: jordan.id, kind: "email", value: "jordan@example.com", isPrimary: true, verifiedAt: new Date("2025-09-03") },
    { ...o, personId: pat.id, kind: "email", value: "pat@example.com", isPrimary: true },
  ]);

  const [riveraHh, kimHh, okaforHh] = await db.insert(s.household).values([
    { ...o, name: "Rivera household", primaryPersonId: alex.id },
    { ...o, name: "Kim household", primaryPersonId: jordan.id },
    { ...o, name: "Okafor household", primaryPersonId: pat.id },
  ]).returning();
  await db.insert(s.householdMember).values([
    { ...o, householdId: riveraHh.id, personId: alex.id, relationship: "adult", canCharge: true },
    { ...o, householdId: riveraHh.id, personId: sam.id, relationship: "dependent", canCharge: true, chargeLimitCentsPerDay: 1500, billingShareBp: 5000 },
    { ...o, householdId: kimHh.id, personId: jordan.id, relationship: "adult", canCharge: true },
    { ...o, householdId: kimHh.id, personId: sam.id, relationship: "dependent", canCharge: false, billingShareBp: 5000 },
    { ...o, householdId: okaforHh.id, personId: pat.id, relationship: "adult", canCharge: true },
  ]);
  await db.insert(s.guardianship).values([
    { ...o, guardianPersonId: alex.id, minorPersonId: sam.id, verifiedByPersonId: pat.id, verifiedAt: new Date("2025-09-02") },
    { ...o, guardianPersonId: jordan.id, minorPersonId: sam.id, canViewMedical: true, canPickUp: true, verifiedByPersonId: pat.id, verifiedAt: new Date("2025-09-04") },
  ]);

  // ── Groups and roles ────────────────────────────────────────────────────
  const g = async (v: Omit<typeof s.personGroup.$inferInsert, "organizationId">) =>
    (await db.insert(s.personGroup).values({ ...o, ...v }).returning())[0];
  const members = await g({ name: "Members", kind: "custom" });
  const board = await g({ name: "Board", kind: "committee" });
  const frontDesk = await g({ name: "Front desk", kind: "staff_department" });
  const youthHockey = await g({ name: "Youth hockey", kind: "program", sportId: hockey.id, seasonId: season.id });
  const mites = await g({ name: "Mites", kind: "level", parentGroupId: youthHockey.id, sportId: hockey.id, seasonId: season.id });
  const mensHockey = await g({ name: "Men's hockey", kind: "program", sportId: hockey.id, seasonId: season.id });
  const oldTimers = await g({ name: "Old-Timers", kind: "team", sportId: hockey.id, seasonId: season.id });
  const adultFigure = await g({ name: "Adult figure skating", kind: "program", sportId: figure.id, seasonId: season.id });
  const mitesParents = await g({ name: "Mites parents", kind: "parents_of", parentGroupId: mites.id, membershipRule: "rule", ruleDefinition: { guardiansOfGroup: "Mites" } });

  await db.insert(s.groupMember).values([
    ...[alex, jordan, sam, pat].map((p) => ({ ...o, groupId: members.id, personId: p.id, source: "entitlement" as const })),
    { ...o, groupId: board.id, personId: alex.id },
    { ...o, groupId: board.id, personId: pat.id },
    { ...o, groupId: frontDesk.id, personId: alex.id },
    { ...o, groupId: mensHockey.id, personId: alex.id, source: "registration" },
    { ...o, groupId: oldTimers.id, personId: alex.id, source: "roster" },
    { ...o, groupId: oldTimers.id, personId: pat.id, source: "roster" },
    { ...o, groupId: adultFigure.id, personId: alex.id, source: "registration" },
    { ...o, groupId: mites.id, personId: sam.id, source: "registration" },
    { ...o, groupId: mitesParents.id, personId: alex.id, source: "rule" },
    { ...o, groupId: mitesParents.id, personId: jordan.id, source: "rule" },
  ]);

  const roles = await db.insert(s.roleType).values([
    { ...o, key: "member", name: "Member", tier: "member" },
    { ...o, key: "front_desk", name: "Front desk", tier: "staff" },
    { ...o, key: "board_member", name: "Board member", tier: "governance" },
    { ...o, key: "program_head", name: "Program head", tier: "volunteer" },
    { ...o, key: "player", name: "Player", tier: "participant" },
    { ...o, key: "skater", name: "Skater", tier: "participant" },
    { ...o, key: "session_host", name: "Session host", tier: "volunteer" },
  ]).returning();
  const role = Object.fromEntries(roles.map((r) => [r.key, r.id]));
  const from = "2026-09-01";
  await db.insert(s.roleAssignment).values([
    { ...o, personId: alex.id, roleTypeId: role.member, startsOn: "2019-09-01" },
    { ...o, personId: alex.id, roleTypeId: role.front_desk, scopeGroupId: frontDesk.id, startsOn: "2024-10-01" },
    { ...o, personId: alex.id, roleTypeId: role.board_member, scopeGroupId: board.id, startsOn: "2025-06-01", endsOn: "2027-05-31" },
    { ...o, personId: alex.id, roleTypeId: role.skater, scopeGroupId: adultFigure.id, startsOn: from },
    { ...o, personId: alex.id, roleTypeId: role.player, scopeGroupId: mensHockey.id, startsOn: from },
    { ...o, personId: alex.id, roleTypeId: role.player, scopeGroupId: oldTimers.id, startsOn: from },
    { ...o, personId: alex.id, roleTypeId: role.session_host, startsOn: from },
    { ...o, personId: sam.id, roleTypeId: role.player, scopeGroupId: mites.id, startsOn: from },
    { ...o, personId: pat.id, roleTypeId: role.program_head, scopeGroupId: oldTimers.id, startsOn: from },
    { ...o, personId: jordan.id, roleTypeId: role.member, startsOn: "2019-09-01" },
  ]);

  const [pennCharter] = await db.insert(s.externalOrg).values({ ...o, name: "Penn Charter Hockey", kinds: ["ice_renter"] }).returning();
  const [snackVendor] = await db.insert(s.externalOrg).values({ ...o, name: "Hot Stove Concessions", kinds: ["vendor"] }).returning();

  // ── Schedule: plan → allocations → sessions ─────────────────────────────
  const [plan] = await db.insert(s.allocationPlan).values({
    ...o, name: "2026–27 ice plan", status: "published", startsOn: season.startsOn, endsOn: season.endsOn,
    approvedByPersonId: pat.id, approvedAt: new Date("2026-09-10"), publishedAt: new Date("2026-09-12"),
  }).returning();

  type Block = { title: string; kind: "program" | "shared" | "contract"; weekday: number; start: string; end: string; space?: string; owners: { groupId?: string; externalOrgId?: string }[]; rate?: number };
  const blocks: Block[] = [
    { title: "Men's hockey", kind: "program", weekday: 1, start: "20:30", end: "21:45", owners: [{ groupId: mensHockey.id }] },
    { title: "Penn Charter practice", kind: "contract", weekday: 2, start: "18:00", end: "19:30", owners: [{ externalOrgId: pennCharter.id }], rate: 45000 },
    { title: "Old-Timers", kind: "program", weekday: 3, start: "21:00", end: "22:15", owners: [{ groupId: oldTimers.id }] },
    { title: "Members' mixed skate", kind: "shared", weekday: 5, start: "21:00", end: "22:30", owners: [{ groupId: mensHockey.id }, { groupId: adultFigure.id }] },
    { title: "Adult figure freestyle", kind: "program", weekday: 6, start: "07:00", end: "08:30", owners: [{ groupId: adultFigure.id }] },
    { title: "Mites practice", kind: "program", weekday: 6, start: "08:45", end: "09:45", space: eastHalf.id, owners: [{ groupId: mites.id }] },
  ];

  const sessions: Record<string, typeof s.scheduledSession.$inferSelect> = {};
  for (const b of blocks) {
    const spaceId = b.space ?? mainRink.id;
    const [alloc] = await db.insert(s.allocation).values({
      ...o, planId: plan.id, spaceId, kind: b.kind, title: b.title, weekday: b.weekday,
      startTime: b.start, endTime: b.end, validFrom: season.startsOn, validUntil: season.endsOn, rateCentsPerHour: b.rate,
    }).returning();
    await db.insert(s.allocationOwner).values(b.owners.map((ow) => ({ ...o, allocationId: alloc.id, ...ow })));
    const day = addDays(WEEK, (b.weekday + 6) % 7); // weekday 1 = Monday = WEEK
    const isMixed = b.kind === "shared";
    const [sess] = await db.insert(s.scheduledSession).values({
      ...o, allocationId: alloc.id, spaceId, title: b.title, startsAt: at(day, b.start), endsAt: at(day, b.end),
      status: isMixed ? "tentative" : "confirmed", capacity: isMixed ? 40 : null,
      minHosts: isMixed ? 1 : 0, minSignups: isMixed ? 8 : 0,
      activationCutoffAt: isMixed ? at(day, "12:00") : null,
    }).returning();
    sessions[b.title] = sess;
    const eligible = isMixed ? [members.id] : b.owners.flatMap((ow) => (ow.groupId ? [ow.groupId] : []));
    if (eligible.length) await db.insert(s.sessionEligibleGroup).values(eligible.map((groupId) => ({ ...o, sessionId: sess.id, groupId })));
  }

  // ── Commerce: offerings, prices, entitlements ───────────────────────────
  const off = async (v: Omit<typeof s.offering.$inferInsert, "organizationId">, prices: { label: string; amountCents: number; audienceKey?: string }[]) => {
    const [row] = await db.insert(s.offering).values({ ...o, ...v }).returning();
    await db.insert(s.price).values(prices.map((p) => ({ ...o, offeringId: row.id, ...p })));
    return row;
  };
  const membership = await off({ kind: "membership", name: "Family membership 2026–27", seasonId: season.id, grantsGroupId: members.id }, [{ label: "Family", amountCents: 145000 }]);
  const mensReg = await off({ kind: "program_registration", name: "Men's hockey 2026–27", seasonId: season.id, sportId: hockey.id, grantsGroupId: mensHockey.id, capacity: 40 }, [{ label: "Member", amountCents: 52000, audienceKey: "member" }]);
  const mitesReg = await off({ kind: "program_registration", name: "Mites 2026–27", seasonId: season.id, sportId: hockey.id, grantsGroupId: mites.id, capacity: 24, details: { minAge: 7, maxAge: 8 } }, [{ label: "Member", amountCents: 60000, audienceKey: "member" }]);
  const punch = await off({ kind: "punch_card", name: "Freestyle 10-pack", sportId: figure.id, details: { uses: 10 } }, [{ label: "Member", amountCents: 15000, audienceKey: "member" }]);
  const guestPass = await off({ kind: "guest_pass", name: "Guest pass (member-nominated)" }, [{ label: "Guest", amountCents: 1500 }]);
  const cocoa = await off({ kind: "product", name: "Hot chocolate", fulfilledBy: "vendor", vendorExternalOrgId: snackVendor.id }, [{ label: "Each", amountCents: 300 }]);
  await off({ kind: "ice_contract", name: "Contract ice (hourly)" }, [{ label: "Prime time", amountCents: 45000, audienceKey: "external" }]);

  const [riveraAcct, kimAcct, okaforAcct] = await db.insert(s.billingAccount).values([
    { ...o, householdId: riveraHh.id, name: "Rivera house account", policy: "credit", creditLimitCents: 200000 },
    { ...o, householdId: kimHh.id, name: "Kim house account", policy: "credit", creditLimitCents: 200000 },
    { ...o, householdId: okaforHh.id, name: "Okafor house account", policy: "credit" },
  ]).returning();
  await db.insert(s.billingAccount).values({ ...o, externalOrgId: pennCharter.id, name: "Penn Charter contract", policy: "credit" });

  const seasonFrom = new Date("2026-10-01T00:00:00-04:00");
  const seasonTo = new Date("2027-03-31T23:59:59-04:00");
  const ent = async (v: Omit<typeof s.entitlement.$inferInsert, "organizationId">) =>
    (await db.insert(s.entitlement).values({ ...o, status: "active", validFrom: seasonFrom, validUntil: seasonTo, ...v }).returning())[0];
  const riveraMembership = await ent({ offeringId: membership.id, holderHouseholdId: riveraHh.id, billingAccountId: riveraAcct.id });
  await ent({ offeringId: membership.id, holderHouseholdId: kimHh.id, billingAccountId: kimAcct.id });
  await ent({ offeringId: membership.id, holderHouseholdId: okaforHh.id, billingAccountId: okaforAcct.id });
  const alexMens = await ent({ offeringId: mensReg.id, holderPersonId: alex.id, billingAccountId: riveraAcct.id });
  const alexPunch = await ent({ offeringId: punch.id, holderPersonId: alex.id, billingAccountId: riveraAcct.id, usesTotal: 10, usesRemaining: 8, validUntil: null });
  // Sam's registration is split between both households, so it has no single paying account.
  const samMites = await ent({ offeringId: mitesReg.id, holderPersonId: sam.id, billingAccountId: null });
  const chrisGuest = await ent({
    offeringId: guestPass.id, holderPersonId: chris.id, sponsorPersonId: alex.id, billingAccountId: riveraAcct.id,
    validFrom: at("2026-12-18", "00:00"), validUntil: at("2026-12-18", "23:59"), usesTotal: 1, usesRemaining: 1, details: { forDate: "2026-12-18" },
  });

  // ── Participation this week ─────────────────────────────────────────────
  const part = (title: string, personId: string, v: Partial<typeof s.sessionParticipant.$inferInsert> = {}) =>
    ({ ...o, sessionId: sessions[title].id, personId, ...v });
  await db.insert(s.sessionParticipant).values([
    part("Men's hockey", alex.id, { entitlementId: alexMens.id }),
    part("Old-Timers", alex.id),
    part("Old-Timers", pat.id),
    part("Members' mixed skate", alex.id, { role: "host" }),
    part("Members' mixed skate", alex.id, { entitlementId: riveraMembership.id }),
    part("Members' mixed skate", chris.id, { entitlementId: chrisGuest.id }),
    part("Adult figure freestyle", alex.id, { entitlementId: alexPunch.id }),
    part("Mites practice", sam.id, { entitlementId: samMites.id }),
  ]);

  await db.insert(s.iceTrade).values({
    ...o, offeredByGroupId: oldTimers.id, offeredToGroupId: mensHockey.id, offeredByPersonId: pat.id,
    giveSessionId: sessions["Old-Timers"].id, wantSessionId: sessions["Men's hockey"].id,
    note: "Holiday week: swap Wednesday for Monday?",
  });

  // ── Money: November invoice (paid), December charges (open) ────────────
  const [novInv] = await db.insert(s.invoice).values({
    ...o, billingAccountId: riveraAcct.id, number: "WSC-2026-11-0001", periodStart: "2026-11-01", periodEnd: "2026-11-30",
    issuedAt: new Date("2026-12-01T09:00:00-05:00"), dueAt: new Date("2026-12-15T23:59:00-05:00"), totalCents: 31500, status: "paid",
  }).returning();
  const ch = (v: Omit<typeof s.charge.$inferInsert, "organizationId" | "amountCents"> & { unitAmountCents: number; quantity?: number }) =>
    ({ ...o, ...v, amountCents: (v.quantity ?? 1) * v.unitAmountCents });
  const mitesHalf = (60000 * 5000) / 10000;
  await db.insert(s.charge).values([
    ch({ billingAccountId: riveraAcct.id, personId: alex.id, offeringId: punch.id, entitlementId: alexPunch.id, description: "Freestyle 10-pack", unitAmountCents: 15000, channel: "front_desk", occurredAt: new Date("2026-11-07T08:40:00-05:00"), invoiceId: novInv.id }),
    ch({ billingAccountId: riveraAcct.id, personId: sam.id, chargedByPersonId: alex.id, offeringId: cocoa.id, description: "Hot chocolate", quantity: 2, unitAmountCents: 300, channel: "snack_bar", occurredAt: new Date("2026-11-21T09:50:00-05:00"), invoiceId: novInv.id }),
    ch({ billingAccountId: riveraAcct.id, personId: alex.id, offeringId: mensReg.id, description: "Men's hockey — November installment", unitAmountCents: 15900, channel: "online", occurredAt: new Date("2026-11-01T00:00:00-04:00"), invoiceId: novInv.id }),
    // December, not yet invoiced
    ch({ billingAccountId: riveraAcct.id, personId: sam.id, offeringId: mitesReg.id, entitlementId: samMites.id, description: "Mites 2026–27 (50% share)", unitAmountCents: mitesHalf, channel: "online", occurredAt: new Date("2026-12-01T10:00:00-05:00") }),
    ch({ billingAccountId: riveraAcct.id, personId: chris.id, chargedByPersonId: alex.id, offeringId: guestPass.id, entitlementId: chrisGuest.id, description: "Guest pass — Chris Lane, Dec 18", unitAmountCents: 1500, channel: "online", occurredAt: new Date("2026-12-11T19:00:00-05:00") }),
    ch({ billingAccountId: riveraAcct.id, personId: sam.id, chargedByPersonId: sam.id, offeringId: cocoa.id, description: "Hot chocolate", unitAmountCents: 300, channel: "snack_bar", occurredAt: new Date("2026-12-05T09:55:00-05:00") }),
    ch({ billingAccountId: riveraAcct.id, personId: alex.id, description: "Skate sharpening", unitAmountCents: 1200, channel: "pro_shop", occurredAt: new Date("2026-12-09T18:30:00-05:00") }),
    ch({ billingAccountId: kimAcct.id, personId: sam.id, offeringId: mitesReg.id, entitlementId: samMites.id, description: "Mites 2026–27 (50% share)", unitAmountCents: mitesHalf, channel: "online", occurredAt: new Date("2026-12-01T10:00:00-05:00") }),
  ]);
  await db.insert(s.payment).values({
    ...o, billingAccountId: riveraAcct.id, invoiceId: novInv.id, amountCents: 31500, method: "card", status: "succeeded",
    receivedAt: new Date("2026-12-03T20:12:00-05:00"), processorRef: "pi_demo_0001",
  });

  // ── Policies (Wissahickon's rules as data) ──────────────────────────────
  const eff = new Date("2026-09-01T00:00:00-04:00");
  await db.insert(s.policy).values([
    { ...o, kind: "access", effectiveFrom: eff, settings: { membership: "application_only", sponsorsRequired: 2, boardApproval: true } },
    { ...o, kind: "capacity", effectiveFrom: eff, settings: { memberCap: 1200, countedBy: "person" } },
    { ...o, kind: "guest", effectiveFrom: eff, settings: { nominatedBy: "member", maxVisitsPerGuestPerSeason: 3, sponsorPays: true } },
    { ...o, kind: "account", effectiveFrom: eff, settings: { policy: "credit", cycle: "monthly", agingLimit: "half_season", enforcement: "block_charging" } },
    { ...o, kind: "activation", effectiveFrom: eff, settings: { appliesTo: "shared", minHosts: 1, minSignups: 8, cutoffHoursBefore: 9, onFail: "auto_cancel" } },
  ]);

  const counts = await sqlClient<{ t: string; n: number }[]>`
    select relname as t, n_live_tup::int as n from pg_stat_user_tables order by relname`;
  const [{ n: total }] = await sqlClient<{ n: number }[]>`select count(*)::int as n from person`;
  console.log(`Seeded ${dbName}: ${total} people, ${Object.keys(sessions).length} sessions this week, ${counts.length} tables.`);
}

main().then(() => sqlClient.end()).catch(async (e) => {
  console.error(e);
  await sqlClient.end();
  process.exit(1);
});

