import { timestamp, uuid } from "drizzle-orm/pg-core";

/** Primary key for every table: a random UUID. */
export const id = () => uuid().primaryKey().defaultRandom();

/** Row creation time. All times are timestamptz (stored in UTC). */
export const createdAt = () => timestamp({ withTimezone: true }).notNull().defaultNow();
export const updatedAt = () => timestamp({ withTimezone: true }).notNull().defaultNow();

/** A point in time, with time zone. */
export const at = () => timestamp({ withTimezone: true });
