// Walks every scene and view of the operations demo and returns a list of failures ([] = pass).
// Run with the Playwright MCP tool browser_run_code_unsafe, filename design/operations-demo/check.js.
// Set BASE to the served folder (python3 -m http.server in design/operations-demo) or a file:// URL.
async (page) => {
  const BASE = (globalThis.DEMO_BASE || "http://localhost:8765/index.html") + "?v=" + Date.now();
  const SHOTS = ".playwright-mcp/demo-"; // gitignored
  const fail = [];
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));

  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto(BASE + "#cover");
  await page.waitForTimeout(400);

  const scenes = await page.$$eval("[data-scene]", (ss) => ss.map((s) => ({ id: s.id, views: s.dataset.views !== "none" })));
  if (scenes.length !== 7) fail.push(`expected 7 scenes, found ${scenes.length}`);

  const overflow = () => page.evaluate(() => [...document.querySelectorAll("main *")].filter((e) => e.offsetParent !== null && !e.closest(".scroll, .stage, .lane") && e.getBoundingClientRect().right > innerWidth + 1).slice(0, 3).map((e) => e.className || e.tagName));
  const waitAnim = () => page.waitForTimeout(2600);

  for (const s of scenes) {
    for (const v of s.views ? ["today", "rinq", "claude"] : [null]) {
      const hash = v ? `${s.id}-${v}` : s.id;
      await page.evaluate((h) => { location.hash = h; }, hash);
      await page.waitForTimeout(150);
      const st = await page.evaluate(({ id, v }) => {
        const vis = [...document.querySelectorAll("[data-scene]")].filter((x) => !x.hidden).map((x) => x.id);
        const sel = document.querySelector(`#${id} .views [aria-selected=true]`)?.dataset.view ?? null;
        const panel = document.querySelector(`#${id} .panel.on`);
        return { vis, sel, playing: panel?.classList.contains("play"), panels: document.querySelectorAll(`#${id} .panel.on`).length };
      }, { id: s.id, v });
      if (st.vis.length !== 1 || st.vis[0] !== s.id) fail.push(`${hash}: visible scenes ${st.vis}`);
      if (v && st.sel !== v) fail.push(`${hash}: selected tab ${st.sel}`);
      if (st.panels !== 1 || !st.playing) fail.push(`${hash}: panels on ${st.panels}, playing ${st.playing}`);

      await waitAnim();
      await page.screenshot({ path: `${SHOTS}${hash}-before.png`, fullPage: true });
      // Press every action in order, as a viewer would.
      for (const act of ["go", "go2"]) {
        const btn = page.locator(`#${s.id} .panel.on [data-act=${act}]`).first();
        if (await btn.count()) {
          await btn.click();
          await waitAnim();
          const ok = await page.evaluate(({ id, act }) => {
            const p = document.querySelector(`#${id} .panel.on`);
            if (!p.classList.contains(act)) return "class missing";
            const sel = act === "go" ? ".reveal .fo, .fo" : ".fo2";
            const hidden = [...p.querySelectorAll(sel)].filter((e) => e.offsetParent !== null && getComputedStyle(e).opacity < 0.99);
            return hidden.length ? `${hidden.length} items not fully shown` : "";
          }, { id: s.id, act });
          if (ok) fail.push(`${hash} after ${act}: ${ok}`);
        }
      }
      await waitAnim();
      const unshown = await page.evaluate((id) => [...document.querySelectorAll(`#${id} .panel.on .st`)].filter((e) => e.offsetParent !== null && getComputedStyle(e).opacity < 0.99).length, s.id);
      if (unshown) fail.push(`${hash}: ${unshown} staged items not fully shown`);
      const wide = await overflow();
      if (wide.length) fail.push(`${hash}: overflows at 1280px: ${wide}`);
      await page.screenshot({ path: `${SHOTS}${hash}.png`, fullPage: true });
    }
  }

  // Replay: leaving and returning resets the action stage.
  await page.evaluate(() => { location.hash = "s1-rinq"; });
  await page.waitForTimeout(150);
  await page.locator("#s1 .panel.on [data-act=go]").click();
  await page.evaluate(() => { location.hash = "s1-today"; });
  await page.waitForTimeout(150);
  await page.evaluate(() => { location.hash = "s1-rinq"; });
  await page.waitForTimeout(150);
  if (await page.evaluate(() => document.querySelector("#s1-rinq").classList.contains("go"))) fail.push("replay: go stage stuck after leaving");

  // Bad hash falls back to the cover; arrow keys and number keys move.
  await page.evaluate(() => { location.hash = "s9-zzz"; });
  await page.waitForTimeout(150);
  if (await page.evaluate(() => document.querySelector("#cover").hidden)) fail.push("bad hash did not show cover");
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(150);
  if ((await page.evaluate(() => location.hash)) !== "#s1-today") fail.push(`ArrowRight went to ${await page.evaluate(() => location.hash)}`);
  await page.keyboard.press("3");
  await page.waitForTimeout(150);
  if ((await page.evaluate(() => location.hash)) !== "#s1-claude") fail.push("key 3 did not open the Claude view");

  // Markers use only the two allowed labels.
  const bad = await page.$$eval(".marker", (ms) => ms.map((m) => m.textContent.trim()).filter((t) => t !== "In RINQ today" && t !== "Planned"));
  if (bad.length) fail.push(`odd markers: ${bad}`);

  // Images load.
  const broken = await page.$$eval("img", (is) => is.filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.getAttribute("src")));
  if (broken.length) fail.push(`broken images: ${broken}`);

  // Phone width: no sideways scroll on any view.
  await page.setViewportSize({ width: 390, height: 844 });
  for (const s of scenes) for (const v of s.views ? ["today", "rinq", "claude"] : [null]) {
    const hash = v ? `${s.id}-${v}` : s.id;
    await page.evaluate((h) => { location.hash = h; }, hash);
    await page.waitForTimeout(120);
    const wide = await overflow();
    if (wide.length) fail.push(`${hash}: overflows at 390px: ${wide}`);
  }

  if (errors.length) fail.push(`console errors: ${errors.join(" | ")}`);
  return fail;
}
