"use client";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import type { Room } from "@/lib/facility-data";
import { saveLayoutAction } from "./actions";

type Box = Pick<Room, "x" | "y" | "w" | "h" | "name">;
const SNAP = 5;
const snap = (v: number) => Math.round(v / SNAP) * SNAP;
const STATE_TEXT: Record<Room["state"], string> = { closed: "Out of service", work: "Work order", busy: "In use", ok: "Fine" };

/** Both floors, isometric and side by side. Click a room to open its panel; Edit layout flattens the plan for dragging. */
export function FloorPlan({ rooms, selected, canEdit }: { rooms: Room[]; selected: string | null; canEdit: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [boxes, setBoxes] = useState<Record<string, Box>>({});
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const drag = useRef<{ id: string; x: number; y: number; box: Box; resize: boolean; scale: number } | null>(null);
  const box = (r: Room): Box => boxes[r.id] ?? r;
  const changed = Object.keys(boxes);

  const down = (e: React.PointerEvent, r: Room, resize: boolean) => {
    if (!editing) return;
    e.preventDefault();
    e.stopPropagation();
    const plan = (e.currentTarget as HTMLElement).closest(".fp-plan") as HTMLElement;
    // Mid-flatten the plan's size isn't its final scale yet: wait for the animation to finish.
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
      ? { ...d.box, w: Math.min(625 - d.box.x, Math.max(10, snap(d.box.w + dx))), h: Math.min(348 - d.box.y, Math.max(10, snap(d.box.h + dy))) }
      : { ...d.box, x: Math.min(625 - d.box.w, Math.max(0, snap(d.box.x + dx))), y: Math.min(348 - d.box.h, Math.max(0, snap(d.box.y + dy))) };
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

  const floor = (n: 1 | 2, title: string) => (
    <div className="fp-scene">
      <h3 className="fp-scene__title">{title}</h3>
      <div className="fp-plan" onPointerMove={move} onPointerUp={up}>
        {rooms.filter((r) => r.floor === n).map((r) => {
          const b = box(r);
          const cls = ["fp-room", `fp-room--${r.state}`, r.type === "rink" ? "fp-room--ice" : "", r.guess && !boxes[r.id] ? "fp-room--guess" : "", r.planned ? "fp-room--planned" : "",
            selected === r.id ? "fp-room--sel" : ""].filter(Boolean).join(" ");
          return (
            <button key={r.id} type="button" className={cls} title={`${b.name}: ${r.planned ? "Planned" : STATE_TEXT[r.state]}${r.guess ? " (position guessed)" : ""}`}
              style={{ left: `${(b.x / 625) * 100}%`, top: `${(b.y / 348) * 100}%`, width: `${(b.w / 625) * 100}%`, height: `${(b.h / 348) * 100}%` }}
              onPointerDown={(e) => down(e, r, false)} onDoubleClick={() => rename(r)}
              onClick={() => { if (!editing) router.push(`/facility?room=${r.id}`, { scroll: false }); }}>
              <span className="fp-room__name">{b.name}</span>
              {editing && <span className="fp-grip" onPointerDown={(e) => down(e, r, true)} aria-hidden />}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className={`fp${editing ? " fp--edit" : ""}`}>
      <div className="row fp-tools">
        <span className="fp-legend">
          <span><i className="fp-key fp-room--ok" />Fine</span><span><i className="fp-key fp-room--busy" />In use</span>
          <span><i className="fp-key fp-room--work" />Work order</span><span><i className="fp-key fp-room--closed" />Out of service</span>
          <span><i className="fp-key fp-room--guess" />Position guessed</span><span><i className="fp-key fp-room--planned" />Planned</span>
        </span>
        <span className="grow" />
        {canEdit && !editing && <button type="button" className="rq-btn rq-btn--sm" onClick={() => setEditing(true)}>Edit layout</button>}
        {editing && <>
          <span className="small muted">Drag to move, drag the corner to resize, double-click a room to rename it.</span>
          <button type="button" className="rq-btn rq-btn--sm" onClick={() => { setBoxes({}); setEditing(false); setError(""); }}>Cancel</button>
          <button type="button" className="rq-btn rq-btn--sm rq-btn--primary" disabled={!changed.length || pending} onClick={save}>{pending ? "Saving…" : `Save${changed.length ? ` ${changed.length}` : ""}`}</button>
        </>}
      </div>
      {error && <p className="small amount--bad" role="alert">{error}</p>}
      <div className="fp-floors">
        {floor(1, "Ice level")}
        {floor(2, "Second floor")}
      </div>
    </div>
  );
}
