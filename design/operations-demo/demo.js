// Operations demo: scenes, views and click-to-play steps.
// The hash names the place: #cover, #s1-today, #s1-rinq, #s1-claude … #close.
{
  const VIEWS = [["today", "Today"], ["rinq", "With RINQ"], ["claude", "RINQ + Claude"]];
  const scenes = [...document.querySelectorAll("[data-scene]")];
  const ids = scenes.map((s) => s.id);
  const hasViews = (s) => s.dataset.views !== "none";
  const rail = document.querySelector(".rail");
  const toast = document.querySelector(".toast");
  let toastTimer = 0;

  // Number the staged items in each panel so they appear one after another.
  for (const p of document.querySelectorAll(".panel")) {
    p.querySelectorAll(".st").forEach((e, i) => e.style.setProperty("--i", i));
    p.querySelectorAll(".fo").forEach((e, i) => e.style.setProperty("--i", i));
    p.querySelectorAll(".fo2").forEach((e, i) => e.style.setProperty("--i", i));
  }

  // View tabs for every scene that has them.
  for (const s of scenes.filter(hasViews)) {
    const tabs = s.querySelector(".views");
    tabs.innerHTML = VIEWS.map(([v, label], i) =>
      `<button role="tab" id="${s.id}-tab-${v}" data-view="${v}" aria-controls="${s.id}-${v}"><span class="k">${i + 1}</span>${label}</button>`).join("");
    for (const p of s.querySelectorAll(".panel")) { p.id = `${s.id}-${p.dataset.view}`; p.setAttribute("role", "tabpanel"); }
    tabs.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-view]");
      if (b) location.hash = `${s.id}-${b.dataset.view}`;
    });
  }

  // Progress rail and the cover's index.
  rail.innerHTML = scenes.map((s, i) =>
    `<button data-go="${s.id}"><span class="n">${i === 0 ? "◦" : i === scenes.length - 1 ? "✓" : i}</span><span class="t">${s.dataset.title}</span></button>`).join("");
  rail.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-go]");
    if (b) location.hash = target(ids.indexOf(b.dataset.go), "today");
  });
  const index = document.querySelector(".index");
  index.innerHTML = scenes.slice(1, -1).map((s) =>
    `<li><button data-go="${s.id}">${s.querySelector("h2").textContent}</button></li>`).join("");
  index.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-go]");
    if (b) location.hash = `${b.dataset.go}-today`;
  });

  // Back and next under each scene.
  scenes.forEach((s, i) => {
    if (i === 0) return;
    const nav = document.createElement("div");
    nav.className = "nav";
    const prev = scenes[i - 1], next = scenes[i + 1];
    nav.innerHTML = `<a class="btn" href="#${target(i - 1, "today")}">← ${prev.dataset.title}</a>` +
      (next ? `<a class="btn primary" href="#${target(i + 1, "today")}">Next: ${next.dataset.title} →</a>` : "");
    s.appendChild(nav);
  });

  function target(i, view) {
    const s = scenes[i];
    return hasViews(s) ? `${s.id}-${view}` : s.id;
  }

  function parse() {
    const h = decodeURIComponent(location.hash.slice(1));
    const m = h.match(/^(s\d+)-(today|rinq|claude)$/);
    if (m && ids.includes(m[1])) return [ids.indexOf(m[1]), m[2]];
    if (ids.includes(h)) return [ids.indexOf(h), "today"];
    return [0, "today"];
  }

  function replay(p) {
    p.classList.remove("play", "go", "go2");
    void p.offsetWidth; // restart the animations
    p.classList.add("play");
    p.querySelectorAll("[data-act]").forEach((b) => {
      b.disabled = false;
      if (b.dataset.label) b.textContent = b.dataset.label;
    });
  }

  let shown = "";
  function render() {
    const [i, view] = parse();
    const key = `${i}/${view}`;
    if (key === shown) return;
    const sceneChanged = !shown.startsWith(`${i}/`);
    shown = key;
    scenes.forEach((s, j) => { s.hidden = j !== i; });
    const s = scenes[i];
    for (const p of s.querySelectorAll(".panel")) {
      const on = !hasViews(s) || p.dataset.view === view;
      p.classList.toggle("on", on);
      if (on) replay(p);
    }
    s.querySelectorAll(".views button").forEach((b) => {
      const on = b.dataset.view === view;
      b.setAttribute("aria-selected", on);
      b.tabIndex = on ? 0 : -1;
    });
    rail.querySelectorAll("button").forEach((b, j) => {
      if (j === i) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
    });
    if (sceneChanged) window.scrollTo({ top: 0 });
    document.title = i === 0 ? "One place to run the rink" : `${s.dataset.title} · One place to run the rink`;
  }

  // Action buttons: "go" plays the panel's second stage, "go2" a third.
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]");
    if (b && !b.disabled) {
      const p = b.closest(".panel");
      p.classList.add(b.dataset.act);
      b.disabled = true;
      if (b.dataset.done) { b.dataset.label ??= b.textContent; b.textContent = b.dataset.done; }
      return;
    }
    const t = e.target.closest("[data-toast]");
    if (t) {
      toast.textContent = t.dataset.toast;
      toast.classList.add("on");
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toast.classList.remove("on"), 3200);
    }
  });

  // Keys: ← → change scene, 1 2 3 pick a view.
  document.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    const [i] = parse();
    if (e.key === "ArrowRight" && i < scenes.length - 1) location.hash = target(i + 1, "today");
    else if (e.key === "ArrowLeft" && i > 0) location.hash = target(i - 1, "today");
    else if (/^[123]$/.test(e.key) && hasViews(scenes[i])) location.hash = target(i, VIEWS[+e.key - 1][0]);
    else return;
    e.preventDefault();
  });

  addEventListener("hashchange", render);
  render();
}
