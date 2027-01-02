// Marks engraved on the outermost mold rib with a V-bit: a ruler, the centers, the ends of the ski, and its name.
// Returns open lines in the sheet's coordinates (mm), for the CAM file to trace.
//
// Which way the letters run: the CAM output always turns the sheet drawing (x along the ski, y up) into its mirror image
// on the machine, which makes no difference to a plain rib but would cut letters backward. So letters are laid out
// right to left here, and read correctly on the cut rib with its tip end on the reader's left.

const GAP = 0.8;   // mm kept clear around letters

export function cleanText(str, glyphs) {
  return [...String(str || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")].map(c => (glyphs[c] ? c : " ")).join("").replace(/\s+/g, " ").trim();
}
const ADV = 1.68;   // the font's letter widths are in a compressed unit (same factor as the drawing exports)
const charW = (c, glyphs) => (glyphs[c] ? glyphs[c][0] : 10) * ADV;
export const textWidth = (str, size, glyphs) => [...str].reduce((a, c) => a + charW(c, glyphs), 0) * size / 21;
// One line of capitals `size` tall: starts at the reader's left, xRight here, and runs toward smaller x. y is the baseline.
function textLines(str, xRight, y, size, glyphs) {
  const s = size / 21, out = []; let pen = 0;
  for (const c of str) {
    const g = glyphs[c];
    if (g) { let cur = null; for (const t of g[1].split(" ")) { const m = /^[ML]/.test(t) ? t[0] : "", [px, py] = t.slice(m.length).split(",").map(Number), p = { x: xRight - (pen + px) * s, y: y + (22 - py) * s }; if (m === "M" || !cur) { cur = [p]; out.push(cur); } else cur.push(p); } }
    pen += charW(c, glyphs);
  }
  return out;
}

// poly: one rib outline from moldRibs.js, its curved edge first and its two flat corners last.
// spec (x in the poly's coordinates): { size, unit, ruler: {x0, step, mid, label}, full: [{x, text}], ends: [{x, text}],
//   slide: {x0, dir, shifts, label}, title, holeR }
// Returns { lines, missed }: missed names the marks there was no room for.
export function ribMarks(poly, spec, glyphs) {
  const n = poly.length, curve = poly.slice(0, n - 2), flat = poly[n - 1].y, xa = curve[0].x, xb = curve[curve.length - 1].x;
  const edge = x => { let i = Math.min(curve.length - 1, Math.max(1, Math.ceil((x - xa) / (xb - xa) * (curve.length - 1)))); const a = curve[i - 1], b = curve[i]; return a.y + (b.y - a.y) * (x - a.x) / ((b.x - a.x) || 1); };
  const into = Math.sign(flat - edge((xa + xb) / 2)), size = spec.size;   // +1: the flat edge is above the curve (top ribs)
  const lines = [], taken = [], missed = [];
  for (const h of poly._holes || []) { const r = spec.holeR + GAP; taken.push([h.x - r, h.y - r, h.x + r, h.y + r]); }
  const line = (x, y0, y1) => { lines.push([{ x, y: y0 }, { x, y: y1 }]); taken.push([x - GAP, Math.min(y0, y1), x + GAP, Math.max(y0, y1)]); };
  // Is this box inside the rib, and clear of the holes and every mark so far?
  const free = ([x0, y0, x1, y1]) => {
    if (x0 < xa + 1.5 || x1 > xb - 1.5) return false;
    for (let i = 0; i <= 8; i++) { const e = edge(x0 + (x1 - x0) * i / 8), lo = Math.min(e, flat) + GAP, hi = Math.max(e, flat) - GAP; if (y0 < lo || y1 > hi) return false; }
    return !taken.some(b => x0 < b[2] && x1 > b[0] && y0 < b[3] && y1 > b[1]);
  };
  // Try each x (the text's middle) at every depth, starting from the curve or from the flat edge.
  const place = (text, xs, from = "curve", startAt = GAP) => {
    const w = textWidth(text, size, glyphs), deep = Math.max(...curve.map(p => Math.abs(flat - p.y)));
    for (let d = startAt; d < deep; d += 1) for (const x of xs) {
      const c = from === "curve" ? edge(x) + into * (d + size / 2) : flat - into * (d + size / 2);
      const box = [x - w / 2, c - size / 2, x + w / 2, c + size / 2];
      if (!free(box)) continue;
      lines.push(...textLines(text, x + w / 2, c - size / 2, size, glyphs)); taken.push([box[0] - GAP, box[1] - GAP, box[2] + GAP, box[3] + GAP]); return true;
    }
    return false;
  };
  const beside = (x, text) => { const w = textWidth(text, size, glyphs) / 2 + 2, r = spec.holeR + GAP; return [x - w, x + w, x - w - r, x + w + r]; };
  const inside = x => x > xa + 0.5 && x < xb - 0.5;

  const full = (spec.full || []).filter(m => inside(m.x)), ends = (spec.ends || []).filter(m => m.x > xa - 0.5 && m.x < xb + 0.5);
  for (const m of full) line(m.x, edge(m.x), flat);
  for (const m of ends) if (inside(m.x)) line(m.x, edge(m.x), edge(m.x) + into * Math.min(14, Math.abs(flat - edge(m.x)) * 0.6));
  if (spec.slide) {
    // 3-section end pieces: a scale along the flat edge, read where the center rib's end crosses it.
    const { x0, dir, shifts, label } = spec.slide, ticks = shifts.map(d => ({ d, x: x0 - dir * d })).filter(t => inside(t.x));
    for (const t of ticks) line(t.x, flat, flat - into * (t.d === 0 ? 7 : 4));
    // Each number sits on the outer side of its line, where the center rib doesn't cover it.
    const num = t => (t.d > 0 ? "+" : "") + label(t.d), widest = Math.max(0, ...ticks.map(t => textWidth(num(t), size, glyphs)));
    const gapX = ticks.length > 1 ? Math.abs(ticks[1].x - ticks[0].x) : 1e9, every = Math.ceil((widest + 4) / gapX);
    const zero = ticks.findIndex(t => t.d === 0);
    ticks.forEach((t, i) => { if ((i - Math.max(0, zero)) % every) return; const w = textWidth(num(t), size, glyphs); place(num(t), [t.x + dir * (w / 2 + 1.5)], "flat", 4 + GAP); });
  }
  for (const m of [...full, ...ends]) if (!(spec.ruler && place(m.text, beside(m.x, m.text), "curve", 5 + GAP)) && !place(m.text, beside(m.x, m.text))) missed.push(m.text);
  if (spec.ruler) {
    const { x0, step, mid, label, name } = spec.ruler, marks = [];
    for (let k = Math.ceil((xa - x0) / step); k <= (xb - x0) / step; k++) { const x = x0 + k * step; if (inside(x) && k !== 0) marks.push({ k: Math.abs(k), x }); }
    const big = marks.filter(m => m.k % label === 0);
    if (spec.title && !place(spec.title, slots(xa, xb), "flat", 1.5)) missed.push(spec.title);
    const clear = (x, y0, y1) => !taken.some(b => x > b[0] && x < b[2] && Math.min(y0, y1) < b[3] && Math.max(y0, y1) > b[1]);
    // Next to the tip or tail line, a numbered line can run into its name: leave that one out.
    const shown = big.filter(m => !ends.some(e => Math.abs(e.x - m.x) < 40) || clear(m.x, edge(m.x), edge(m.x) + into * 7));
    for (const m of shown) line(m.x, edge(m.x), edge(m.x) + into * 7);
    let skipped = 0; for (const m of shown) { const t = name(m.k); const xs = [m.x, ...beside(m.x, t)]; if (!place(t, xs, "curve", 3 + GAP) && !place(t, xs)) skipped++; }
    if (skipped > 1) missed.push(skipped + " ruler numbers");
    // Short lines last, leaving out any that would run through a letter.
    for (const m of marks) if (m.k % label) {
      const y0 = edge(m.x), y1 = y0 + into * (m.k % mid === 0 ? 5 : 3);
      if (clear(m.x, y0, y1)) lines.push([{ x: m.x, y: y0 }, { x: m.x, y: y1 }]);
    }
  } else if (spec.title && !place(spec.title, slots(xa, xb), "curve", 2)) missed.push(spec.title);
  // Cut in order along the rib.
  const at = l => Math.min(...l.map(p => p.x));
  return { lines: lines.sort((a, b) => at(a) - at(b)), missed };
}
// Places to try along a rib, from the middle outward.
function slots(xa, xb) { const c = (xa + xb) / 2, out = [c]; for (let d = 10; d < (xb - xa) / 2; d += 10) out.push(c - d, c + d); return out; }
