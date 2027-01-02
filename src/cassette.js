// Cassette plate: a flat sheet that carries the ski through the press, with plain holes for drop-in pins that touch the
// steel edge all round and keep the ski in place. Everything here is flat, like the base and the core, because the plate
// bends with the ski. Points are { x: across, y: along from the tail end }, in mm.
export const CASSETTE_DEFAULTS = { endMargin: 100, sideMargin: 40, hole: 4, head: 7, endGap: 1, count: 1, between: 40 };

export function cassettePlan(ski, outline, opts) {
  const o = { ...CASSETTE_DEFAULTS, ...opts }, L = ski.length, { right, left } = outline(ski);
  const loop = [...right, ...[...left].reverse()], segs = loop.map((p, i) => [p, loop[(i + 1) % loop.length]]);
  const away = q => { let best = 1e9; for (const [a, b] of segs) { const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l)) : 0; best = Math.min(best, Math.hypot(q.x - a.x - t * dx, q.y - a.y - t * dy)); } return best; };
  // Move a pin straight out from p until its head is `gap` clear of the whole outline.
  const place = (p, n, gap) => { const r = o.head / 2 + gap; let q = { x: p.x + n.x * r, y: p.y + n.y * r }; for (let i = 0; i < 30; i++) { const d = r - away(q); if (Math.abs(d) < 0.002) break; q = { x: q.x + n.x * d, y: q.y + n.y * d }; } return q; };
  const tailC = ski.tailLength, tipC = L - ski.tipLength, run = tipC - tailC, pins = [];
  for (const [pts, side] of [[right, 1], [left, -1]]) {
    const xAt = y => { for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i]; if (a.y !== b.y && Math.min(a.y, b.y) <= y && Math.max(a.y, b.y) >= y && y >= tailC * 0.5) return a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y); } return side * ski.waistWidth / 2; };
    // Along the sides: just inside the two widest points, and either side of the middle.
    for (const f of [0.04, 0.36, 0.64, 0.96]) { const y = tailC + run * f; pins.push({ ...place({ x: xAt(y), y }, { x: side, y: 0 }, 0), kind: "side" }); }
    // At the ends: where the outline has narrowed to about a third of the widest half-width, or a swallowtail's point.
    for (const tip of [true, false]) {
      const end = pts.map((p, i) => ({ p, i })).filter(({ p }) => tip ? p.y > tipC : p.y < tailC), want = (tip ? ski.tipWidth : ski.tailWidth) / 2 * 0.35;
      const order = tip ? end : end.reverse(); let at = order.find(({ p }) => Math.abs(p.x) <= want);
      const far = order.reduce((a, b) => (tip ? b.p.y > a.p.y : b.p.y < a.p.y) ? b : a);
      if (!at || (tip ? at.p.y < far.p.y - 15 : at.p.y > far.p.y + 15) && Math.abs(far.p.x) > want) at = far;
      pins.push({ ...place(at.p, { x: 0, y: tip ? 1 : -1 }, o.endGap), kind: "end" });
    }
  }
  const half = Math.max(...loop.map(p => Math.abs(p.x))), two = o.count === 2 && ski.mode !== "snowboard", off = two ? half + o.between / 2 : 0;
  const both = two ? [[1, -off], [-1, off]] : [[1, 0]], put = p => both.map(([m, c]) => ({ ...p, x: m * p.x + c }));
  const plate = { W: 2 * (half + off + o.sideMargin), y0: -o.endMargin, y1: L + o.endMargin };
  plate.L = plate.y1 - plate.y0;
  const holes = pins.flatMap(put), problems = [];
  if (holes.some(h => Math.abs(h.x) + o.head / 2 > plate.W / 2 || h.y - o.head / 2 < plate.y0 || h.y + o.head / 2 > plate.y1)) problems.push("Some pins fall off the plate. Make the margins bigger.");
  if (o.hole >= o.head) problems.push("The pin head has to be wider than the hole.");
  if (holes.some((a, i) => holes.some((b, j) => j > i && Math.hypot(a.x - b.x, a.y - b.y) < o.head + 1))) problems.push("Two pins touch each other. Leave more room between the skis.");
  const r = Math.min(10, o.endMargin, o.sideMargin), w = plate.W / 2, border = [];
  for (const [cx, cy, a0] of [[w - r, plate.y1 - r, 0], [-w + r, plate.y1 - r, 90], [-w + r, plate.y0 + r, 180], [w - r, plate.y0 + r, 270]]) for (let i = 0; i <= 8; i++) { const a = (a0 + 90 * i / 8) * Math.PI / 180; border.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) }); }
  return { o, plate, border, holes, problems, outlines: both.map(([m, c]) => loop.map(p => ({ x: m * p.x + c, y: p.y }))), centers: both.map(([, c]) => c) };
}
