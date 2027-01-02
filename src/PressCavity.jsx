import { useState, useRef, useLayoutEffect, useMemo } from "react";
import { pressLayout } from "./moldRibs.js";

// Outline height at x, for the cut across the middle: every rib is one curved edge and one flat edge.
const edgesAt = (pts, x) => {
  const ys = [];
  pts.forEach((a, i) => { const b = pts[(i + 1) % pts.length]; if ((a.x <= x && b.x > x) || (b.x <= x && a.x > x)) ys.push(a.y + (b.y - a.y) * (x - a.x) / (b.x - a.x)); });
  return ys.length ? [Math.min(...ys), Math.max(...ys)] : null;
};

// The mold ribs closed in the builder's press: from the side, and cut across the middle. Shared by both layouts, which
// pass in their own colors, font and help bubble. The ribs are the same outlines the CAM files cut.
export default function PressCavity({ ski, o, setCam, C, font, info, heightAt, widthAt, thickAt }) {
  const inch = o.units === "inch", u = inch ? 25.4 : 1, uu = inch ? "in" : "mm";
  const f = v => String(+(v / u).toFixed(inch ? 2 : 1));
  const [stretch, setStretch] = useState(1);
  const box = useRef(null), [W, setW] = useState(880);
  useLayoutEffect(() => {
    const el = box.current; if (!el) return undefined;
    const ro = new ResizeObserver(() => { if (el.clientWidth > 0) setW(el.clientWidth); });
    ro.observe(el); return () => ro.disconnect();
  }, []);
  const m = useMemo(() => pressLayout(ski, o, { heightAt, widthAt, thickAt }), [ski, o, heightAt, widthAt, thickAt]);
  const board = ski.mode === "snowboard" ? "board" : "ski";
  const { cav, room } = m, accent = C.accent || C.blue;

  const small = { color: C.label, fontSize: 12, marginBottom: 2, fontFamily: font };
  const field = (lab, key, step, unit = uu, empty = null) => (
    <label key={key}><div style={small}>{lab}{unit ? ` (${unit})` : ""}</div>
      <input type="number" min={0} step={step} value={o[key] == null ? "" : o[key]} placeholder="enter" onChange={e => { const v = parseFloat(e.target.value); setCam(key, isFinite(v) && v >= 0 ? v : empty); }}
        style={{ width: 92, boxSizing: "border-box", background: C.inputBg, border: `1px solid ${C.inputBorder}`, borderRadius: 5, padding: "6px 8px", color: C.value, fontSize: 13, fontFamily: font, outline: "none" }} /></label>);
  const group = (title, tip, fields) => (
    <div style={{ border: `1px solid ${C.inputBorder}`, borderRadius: 7, padding: "8px 11px 11px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, color: C.heading, fontSize: 13, fontWeight: 600, fontFamily: font, marginBottom: 6 }}>{title}{info(title, tip)}</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>{fields}</div>
    </div>);

  // What fits and what doesn't, in words. A tenth of a millimeter either way is a fit.
  const bad = v => v != null && v < -0.05, open = v => Math.max(0, v);
  const lines = [];
  const say = (kind, text) => lines.push([kind, text]);
  if (room.L != null) bad(room.L) ? say("bad", `Too long for the press by ${f(-room.L)} ${uu}`) : say("ok", `Length fits, with ${f(open(room.L) / 2)} ${uu} free at each end`);
  if (room.W != null) bad(room.W) ? say("bad", `Too wide for the press by ${f(-room.W)} ${uu}`) : say("ok", `Width fits, with ${f(open(room.W) / 2)} ${uu} free on each side`);
  if (room.H != null) bad(room.H) ? say("bad", `Too tall for the press by ${f(-room.H)} ${uu}`) : say("ok", `Height fits, with ${f(open(room.H))} ${uu} free above the ${m.top.length ? "top" : "bottom"} ribs`);
  if (m.gap != null && m.gap < m.thickMax) say("bad", `The ${board} is about ${f(m.thickMax)} ${uu} thick at its thickest, more than the ${f(m.gap)} ${uu} gap between the ribs`);
  if (m.width && Math.min(m.bottomW, m.topW || m.bottomW) < m.wideMax) say("warn", `The ${board} is ${f(m.wideMax)} ${uu} at its widest, wider than the ${f(Math.min(m.bottomW, m.topW || m.bottomW))} ${uu} of ribs ${m.topW && m.topW < m.bottomW ? "above" : "under"} it`);
  if (m.gap == null) say("warn", "Enter the gap between the ribs to see the top half");
  if (!m.rib) say("warn", "Enter the rib thickness to see the width");
  if (!cav.L || !cav.W || !cav.H) say("warn", "Enter your press cavity's length, width and height to check the fit");
  const tone = { ok: C.ok, bad: C.torch, warn: C.amber }, mark = { ok: "✓", bad: "✗", warn: "!" };

  // ── From the side ──
  const pad = 14, txt = { fontFamily: font, fontSize: 12, fill: C.label };
  const midX = (m.x0 + m.x1) / 2, spanL = Math.max(cav.L || 0, m.x1 - m.x0), tall = Math.max(cav.H || 0, m.height);
  const sc = (W - 2 * pad) / spanL, sy = sc * stretch;
  const sideH = tall * sy + 62, floor = 24 + tall * sy;
  const X = x => W / 2 + (x - midX) * sc, Y = y => floor - y * sy;
  const path = (pts, px, py) => pts.map((p, i) => (i ? "L" : "M") + px(p.x).toFixed(1) + " " + py(p.y).toFixed(1)).join("") + "Z";
  const wall = v => (bad(v) ? C.torch : C.ok);
  const cl = cav.L ? midX - cav.L / 2 : m.x0, cr = cav.L ? midX + cav.L / 2 : m.x1;
  const rib = (r, i) => (<g key={r.kind + i}>
    <path d={path(r.pts, X, Y)} fill={C.coreFill} stroke={C.coreStroke} strokeWidth={1.2} />
    {r.holes.map((h, k) => <ellipse key={k} cx={X(h.x)} cy={Y(h.y)} rx={Math.max(0.8, (o.slatHoleDia || 0) * u / 2 * sc)} ry={Math.max(0.8, (o.slatHoleDia || 0) * u / 2 * sy)} fill={C.canvasBg} stroke={C.coreStroke} strokeWidth={0.7} />)}
  </g>);

  // ── Cut across the middle ──
  const full = m.bottom.filter(r => r.kind === "full" || r.kind === "center"), eB = full.length ? edgesAt(full[0].pts, midX) : null, midTop = m.top.find(r => r.kind === "top" || r.kind === "center"), eT = midTop ? edgesAt(midTop.pts, midX) : null;
  const eS = edgesAt(m.ski, midX), skiW = widthAt(ski, midX / ski.length);
  const spanW = Math.max(cav.W || 0, m.width || 0, m.wideMax);
  const s2 = Math.min((Math.min(W, 560) - 2 * pad) / spanW, 230 / tall), endH = tall * s2 + 62, floor2 = 24 + tall * s2;
  const cx = Math.min(W, 560) / 2, X2 = v => cx + v * s2, Y2 = y => floor2 - y * s2;
  const stack = (wide, n, e, key, every) => Array.from({ length: n }, (_, i) => {
    const gone = every === 2 && i % 2 === 1;   // the end pieces' places, empty in the middle of a 3-section mold
    return <rect key={key + i} x={X2(-wide / 2 + i * m.rib)} y={Y2(e[1])} width={m.rib * s2} height={(e[1] - e[0]) * s2} fill={gone ? "none" : C.coreFill} stroke={C.coreStroke} strokeWidth={gone ? 0.6 : 1} strokeDasharray={gone ? "3 3" : undefined} />;
  });

  const title = (t, extra) => <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", color: C.heading, fontSize: 13, fontWeight: 600, fontFamily: font, margin: "2px 0 6px" }}>{t}{extra}</div>;
  const canvas = { display: "block", background: C.canvasBg, border: `1px solid ${C.panelBorder}`, borderRadius: 7, boxSizing: "border-box" };
  const cavLabel = (axis, a, b) => a && b ? `Press cavity ${f(a)} × ${f(b)} ${uu}` : `Enter the cavity's ${axis} and height to see it here`;
  return (
    <div data-wn="press-cavity" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        {group("Your press cavity", "The open space inside your press that the mold goes into. Measure the height with everything that stays in the press, such as a platen or an aluminum sheet, already in it.", [
          field("Length", "pressL", inch ? 1 : 10), field("Width", "pressW", inch ? 0.5 : 5), field("Height", "pressH", inch ? 0.25 : 5)])}
        {group("Mold ribs", "The same settings as in the rib steps, so changing one here changes the cut files too. The gap is the space for the ski plus any rubber or bladder. Base height is the solid material behind the curve, and it applies to both the bottom and the top ribs. Rib thickness is the sheet you cut them from. Extra past each end makes the ribs longer than the ski, to carry the cassette. Copies is how many stand side by side.", [
          field("Gap", "slatTopGap", inch ? 0.01 : 0.5), field("Base height", "slatBase", inch ? 0.1 : 1, uu, 0), field("Rib thickness", "slatStockThick", inch ? 0.01 : 0.5), field("Extra past each end", "slatExtra", inch ? 0.25 : 5, uu, 0), field("Copies", "slatCopies", 1, "", 0)])}
      </div>
      <div role="status" style={{ display: "flex", flexDirection: "column", gap: 3, fontFamily: font, fontSize: 13 }}>
        {lines.map(([k, t]) => <div key={t} style={{ color: tone[k], fontWeight: k === "ok" ? 500 : 600 }}>{mark[k]} {t}</div>)}
        <div style={{ color: C.labelDim, fontSize: 12.5 }}>Closed mold: {f(m.x1 - m.x0)} {uu} long, {m.width ? `${f(m.width)} ${uu} wide, ` : ""}{f(m.height)} {uu} high{m.gap != null && m.gap >= m.thickMax ? `. The gap leaves ${f(m.gap - m.thickMax)} ${uu} over the thickest part of the ${board} (about ${f(m.thickMax)} ${uu}).` : ""}</div>
      </div>
      <div ref={box}>
        {title("From the side", <span role="group" aria-label="Height scale" style={{ display: "flex", gap: 4 }}>{[[1, "True scale"], [3, "Height ×3"]].map(([v, l]) => <button key={v} type="button" aria-pressed={stretch === v} onClick={() => setStretch(v)} style={{ padding: "3px 8px", fontSize: 12, fontFamily: font, cursor: "pointer", borderRadius: 5, background: stretch === v ? (C.accentSoft || C.heading) : C.inputBg, color: stretch === v ? (C.accentText || C.bgDeep) : C.label, border: `1px solid ${C.inputBorder}` }}>{l}</button>)}</span>)}
        <svg width={W} height={sideH} viewBox={`0 0 ${W} ${sideH}`} style={canvas} role="img" aria-label="The closed mold in the press, from the side">
          {cav.H && cav.L && <rect x={X(cl)} y={Y(cav.H)} width={(cr - cl) * sc} height={cav.H * sy} fill={C.inputBg} />}
          {m.bottom.map(rib)}
          <path d={path(m.ski, X, Y)} fill={accent} fillOpacity={0.55} stroke={accent} strokeWidth={0.8} />
          {m.top.map(rib)}
          {cav.H && cav.L && (<g strokeWidth={2} strokeDasharray="7 4">
            <path d={`M${X(cl)} ${Y(0)}V${Y(cav.H)}M${X(cr)} ${Y(0)}V${Y(cav.H)}`} stroke={wall(room.L)} />
            <path d={`M${X(cl)} ${Y(cav.H)}H${X(cr)}M${X(cl)} ${Y(0)}H${X(cr)}`} stroke={wall(room.H)} fill="none" />
          </g>)}
          <text x={pad} y={16} {...txt}>{cavLabel("length", cav.L, cav.H)}</text>
          <text x={pad} y={sideH - 12} {...txt}>Tail</text><text x={W - pad} y={sideH - 12} textAnchor="end" {...txt}>Tip</text>
        </svg>
      </div>
      <div>
        {title("Cut across the middle")}
        {m.rib && eB ? (
          <svg width={Math.min(W, 560)} height={endH} viewBox={`0 0 ${Math.min(W, 560)} ${endH}`} style={canvas} role="img" aria-label="The closed mold in the press, cut across the middle">
            {cav.W && cav.H && <rect x={X2(-cav.W / 2)} y={Y2(cav.H)} width={cav.W * s2} height={cav.H * s2} fill={C.inputBg} />}
            {stack(m.bottomW, m.copies * (m.beside ? 2 : 1), eB, "b", m.beside ? 2 : 1)}
            {eT && stack(m.topW, m.copies * (m.topBeside ? 2 : 1), eT, "t", m.topBeside ? 2 : 1)}
            {eS && <rect x={X2(-skiW / 2)} y={Y2(eS[1])} width={skiW * s2} height={(eS[1] - eS[0]) * s2} fill={accent} fillOpacity={0.55} stroke={accent} />}
            {cav.W && cav.H && (<g strokeWidth={2} strokeDasharray="7 4">
              <path d={`M${X2(-cav.W / 2)} ${Y2(0)}V${Y2(cav.H)}M${X2(cav.W / 2)} ${Y2(0)}V${Y2(cav.H)}`} stroke={wall(room.W)} />
              <path d={`M${X2(-cav.W / 2)} ${Y2(cav.H)}H${X2(cav.W / 2)}M${X2(-cav.W / 2)} ${Y2(0)}H${X2(cav.W / 2)}`} stroke={wall(room.H)} />
            </g>)}
            <text x={pad} y={16} {...txt}>{cavLabel("width", cav.W, cav.H)}</text>
            <text x={cx} y={endH - 12} textAnchor="middle" {...txt}>{m.beside || m.topBeside ? "Dashed: where the sliding end pieces stand" : `${m.copies} ribs, ${f(m.width)} ${uu} wide`}</text>
          </svg>
        ) : <div style={{ color: C.labelDim, fontSize: 12.5, fontFamily: font }}>Enter the rib thickness to see this view.</div>}
      </div>
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", color: C.labelDim, fontSize: 12.5, fontFamily: font }}>
        {[["Mold ribs", C.coreFill, C.coreStroke], [board === "ski" ? "Ski" : "Board", accent, accent]].map(([l, bg, bd]) => <span key={l} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><i style={{ width: 12, height: 12, background: bg, opacity: bg === accent ? 0.7 : 1, border: `1px solid ${bd}` }} />{l}</span>)}
        <span>The mold is shown standing on the floor of the cavity and centered.</span>
      </div>
    </div>
  );
}
