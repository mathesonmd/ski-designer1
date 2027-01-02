import { ribMarks, cleanText } from "./ribMarks.js";

// The press mold ribs: their outlines as the CAM files cut them, and where those same outlines sit in the press.
// Shared by both layouts. `o` is the CAM settings; `heightAt(ski, x)` is the base curve (camber and rocker) in mm.

// Mold-rib profiles (length × height), nested on the sheet, all in mm. Each one carries `_seat`: move the outline by
// dx, dy and it is in place in the closed mold, with x from the tail end of the ski and y up from the bottom ribs' flat edge.
// `art` is what the engraved marks need: { glyphs, name, board: "SKI" or "BOARD", camberX, length }, with length the design's own (a mold shortened for the bend is a few mm less). Marked ribs carry `_marks`, and
// the list carries `_missed`, naming what there was no room for.
export function moldRibPolys(ski, o, heightAt0, art) {
  const L = ski.length, uLm = o.units === "inch" ? 25.4 : 1;
  const slatBase = o.slatBase * uLm, overlap = o.slatOverlap * uLm;
  // Extra rib past each end of the ski, to carry the cassette: straight on from the slope at the end, and never downhill.
  const ex = Math.max(0, (o.slatExtra || 0) * uLm), slopeOut = e => Math.max(0, (heightAt0(ski, e) - heightAt0(ski, e ? L - 1 : 1)));
  const sTail = ex ? slopeOut(0) : 0, sTip = ex ? slopeOut(L) : 0;
  const heightAt = (sk, x) => (x < 0 ? heightAt0(sk, 0) - x * sTail : x > L ? heightAt0(sk, L) + (x - L) * sTip : heightAt0(sk, x));
  const sheetY = Math.max(80, (o.slatSheetW || 1200) * uLm), copies = Math.max(1, Math.round(o.slatCopies || 1));
  const holesOn = !!o.slatHoles, holeH = (o.slatHoleH != null ? o.slatHoleH : o.slatBase / 2) * uLm, holeSp = Math.max(2, (o.slatHoleSpacing || 10) * uLm), holeMargin = Math.max(holeSp, 20);
  const holeEndZone = Math.max(holeSp, (o.slatHoleEndZone || 300) * uLm);   // holes only within this of each end; middle skipped
  let bmin = 1e9; for (let x = 0; x <= L; x += 4) bmin = Math.min(bmin, heightAt(ski, x));
  const topY = x => (heightAt(ski, x) - bmin) + slatBase;
  const holeEnd = (o.slatHoleEndIn != null ? o.slatHoleEndIn : (o.units === "inch" ? 2 : 50.8)) * uLm;
  // Full-length ribs (bottom or top): three guide holes for a rod or dowel through the whole stack, one this far in
  // from each end and one in the middle, each centered top to bottom in the rib where it sits.
  const guideHoles = (poly, leftX, len, midAt) => {
    if (!holesOn) return poly;
    const xs = [holeEnd, len / 2, len - holeEnd].filter(v => v > 0 && v < len);
    poly._holes = xs.map(hx => ({ x: leftX + hx, y: midAt(hx) }));
    return poly;
  };
  const isTop = (o.slatSide || "bottom") === "top", sections = isTop ? o.slatTopSections || "whole" : o.slatSections;
  // What the two halves differ in: the stretch of ski they cover (from, to), the height one stretch needs on the sheet,
  // and the outline itself.
  let from = -ex, to = L + ex, ribH, mk, midAt;
  if (isTop) {
    // Top ribs: flat on top, and the bottom edge is the bottom ribs' curve moved away from it by the gap, measured
    // square to the curve (so the gap stays even up the rocker, not just straight up). The flat top sits Base height
    // above the highest point of that edge.
    if (o.slatTopGap == null || !(o.slatTopGap >= 0)) { const e = []; e._error = "Enter the gap between the bottom and top ribs: the ski plus any rubber or bladder."; return e; }
    const gapT = o.slatTopGap * uLm, N = 400, dx = (L + 2 * ex) / N, raw = [];
    const bc = x => heightAt(ski, Math.max(-ex, Math.min(L + ex, x))) - bmin;
    for (let i = 0; i <= N; i++) { const x = -ex + i * dx, s = (bc(x + 0.5) - bc(x - 0.5)), nl = Math.hypot(s, 1); raw.push({ x: x - gapT * s / nl, y: bc(x) + gapT / nl }); }
    // Keep the edge running one way along the ski (offsetting up a steep rocker can fold back on itself at the ends).
    const edge = []; for (const p of raw) { if (!edge.length || p.x > edge[edge.length - 1].x + 1e-6) edge.push(p); }
    from = Math.max(-ex, edge[0].x); to = Math.min(L + ex, edge[edge.length - 1].x);
    const at = x => { for (let i = 1; i < edge.length; i++) if (edge[i].x >= x) { const a = edge[i - 1], b = edge[i], t = (x - a.x) / ((b.x - a.x) || 1); return a.y + (b.y - a.y) * t; } return edge[edge.length - 1].y; };
    let eMin = 1e9, eMax = -1e9; for (const p of edge) { eMin = Math.min(eMin, p.y); eMax = Math.max(eMax, p.y); }
    const topFlat = (eMax - eMin) + slatBase;
    ribH = () => topFlat;
    mk = (x0, x1, colX, yShift, label) => { const pts = [], M = 240, len = x1 - x0; for (let i = 0; i <= M; i++) { const x = x0 + len * i / M; pts.push({ x: colX + (x - x0), y: at(x) - eMin + yShift }); } pts.push({ x: colX + len, y: topFlat + yShift }); pts.push({ x: colX, y: topFlat + yShift }); pts._label = label; pts._seat = { dx: x0 - colX, dy: slatBase + eMin - yShift }; return pts; };
    midAt = x => ((at(x) - eMin) + topFlat) / 2;
  } else {
    ribH = (x0, x1) => { let m = 0; for (let i = 0; i <= 60; i++) m = Math.max(m, topY(x0 + (x1 - x0) * i / 60)); return m; };
    mk = (x0, x1, colX, yShift, label) => { const N = 200, pts = []; for (let i = 0; i <= N; i++) { const x = x0 + (x1 - x0) * i / N; pts.push({ x: colX + (x - x0), y: topY(x) + yShift }); } pts.push({ x: colX + (x1 - x0), y: yShift }); pts.push({ x: colX, y: yShift }); pts._label = label; pts._seat = { dx: x0 - colX, dy: -yShift }; return pts; };
    midAt = x => topY(x) / 2;
  }
  const gap = 18, colGap = 30, out = [], word = isTop ? "top " : "";

  // Marks for a V-bit, on the first copy only: that one goes on the outside of the stack.
  const inch = o.units === "inch", marksOn = !!o.slatMarks && !!art, missed = new Set();
  const lenText = v => (inch ? +(v / 25.4).toFixed(2) + " IN" : Math.round(v) + " MM");
  const mark = (poly, kind, slide) => {
    if (!marksOn) return;
    const { glyphs } = art, X = x => x - poly._seat.dx, size = Math.max(2, (o.slatMarkSize || 0) * uLm), name = cleanText(art.name, glyphs).slice(0, 40).trim();
    const spec = { size, holeR: (o.slatHoleDia || 0) * uLm / 2, ends: [{ x: X(0), text: "TAIL END" }, { x: X(L), text: "TIP END" }], full: [] };
    const half = isTop ? "TOP" : "BOTTOM";
    if (kind === "full" || kind === "center") {
      // The mold is centered in the press and has the same extra at both ends, so one line is both centers.
      spec.full.push({ x: X(L / 2), text: art.board + " + PRESS CENTER" });
      if (art.camberX != null) { const same = Math.abs(art.camberX - L / 2) < 1; if (same) spec.full[0].text = art.board + " + PRESS + CAMBER CENTER"; else spec.ends.push({ x: X(art.camberX), text: "CAMBER CENTER" }); }
      spec.ruler = inch ? { x0: X(L / 2), step: 12.7, mid: 2, label: 4, name: k => String(k / 2) } : { x0: X(L / 2), step: 10, mid: 5, label: 10, name: k => String(k * 10) };
      spec.title = [name, lenText(art.length || L), half, isTop ? "GAP " + (inch ? o.slatTopGap + " IN" : o.slatTopGap + " MM") : ""].filter(Boolean).join("  ");
    } else {
      spec.slide = slide; spec.title = (kind === "tail" ? "TAIL" : "TIP") + " " + half + "  0 = " + lenText(art.length || L);
    }
    const r = ribMarks(poly, spec, glyphs); poly._marks = r.lines; r.missed.forEach(m => missed.add(m));
  };
  const done = () => { if (missed.size) out._missed = [...missed]; return out; };

  if (isTop ? sections !== "three" : sections === "whole") {
    const len = to - from, h = ribH(from, to); let colX = 0, y = 0;
    for (let c = 0; c < copies; c++) { if (y > 0 && y + h > sheetY) { colX += len + colGap; y = 0; } const yy = y; out.push(guideHoles(mk(from, to, colX, yy, (isTop ? "top #" : "full #") + (c + 1)), colX, len, hx => yy + midAt(from + hx))); if (!c) mark(out[out.length - 1], "full"); y += h + gap; }
    return done();
  }
  const cp = ski.coreProfile || [];
  const tc = (cp.find(p => p.contact === "tail") || {}).pos, pc = (cp.find(p => p.contact === "tip") || {}).pos;
  const xTail = (tc != null ? tc : 0.12) * L, xTip = (pc != null ? pc : 0.88) * L;
  const boardW = xTip - xTail;                 // longest section → board length in use
  const tailTo = Math.min(L, xTail + overlap), tipFrom = Math.max(0, xTip - overlap);
  // Threaded-rod alignment holes: fixed height off the flat edge; a row every 'spacing' at each end of the long
  // center slats, one hole per short end piece (near the edge that overlaps the center). Each row is laid out from
  // where that end piece's hole sits at the design's own length, so one hole always gives exactly that length and the
  // others step the length up or down by the spacing.
  const tailHole = from + Math.max(15, tailTo - from - 25) - xTail, tipHole = tipFrom + Math.min(to - tipFrom - 15, 25) - xTail;
  const rows = { tail: [], tip: [] };          // measured from the center rib's tail end
  {
    const up = (v, lo) => v + Math.ceil((lo - v) / holeSp - 1e-9) * holeSp;
    const tailStop = Math.min(boardW - holeMargin, holeEndZone < boardW / 2 ? holeEndZone : boardW / 2);
    for (let hx = up(tailHole, holeMargin); hx <= tailStop + 1e-6; hx += holeSp) rows.tail.push(hx);
    const last = rows.tail.length ? rows.tail[rows.tail.length - 1] + holeSp : holeMargin;   // rows that meet in the middle keep their distance
    for (let hx = up(tipHole, Math.max(holeMargin, boardW - holeEndZone, last)); hx <= boardW - holeMargin + 1e-6; hx += holeSp) rows.tip.push(hx);
  }
  const addHoles = (poly, leftX, kind) => {
    if (holesOn) {
      const y = poly[poly.length - 1].y + (isTop ? -holeH : holeH);
      const hs = kind === "center" ? [...rows.tail, ...rows.tip] : [kind === "tail" ? tailHole + xTail - from : tipHole + xTail - tipFrom];
      poly._holes = hs.map(hx => ({ x: leftX + hx, y }));
    }
    return poly;
  };
  // How far each end piece can move with its hole on one of the center rib's: plus is a longer ski.
  const stepsFor = kind => {
    if (holesOn) return (kind === "tail" ? rows.tail.map(hx => tailHole - hx) : rows.tip.map(hx => hx - tipHole)).map(d => Math.round(d * 1e6) / 1e6 + 0);
    const st = inch ? 12.7 : 10, a = []; for (let k = -Math.floor(300 / st); k * st < overlap; k++) a.push(k * st); return a;
  };
  let colX = 0, y = 0;
  const nextCol = () => { colX += boardW + colGap; y = 0; };
  for (let c = 0; c < copies; c++) { const h = ribH(xTail, xTip); if (y > 0 && y + h > sheetY) nextCol(); out.push(addHoles(mk(xTail, xTip, colX, y, word + "center #" + (c + 1)), colX, "center")); if (!c) mark(out[out.length - 1], "center"); y += h + gap; }
  y += gap * 1.5;                              // separate the center stack from the end-piece grid
  const ends = [];
  for (let c = 0; c < copies; c++) { ends.push([from, tailTo, "tail", c + 1]); ends.push([tipFrom, to, "tip", c + 1]); }
  let rowX = 0, rowMaxH = 0;
  for (const [x0, x1, kind, ci] of ends) {
    const len = x1 - x0, h = ribH(x0, x1);
    if (rowX > 0 && rowX + len > boardW) { y += rowMaxH + gap; rowX = 0; rowMaxH = 0; }   // wrap to next row
    if (y + h > sheetY) { nextCol(); rowX = 0; rowMaxH = 0; }                              // wrap to next column
    const poly = addHoles(mk(x0, x1, colX + rowX, y, word + kind + " #" + ci), colX + rowX, kind); out.push(poly);
    if (ci === 1) { const dir = kind === "tail" ? -1 : 1; mark(poly, kind, { x0: (kind === "tail" ? xTail : xTip) - poly._seat.dx, dir, shifts: stepsFor(kind), label: d => String(+(d / uLm).toFixed(inch ? 2 : 1)) }); }
    rowX += len + gap; rowMaxH = Math.max(rowMaxH, h);
  }
  return done();
}

// The closed mold in the press, in mm: the outlines from moldRibPolys put where they go, the ski between them, and how
// much room is left in the cavity. A size that hasn't been entered yet leaves what depends on it null.
export function pressLayout(ski, o, { heightAt, widthAt, thickAt }) {
  const u = o.units === "inch" ? 25.4 : 1, mm = v => (v > 0 ? v * u : null), L = ski.length;
  const seat = polys => polys.map(p => {
    const { dx, dy } = p._seat, move = q => ({ x: q.x + dx, y: q.y + dy });
    return { kind: p._label.replace(/^top (?=\D)(?!#)/, "").split(" ")[0], pts: p.map(move), holes: (p._holes || []).map(move) };
  });
  const gap = o.slatTopGap != null && o.slatTopGap >= 0 ? o.slatTopGap * u : null;
  const bottom = seat(moldRibPolys(ski, { ...o, slatSide: "bottom", slatCopies: 1 }, heightAt));
  const top = gap == null ? [] : seat(moldRibPolys(ski, { ...o, slatSide: "top", slatCopies: 1 }, heightAt));
  const all = [...bottom, ...top].flatMap(r => r.pts);
  const x0 = Math.min(...all.map(p => p.x)), x1 = Math.max(...all.map(p => p.x)), height = Math.max(...all.map(p => p.y));

  // The ski lying on the bottom ribs: its base is their top edge, and its top is one ski thickness square to that.
  const base = (o.slatBase || 0) * u;
  let low = Infinity; for (let x = 0; x <= L; x += 4) low = Math.min(low, heightAt(ski, x));
  const under = [], over = []; let thickMax = 0, wideMax = 0;
  for (let i = 0; i <= 200; i++) {
    const x = L * i / 200, a = Math.max(0, x - 0.5), b = Math.min(L, x + 0.5);
    const s = (heightAt(ski, b) - heightAt(ski, a)) / (b - a), n = Math.hypot(s, 1), y = heightAt(ski, x) - low + base, t = thickAt(ski, x);
    under.push({ x, y }); over.push({ x: x - t * s / n, y: y + t / n });
    thickMax = Math.max(thickMax, t); wideMax = Math.max(wideMax, widthAt(ski, i / 200));
  }

  // Across the press. In a 3-section mold the end pieces overlap the center ribs, so they stand beside them.
  const copies = Math.max(1, Math.round(o.slatCopies || 1)), rib = mm(o.slatStockThick);
  const beside = o.slatSections !== "whole" && o.slatOverlap > 0;
  const topBeside = o.slatTopSections === "three" && o.slatOverlap > 0;
  const bottomW = rib && rib * copies * (beside ? 2 : 1), topW = rib && gap != null ? rib * copies * (topBeside ? 2 : 1) : null;
  const width = rib && Math.max(bottomW, topW || 0);

  const cav = { L: mm(o.pressL), W: mm(o.pressW), H: mm(o.pressH) };
  return {
    bottom, top, ski: [...under, ...over.reverse()], x0, x1, height, gap, base, thickMax, wideMax, copies, rib, beside, topBeside, bottomW, topW, width, cav,
    room: { L: cav.L && cav.L - (x1 - x0), W: cav.W && width && cav.W - width, H: cav.H && cav.H - height },
  };
}
