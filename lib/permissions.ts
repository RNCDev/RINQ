/**
 * The permission catalog. A permission is a check in code, so the list lives here;
 * which roles grant which permissions is data that board admins edit (role_permission).
 * New features add their permissions to this list.
 */
export type PermissionKey = "club.view" | "people.search" | "accounts.view" | "team.manage" | "roles.manage" | "audit.view"
  | "messages.inbox" | "messages.announce" | "messages.moderate" | "forms.manage" | "medical.view"
  | "tickets.sell" | "tickets.manage" | "accounts.export" | "facility.view" | "facility.manage";

export type Permission = {
  key: PermissionKey;
  label: string;
  description: string;
  /** Scopable permissions can be limited to a team or division; the rest count only when held club-wide. */
  scopable: boolean;
};

export const PERMISSIONS: Permission[] = [
  { key: "club.view", label: "See the Club tab", description: "Club numbers, every division, today on the rink, and the gaps staff need to close.", scopable: false },
  { key: "people.search", label: "Search people", description: "Look anyone in the club up by name.", scopable: false },
  { key: "accounts.view", label: "See house accounts", description: "Which house accounts owe money, and how much.", scopable: false },
  { key: "team.manage", label: "Run a team", description: "The Teams tab: roster with guardian status, next ice, and team messages.", scopable: true },
  { key: "roles.manage", label: "Manage roles", description: "Create and change roles, and give them to people.", scopable: false },
  { key: "audit.view", label: "See the change log", description: "Who changed which role or permission, and when.", scopable: false },
  { key: "messages.inbox", label: "Read the club inbox", description: "See every member's Club office thread and answer as the club office.", scopable: false },
  { key: "messages.announce", label: "Post announcements", description: "Post pinned announcements: to the whole club, or to one team or division.", scopable: true },
  { key: "forms.manage", label: "Manage forms", description: "Edit the club's waiver and forms, publish new versions, and see who still owes them.", scopable: false },
  { key: "medical.view", label: "See medical details", description: "Read anyone's medical details and emergency contacts. Every look goes in the change log.", scopable: false },
  { key: "tickets.sell", label: "Sell tickets", description: "The Front desk: check people in, sell walk-ins, look up members.", scopable: false },
  { key: "tickets.manage", label: "Set ticket prices", description: "Prices, member discount and capacity for public sessions.", scopable: false },
  { key: "accounts.export", label: "Export to QuickBooks", description: "Download the club's journal and change how RINQ's money maps to QuickBooks accounts.", scopable: false },
  { key: "facility.view", label: "See the facility", description: "The Facility tab: both floors, rooms, work orders and closures.", scopable: false },
  { key: "facility.manage", label: "Manage the facility", description: "Edit the layout, run work orders, log readings, close rooms and the rink, and change locker rooms.", scopable: false },
  { key: "messages.moderate", label: "Moderate group chat", description: "Pin, unpin and remove messages in a team or division chat.", scopable: true },
];

export const PERMISSION_KEYS = PERMISSIONS.map((p) => p.key);
export const isPermissionKey = (k: string): k is PermissionKey => (PERMISSION_KEYS as string[]).includes(k);
export const permissionLabel = (k: string) => PERMISSIONS.find((p) => p.key === k)?.label ?? k;
