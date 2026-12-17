/**
 * Shared start for db:seed and db:import: wipe rinq_dev, then create the club,
 * its facility and spaces, sports and the current season.
 */
import { ensureClubPolicies } from "../lib/policy-defaults";
import { assertDevDatabase, db, sqlClient } from "./client";
import * as s from "./schema";

export async function resetDatabase() {
  const name = await assertDevDatabase();
  const tables = await sqlClient<{ t: string }[]>`
    select tablename as t from pg_tables where schemaname = 'public'`;
  await sqlClient.unsafe(`truncate ${tables.map((r) => `"${r.t}"`).join(", ")} restart identity cascade`);
  return name;
}

export async function createClubBase() {
  const [org] = await db.insert(s.organization).values({
    name: "Wissahickon Skating Club", slug: "wissahickon", timezone: "America/New_York", template: "members_club",
  }).returning();
  const o = { organizationId: org.id };
  await ensureClubPolicies(org.id);

  const [fac] = await db.insert(s.facility).values({ ...o, name: "Wissahickon Skating Club", address: "550 W Willow Grove Ave, Philadelphia, PA" }).returning();
  const [rinkT, halfT, lockerT, snackT] = await db.insert(s.spaceType).values([
    { ...o, key: "rink", name: "Rink" },
    { ...o, key: "half_rink", name: "Half rink" },
    { ...o, key: "locker_room", name: "Locker room", schedulable: true },
    { ...o, key: "snack_bar", name: "Snack bar", schedulable: false },
  ]).returning();
  const [mainRink] = await db.insert(s.space).values({ ...o, facilityId: fac.id, spaceTypeId: rinkT.id, name: "Main rink", capacity: 120, bufferMinutes: 15, attributes: { surface: "200x85" } }).returning();
  const [eastHalf, westHalf] = await db.insert(s.space).values([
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

  return { org, o, fac, mainRink, eastHalf, westHalf, hockey, figure, season };
}
