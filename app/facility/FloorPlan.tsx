"use client";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, useTransition, type ReactNode } from "react";
import type { Room } from "@/lib/facility-data";
import { saveLayoutAction } from "./actions";

type Box = Pick<Room, "x" | "y" | "w" | "h" | "name">;
/** On a wide screen the plan takes about half the column (three quarters of three quarters), centred, so the page fits one screen; on a phone, all of it. */
const W = 625, H = 364, PAD = 24, LEGEND = 36;
const SNAP = 5;
const snap = (v: number) => Math.round(v / SNAP) * SNAP;
const STATE_TEXT: Record<Room["state"], string> = { closed: "Out of service", work: "Work order", busy: "In use", ok: "Fine" };
const FLOORS = [{ n: 1 as const, name: "Ice level" }, { n: 2 as const, name: "Second floor" }];
/** How long the floors take to swap (matches --dur-slow). */
const SWAP_MS = 420;

/**
 * The building, one floor at a time, top-down and the column's full width. Each floor is the architects' traced
 * linework (public/facility, from design/plans/trace_floors.py) over its rooms' coloured areas; the second floor shows
 * the rink and east wing greyed beneath it. Switching floors lifts one away as the other settles in.
 * Picking a room opens it in a modal (`detail`, rendered by the page for the room in the URL).
 * Edit layout lets staff drag rooms; edits on either floor save together.
 */
export function FloorPlan({ rooms, selected, canEdit, detail }: { rooms: Room[]; selected: string | null; canEdit: boolean; detail?: ReactNode }) {
  const router = useRouter();
  const selRoom = rooms.find((r) => r.id === selected) ?? null;
  const [floor, setFloor] = useState<1 | 2>(selRoom?.floor ?? 1);
  const [leaving, setLeaving] = useState<1 | 2 | null>(null);
  const [dir, setDir] = useState<"up" | "down" | null>(null); // the last switch's way; none before the first
  const [hover, setHover] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [boxes, setBoxes] = useState<Record<string, Box>>({});
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const [fit, setFit] = useState(1);
  const [narrow, setNarrow] = useState(false); // phone: thin padding, no legend row
  const drag = useRef<{ id: string; x: number; y: number; box: Box; resize: boolean; scale: number } | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const box = (r: Room): Box => boxes[r.id] ?? r;
  const changed = Object.keys(boxes);

  // A room picked from a link brings its floor.
  useEffect(() => { if (selRoom) setFloor(selRoom.floor); }, [selRoom?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // The room's modal follows the URL: open while a room is picked and its details have come.
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (detail && selRoom && !d.open) d.showModal();
    if (!detail && d.open) d.close();
  }, [detail, selRoom?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // The plan keeps its 625 × 364 coordinates and is scaled to the stage's width.
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => { const w = e.contentRect.width; setNarrow(w < 640); setFit(Math.max(0.3, w < 640 ? (w - 16) / W : (0.5625 * (w - 2 * PAD)) / W)); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pickFloor = (n: 1 | 2) => {
    if (n === floor) return;
    setHover(null);
    setLeaving(floor);
    setDir(n > floor ? "up" : "down");
    setFloor(n);
    window.setTimeout(() => setLeaving((l) => (l === floor ? null : l)), SWAP_MS);
  };

  const down = (e: React.PointerEvent, r: Room, resize: boolean) => {
    if (!editing) return;
    e.preventDefault();
    e.stopPropagation();
    const plan = (e.currentTarget as HTMLElement).closest(".fp-plan") as HTMLElement;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { id: r.id, x: e.clientX, y: e.clientY, box: box(r), resize, scale: plan.getBoundingClientRect().width / plan.offsetWidth };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = (e.clientX - d.x) / d.scale, dy = (e.clientY - d.y) / d.scale;
    // Rooms stay on the slab.
    const next = d.resize
      ? { ...d.box, w: Math.min(W - d.box.x, Math.max(10, snap(d.box.w + dx))), h: Math.min(H - d.box.y, Math.max(10, snap(d.box.h + dy))) }
      : { ...d.box, x: Math.min(W - d.box.w, Math.max(0, snap(d.box.x + dx))), y: Math.min(H - d.box.h, Math.max(0, snap(d.box.y + dy))) };
    setBoxes((b) => ({ ...b, [d.id]: next }));
  };
  const up = () => { drag.current = null; };
  const rename = (r: Room) => {
    // Rinks keep their names: public skating and the schedule find them by name.
    if (!editing || r.type === "rink" || r.type === "half_rink") return;
    const name = window.prompt("Room name", box(r).name)?.trim();
    if (!name) return;
    if (name.length > 60) { setError("Room names can be up to 60 characters."); return; }
    setError("");
    setBoxes((b) => ({ ...b, [r.id]: { ...box(r), name } }));
  };
  const save = () => start(async () => {
    const res = await saveLayoutAction(changed.map((id) => {
      const r = rooms.find((x) => x.id === id)!, b = boxes[id];
      return { id, x: b.x, y: b.y, w: b.w, h: b.h, ...(b.name !== r.name ? { name: b.name } : {}) };
    }));
    if (res !== "ok") { setError("That didn't save. Try again."); return; }
    // In one transition with the refresh, so rooms stay put until the saved plan arrives.
    start(() => {
      setBoxes({});
      setEditing(false);
      setError("");
      router.refresh();
    });
  });
  const open = (r: Room) => { if (!editing) router.push(`/facility?room=${r.id}`, { scroll: false }); };
  // Closing the modal drops the room from the URL, unless one of its links is already taking us to the Rooms tab.
  const closeModal = () => { if (!new URLSearchParams(window.location.search).get("view")) router.push("/facility", { scroll: false }); };

  const issues = (n: 1 | 2) => rooms.filter((r) => r.floor === n && !r.planned && (r.state === "work" || r.state === "closed")).length;
  const unsaved = (n: 1 | 2) => changed.filter((id) => rooms.find((r) => r.id === id)?.floor === n).length;
  const stageH = Math.round(H * fit + (narrow ? 16 : 2 * PAD + LEGEND));

  const plan = (n: 1 | 2, role: "in" | "out") => (
    <div key={`${n}-${role}`} className={`fp-floor${dir ? ` fp-floor--${role}${dir === "up" ? " fp-floor--up" : ""}` : ""}`} aria-hidden={role === "out" || undefined}
      style={{ width: W * fit, height: H * fit }}>
      <div className="fp-plan" style={{ transform: `scale(${fit})` }} onPointerMove={role === "in" ? move : undefined} onPointerUp={up}>
        {n === 2 && <img className="fp-lines fp-lines--ghost" src="/facility/second-floor-ghost.svg" alt="" width={W} height={H} draggable={false} />}
        {rooms.filter((r) => r.floor === n).map((r) => {
          const b = box(r);
          const cls = ["fp-room", `fp-room--${r.state}`, r.type === "rink" ? "fp-room--ice" : "", r.guess && !boxes[r.id] ? "fp-room--guess" : "",
            r.planned ? "fp-room--planned" : "", selected === r.id ? "fp-room--sel" : "", hover === r.id ? "fp-room--hover" : "", boxes[r.id] ? "fp-room--moved" : ""].filter(Boolean).join(" ");
          return (
            <button key={r.id} type="button" className={cls} aria-label={`${b.name}: ${r.planned ? "Planned" : STATE_TEXT[r.state]}`} title={b.name}
              tabIndex={role === "out" ? -1 : undefined}
              style={{ left: `${(b.x / W) * 100}%`, top: `${(b.y / H) * 100}%`, width: `${(b.w / W) * 100}%`, height: `${(b.h / H) * 100}%` }}
              onPointerDown={(e) => down(e, r, false)} onDoubleClick={() => rename(r)}
              onPointerEnter={() => setHover(r.id)} onPointerLeave={() => setHover((h) => (h === r.id ? null : h))}
              onClick={() => open(r)}>
              <span className="fp-room__name">{label(b, fit, SHORT[r.type])}</span>
              {editing && <span className="fp-grip" onPointerDown={(e) => down(e, r, true)} aria-hidden />}
            </button>
          );
        })}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="fp-lines" src={n === 1 ? "/facility/ice-level.svg" : "/facility/second-floor.svg"} alt="" width={W} height={H} draggable={false} />
      </div>
    </div>
  );

  return (
    <div className={`fp${editing ? " fp--edit" : ""}`}>
      <div className="fp-bar">
        <FloorTabs floor={floor} onPick={pickFloor} tabs={FLOORS.map((f) => ({ ...f, issues: issues(f.n), unsaved: unsaved(f.n) }))} />
        <span className="grow" />
        {canEdit && !editing && <button type="button" className="rq-btn rq-btn--sm" onClick={() => setEditing(true)}>Edit layout</button>}
        {editing && <>
          <button type="button" className="rq-btn rq-btn--sm" onClick={() => { setBoxes({}); setEditing(false); setError(""); }}>Cancel</button>
          <button type="button" className="rq-btn rq-btn--sm rq-btn--primary" disabled={!changed.length || pending} onClick={save}>{pending ? "Saving…" : `Save${changed.length ? ` ${changed.length}` : ""}`}</button>
        </>}
      </div>
      {editing && <p className="small muted fp-hint">Drag a room to move it, drag its corner to resize, double-click to rename. Changes on both floors save together.</p>}
      {error && <p className="small amount--bad" role="alert">{error}</p>}

      <div ref={stage} className={`fp-stage${narrow ? " fp-stage--narrow" : ""}`} style={{ height: `${stageH}px` }} role="tabpanel" aria-label={FLOORS[floor - 1].name}>
        {leaving !== null && plan(leaving, "out")}
        {plan(floor, "in")}
        <div className="fp-legend" aria-hidden="true">
          <span><i className="fp-dot fp-dot--ok" />Fine</span><span><i className="fp-dot fp-dot--busy" />In use</span>
          <span><i className="fp-dot fp-dot--work" />Work order</span><span><i className="fp-dot fp-dot--closed" />Out of service</span>
          <span><i className="fp-dot fp-dot--guess" />Placed by guess</span><span><i className="fp-dot fp-dot--planned" />Planned</span>
        </div>
      </div>

      <dialog ref={dialog} className="fp-modal" aria-label={selRoom?.name ?? "Room"} onClose={closeModal}
        onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
        <div className="fp-modal__body">
          <button type="button" className="fp-modal__x" aria-label="Close" onClick={() => dialog.current?.close()}>×</button>
          {detail}
        </div>
      </dialog>
    </div>
  );
}

/** What a room is called when its name won't fit: the plans' own shorthand. */
const SHORT: Record<string, string> = { restroom: "WC", office: "Office", rental: "Rental", mechanical: "Plant", snack_bar: "Snacks", pro_shop: "Shop", lobby: "Lobby", storage: "Store" };

/** A room's label on the plan: its name, else its number, its type's shorthand or its first word, whichever fits first. */
function label(b: Box, scale: number, short?: string) {
  // Labels scale with the plan, so measure in plan units: 600 9px Inter runs about 5.4 units a character,
  // 10.5 a line. Show a name only if it wraps whole; never cut a word ("Women'"), fall back to the room
  // number, a shorthand or the first word, else leave it blank: the list and the aria-label carry the full name.
  if (9 * scale < 7) return "";
  const room = b.w - 6, rows = Math.floor((b.h - 4) / 10.5);
  const fits = (words: string[]) => {
    let lines = 1, used = 0;
    for (const w of words) {
      const len = w.length * 5.4;
      if (len > room) return false;
      if (used && used + 5.4 + len > room) { lines++; used = len; } else used += (used ? 5.4 : 0) + len;
    }
    return lines <= rows;
  };
  const words = b.name.split(/\s+/);
  if (fits(words)) return b.name;
  const n = b.name.match(/(\d+)\s*$/)?.[1];
  if (n) return n;
  if (short && fits([short])) return short;
  return fits([words[0]]) ? words[0] : "";
}

/** The floor tabs, with an indicator that slides to the chosen floor. */
function FloorTabs({ floor, tabs, onPick }: { floor: 1 | 2; tabs: { n: 1 | 2; name: string; issues: number; unsaved: number }[]; onPick: (n: 1 | 2) => void }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [ind, setInd] = useState<{ left: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const el = wrap.current?.querySelector<HTMLElement>(`[data-floor="${floor}"]`);
    if (el) setInd({ left: el.offsetLeft, width: el.offsetWidth });
  }, [floor, tabs]);
  const key = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const next = floor === 1 ? 2 : 1;
    onPick(next);
    wrap.current?.querySelector<HTMLElement>(`[data-floor="${next}"]`)?.focus();
  };
  return (
    <div ref={wrap} className="fp-tabs" role="tablist" aria-label="Floor" onKeyDown={key}>
      {ind && <span className="fp-tabs__ind" style={{ transform: `translateX(${ind.left}px)`, width: ind.width }} aria-hidden />}
      {tabs.map((t) => (
        <button key={t.n} type="button" role="tab" data-floor={t.n} aria-selected={floor === t.n} tabIndex={floor === t.n ? 0 : -1}
          className="fp-tabs__tab" onClick={() => onPick(t.n)}>
          {t.name}
          {t.issues > 0 && <span className="fp-tabs__count" title={`${t.issues} with a work order or out of service`}>{t.issues}</span>}
          {t.unsaved > 0 && <span className="fp-tabs__unsaved">{t.unsaved} unsaved</span>}
        </button>
      ))}
    </div>
  );
}
