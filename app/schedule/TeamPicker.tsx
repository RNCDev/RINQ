"use client";
import { useRouter } from "next/navigation";
import type { ScheduledTeam } from "@/lib/schedule";

/** Team dropdown grouped by division; navigates on change (no submit button needed). */
export function TeamPicker({ teams, value, week }: { teams: ScheduledTeam[]; value: string; week: string }) {
  const router = useRouter();
  const mine = teams.filter((t) => t.mine);
  const byDivision = new Map<string, ScheduledTeam[]>();
  for (const t of teams) {
    const key = t.division ?? "Programs";
    byDivision.set(key, [...(byDivision.get(key) ?? []), t]);
  }
  return (
    <label className="rq-field teampicker">
      <span className="rq-label">Team</span>
      <select
        className="rq-input"
        value={value}
        onChange={(e) => router.push(`/schedule?${new URLSearchParams({ view: "team", week, team: e.target.value })}`)}
      >
        <option value="all">Whole rink (every team)</option>
        {mine.length > 0 && (
          <optgroup label="Yours">
            {mine.map((t) => <option key={`m${t.id}`} value={t.id}>{t.name}</option>)}
          </optgroup>
        )}
        {[...byDivision].map(([division, list]) => (
          <optgroup key={division} label={division}>
            {list.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </optgroup>
        ))}
      </select>
    </label>
  );
}
