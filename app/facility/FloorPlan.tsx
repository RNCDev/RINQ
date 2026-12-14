"use client";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, useTransition, type ReactNode } from "react";
import type { Room } from "@/lib/facility-data";
import { saveLayoutAction } from "./actions";

type Box = Pick<Room, "x" | "y" | "w" | "h" | "name">;
const W = 625, H = 348, PAD = 32, LEGEND = 28;
const SNAP = 5;
const snap = (v: number) => Math.round(v / SNAP) * SNAP;
const STATE_TEXT: Record<Room["state"], string> = { closed: "Out of service", work: "Work order", busy: "In use", ok: "Fine" };
const FLOORS = [{ n: 1 as const, name: "Ice level" }, { n: 2 as const, name: "Second floor" }];
// Rooms that need someone first, then the rest by name.
const RANK: Record<Room["state"], number> = { closed: 0, work: 1, busy: 2, ok: 3 };

/**
 * The building, one floor at a time. Tabs swap floors; the plan fills the stage, flat by default so the labels read,
 * with a 3D view to show the building off. Beside it, the floor's rooms (or the chosen room, from `detail`).
 * Edit layout flattens the plan for dragging; edits on either floor save together.
 */
export function FloorPlan({ rooms, selected, canEdit, detail }: { rooms: Room[]; selected: string | null; canEdit: boolean; detail?: ReactNode }) {
  const router = useRouter();
  const selRoom = rooms.find((r) => r.id === selected) ?? null;
  const [floor, setFloor] = useState<1 | 2>(selRoom?.floor ?? 1);
  const [view, setView] = useState<"plan" | "3d">("plan");
  const [hover, setHover] = useState<string | null>(null);
  const [showList, setShowList] = useState(!selRoom);
  const [editing, setEditing] = useState(false);
  const [boxes, setBoxes] = useState<Record<string, Box>>({});
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const [fit, setFit] = useState(1);
  const [narrow, setNarrow] = useState(false); // phone: thin padding, no legend row
  const drag = useRef<{ id: string; x: number; y: number; box: Box; resize: boolean; scale: number } | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const box = (r: Room): Box => boxes[r.id] ?? r;
  const changed = Object.keys(boxes);

  // A room picked (on the plan, in the list, or from a link) brings its floor and its details.
  useEffect(() => {
    if (!selRoom) return;
    setFloor(selRoom.floor);
    setShowList(false);
  }, [selRoom?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // The plan keeps its 625 × 348 coordinates and is scaled to fill the stage.
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => { const w = e.contentRect.width; setNarrow(w < 640); setFit(Math.max(0.4, (w - 2 * (w < 640 ? 12 : PAD)) / W)); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const down = (e: React.PointerEvent, r: Room, resize: boolean) => {
    if (!editing) return;
    e.preventDefault();
    e.stopPropagation();
    const plan = (e.currentTarget as HTMLElement).closest(".fp-plan") as HTMLElement;
    // Mid-flatten the plan's size isn't its final scale yet: wait for the transition to finish.
    if (plan.getAnimations().length) return;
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

  const onFloor = rooms.filter((r) => r.floor === floor);
  const listed = [...onFloor].sort((a, b) => (a.planned === b.planned ? 0 : a.planned ? 1 : -1) || RANK[a.state] - RANK[b.state] || a.name.localeCompare(b.name));
  const flat = editing || view === "plan";
  const issues = (n: 1 | 2) => rooms.filter((r) => r.floor === n && !r.planned && (r.state === "work" || r.state === "closed")).length;
  const unsaved = (n: 1 | 2) => changed.filter((id) => rooms.find((r) => r.id === id)?.floor === n).length;
  // Plan view zooms to the part of the slab this floor's rooms use (the second floor is a strip along one side);
  // 3D shows the whole building and Edit layout the whole slab, so rooms can go anywhere.
  const zoom = view === "plan" && !editing && onFloor.length > 0;
  const M = 12;
  const bb = zoom ? {
    x0: Math.max(0, Math.min(...onFloor.map((r) => box(r).x)) - M), y0: Math.max(0, Math.min(...onFloor.map((r) => box(r).y)) - M),
    x1: Math.min(W, Math.max(...onFloor.map((r) => box(r).x + box(r).w)) + M), y1: Math.min(H, Math.max(...onFloor.map((r) => box(r).y + box(r).h)) + M),
  } : { x0: 0, y0: 0, x1: W, y1: H };
  const scale = !flat ? fit * 0.8 : zoom ? Math.min((fit * W) / (bb.x1 - bb.x0), (fit * H) / (bb.y1 - bb.y0)) : fit;
  const shift = zoom ? { x: -((bb.x0 + bb.x1) / 2 - W / 2) * scale, y: -((bb.y0 + bb.y1) / 2 - H / 2) * scale } : { x: 0, y: 0 };
  const stageH = Math.max(narrow ? 160 : 320, Math.round((flat ? (bb.y1 - bb.y0) * scale : H * fit) + (narrow ? 24 : 2 * PAD + LEGEND)));

  return (
    <div className={`fp${editing ? " fp--edit" : ""}`}>
      <div className="fp-bar">
        <FloorTabs floor={floor} onPick={(n) => { setFloor(n); setHover(null); setShowList(selRoom?.floor !== n); }}
          tabs={FLOORS.map((f) => ({ ...f, issues: issues(f.n), unsaved: unsaved(f.n) }))} />
        <span className="grow" />
        {!editing && (
          <div className="rq-segmented" role="group" aria-label="View">
            <button type="button" className="rq-segmented__item" aria-pressed={view === "plan"} onClick={() => setView("plan")}>Plan</button>
            <button type="button" className="rq-segmented__item" aria-pressed={view === "3d"} onClick={() => setView("3d")}>3D</button>
          </div>
        )}
        {canEdit && !editing && <button type="button" className="rq-btn rq-btn--sm" onClick={() => setEditing(true)}>Edit layout</button>}
        {editing && <>
          <button type="button" className="rq-btn rq-btn--sm" onClick={() => { setBoxes({}); setEditing(false); setError(""); }}>Cancel</button>
          <button type="button" className="rq-btn rq-btn--sm rq-btn--primary" disabled={!changed.length || pending} onClick={save}>{pending ? "Saving…" : `Save${changed.length ? ` ${changed.length}` : ""}`}</button>
        </>}
      </div>
      {editing && <p className="small muted fp-hint">Drag a room to move it, drag its corner to resize, double-click to rename. Changes on both floors save together.</p>}
      {error && <p className="small amount--bad" role="alert">{error}</p>}

      <div className="fp-body">
        <div ref={stage} className={`fp-stage${narrow ? " fp-stage--narrow" : ""}`} style={{ height: `${stageH}px` }} role="tabpanel" aria-label={FLOORS[floor - 1].name}>
          <div key={floor} className="fp-stage__floor">
            <div className={`fp-plan${zoom ? " fp-plan--zoom" : ""}`} style={{ transform: flat ? `translate(${shift.x}px, ${shift.y}px) scale(${scale})` : `scale(${scale}) rotateX(52deg) rotateZ(-32deg)` }}
              onPointerMove={move} onPointerUp={up}>
              {zoom && <div className="fp-plan__slab" aria-hidden
                style={{ left: `${(bb.x0 / W) * 100}%`, top: `${(bb.y0 / H) * 100}%`, width: `${((bb.x1 - bb.x0) / W) * 100}%`, height: `${((bb.y1 - bb.y0) / H) * 100}%` }} />}
              {onFloor.map((r) => {
                const b = box(r);
                const cls = ["fp-room", `fp-room--${r.state}`, r.type === "rink" ? "fp-room--ice" : "", r.guess && !boxes[r.id] ? "fp-room--guess" : "",
                  r.planned ? "fp-room--planned" : "", selected === r.id ? "fp-room--sel" : "", hover === r.id ? "fp-room--hover" : "", boxes[r.id] ? "fp-room--moved" : ""].filter(Boolean).join(" ");
                return (
                  <button key={r.id} type="button" className={cls} aria-label={`${b.name}: ${r.planned ? "Planned" : STATE_TEXT[r.state]}`} title={b.name}
                    style={{ left: `${(b.x / W) * 100}%`, top: `${(b.y / H) * 100}%`, width: `${(b.w / W) * 100}%`, height: `${(b.h / H) * 100}%` }}
                    onPointerDown={(e) => down(e, r, false)} onDoubleClick={() => rename(r)}
                    onPointerEnter={() => setHover(r.id)} onPointerLeave={() => setHover((h) => (h === r.id ? null : h))}
                    onClick={() => open(r)}>
                    <span className="fp-room__name">{label(b, scale)}</span>
                    {editing && <span className="fp-grip" onPointerDown={(e) => down(e, r, true)} aria-hidden />}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="fp-legend" aria-hidden="true">
            <span><i className="fp-dot fp-dot--ok" />Fine</span><span><i className="fp-dot fp-dot--busy" />In use</span>
            <span><i className="fp-dot fp-dot--work" />Work order</span><span><i className="fp-dot fp-dot--closed" />Out of service</span>
            <span><i className="fp-dot fp-dot--guess" />Placed by guess</span>
          </div>
        </div>

        <aside className="fp-rail" aria-label={showList || !detail ? `Rooms on the ${FLOORS[floor - 1].name.toLowerCase()}` : "Room"}>
          {detail && !showList ? (
            <div key={selected} className="fp-rail__detail">
              <button type="button" className="fp-back" onClick={() => setShowList(true)}>All rooms on the {FLOORS[(selRoom?.floor ?? floor) - 1].name.toLowerCase()}</button>
              {detail}
            </div>
          ) : (
            <>
              <div className="fp-rail__head"><span>{FLOORS[floor - 1].name}</span><span className="muted">{onFloor.length} rooms</span></div>
              <ul className="fp-list">
                {listed.map((r) => (
                  <li key={r.id}>
                    <button type="button" className={`fp-list__item${selected === r.id ? " is-sel" : ""}${hover === r.id ? " is-hover" : ""}`}
                      onPointerEnter={() => setHover(r.id)} onPointerLeave={() => setHover((h) => (h === r.id ? null : h))}
                      onFocus={() => setHover(r.id)} onBlur={() => setHover(null)} onClick={() => open(r)}>
                      <i className={`fp-dot fp-dot--${r.planned ? "planned" : r.state}`} aria-hidden />
                      <span className="grow">{box(r).name}</span>
                      <span className="fp-list__state">{r.planned ? "Planned" : STATE_TEXT[r.state]}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}

/** A room's label on the plan: its name, or just its number when the room is drawn too small to read the name. */
function label(b: Box, scale: number) {
  // Labels scale with the plan, so measure in plan units: 600 9px Inter runs about 5.4 units a character,
  // 10.5 a line. Show a name only if it wraps whole; never cut a word ("Women'"), fall back to the room
  // number or the first word, else leave it blank: the list and the aria-label carry the full name.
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
