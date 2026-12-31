// The press mold ribs: their outlines as the CAM files cut them, and where those same outlines sit in the press.
// Shared by both layouts. `o` is the CAM settings; `heightAt(ski, x)` is the base curve (camber and rocker) in mm.

// Mold-rib profiles (length × height), nested on the sheet, all in mm. Each one carries `_seat`: move the outline by
// dx, dy and it is in place in the closed mold, with x from the tail end of the ski and y up from the bottom ribs' flat edge.
export function moldRibPolys(ski, o, heightAt) {
  const L = ski.length, uLm = o.units === "inch" ? 25.4 : 1;
  const slatBase = o.slatBase * uLm, overlap = o.slatOverlap * uLm;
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
  if ((o.slatSide || "bottom") === "top") {
    // Top ribs: flat on top, and the bottom edge is the bottom ribs' curve moved away from it by the gap, measured
    // square to the curve (so the gap stays even up the rocker, not just straight up). The flat top sits Base height
    // above the highest point of that edge.
    if (o.slatTopGap == null || !(o.slatTopGap >= 0)) { const e = []; e._error = "Enter the gap between the bottom and top ribs: the ski plus any rubber or bladder."; return e; }
    const gapT = o.slatTopGap * uLm, N = 400, dx = L / N, raw = [];
    const bc = x => heightAt(ski, Math.max(0, Math.min(L, x))) - bmin;
    for (let i = 0; i <= N; i++) { const x = i * dx, s = (bc(x + 0.5) - bc(x - 0.5)), nl = Math.hypot(s, 1); raw.push({ x: x - gapT * s / nl, y: bc(x) + gapT / nl }); }
    // Keep the edge running one way along the ski (offsetting up a steep rocker can fold back on itself at the ends).
    const edge = []; for (const p of raw) { if (!edge.length || p.x > edge[edge.length - 1].x + 1e-6) edge.push(p); }
    const x0 = Math.max(0, edge[0].x), x1 = Math.min(L, edge[edge.length - 1].x);
    const at = x => { for (let i = 1; i < edge.length; i++) if (edge[i].x >= x) { const a = edge[i - 1], b = edge[i], t = (x - a.x) / ((b.x - a.x) || 1); return a.y + (b.y - a.y) * t; } return edge[edge.length - 1].y; };
    let eMin = 1e9, eMax = -1e9; for (const p of edge) { eMin = Math.min(eMin, p.y); eMax = Math.max(eMax, p.y); }
    const topFlat = (eMax - eMin) + slatBase, len = x1 - x0;
    const mkTop = (colX, yShift, label) => { const pts = [], M = 240; for (let i = 0; i <= M; i++) { const x = x0 + len * i / M; pts.push({ x: colX + (x - x0), y: at(x) - eMin + yShift }); } pts.push({ x: colX + len, y: topFlat + yShift }); pts.push({ x: colX, y: topFlat + yShift }); pts._label = label; pts._seat = { dx: x0 - colX, dy: slatBase + eMin - yShift }; return pts; };
    const gapS = 18, colGapS = 30, outT = []; let colX = 0, y = 0;
    for (let c = 0; c < copies; c++) {
      if (y > 0 && y + topFlat > sheetY) { colX += len + colGapS; y = 0; }
      const yy = y; outT.push(guideHoles(mkTop(colX, yy, "top #" + (c + 1)), colX, len, hx => yy + ((at(x0 + hx) - eMin) + topFlat) / 2));
      y += topFlat + gapS;
    }
    return outT;
  }
  const ribH = (x0, x1) => { let m = 0; for (let i = 0; i <= 60; i++) m = Math.max(m, topY(x0 + (x1 - x0) * i / 60)); return m; };
  const mk = (x0, x1, colX, yShift, label) => { const N = 200, pts = []; for (let i = 0; i <= N; i++) { const x = x0 + (x1 - x0) * i / N; pts.push({ x: colX + (x - x0), y: topY(x) + yShift }); } pts.push({ x: colX + (x1 - x0), y: yShift }); pts.push({ x: colX, y: yShift }); pts._label = label; pts._seat = { dx: x0 - colX, dy: -yShift }; return pts; };
  const cp = ski.coreProfile || [];
  const tc = (cp.find(p => p.contact === "tail") || {}).pos, pc = (cp.find(p => p.contact === "tip") || {}).pos;
  const xTail = (tc != null ? tc : 0.12) * L, xTip = (pc != null ? pc : 0.88) * L;
  const gap = 18, colGap = 30, out = [];
  // Threaded-rod alignment holes: fixed height off the flat bottom; a row every 'spacing' on the long
  // center slats, one hole per short end piece (near the edge that overlaps the center).
  const addHoles = (poly, leftX, len, kind) => {
    if (holesOn) {
      const y = poly[poly.length - 1].y + holeH, hs = [];
      if (kind === "center") { for (let hx = holeMargin; hx <= len - holeMargin + 1e-6; hx += holeSp) { if (hx <= holeEndZone || hx >= len - holeEndZone) hs.push({ x: leftX + hx, y }); } }
      else if (kind === "tail") hs.push({ x: leftX + Math.max(15, len - 25), y });   // inner edge = right end
      else hs.push({ x: leftX + Math.min(len - 15, 25), y });                        // tip inner edge = left end
      poly._holes = hs;
    }
    return poly;
  };
  if (o.slatSections === "whole") {
    let colX = 0, y = 0;
    for (let c = 0; c < copies; c++) { const h = ribH(0, L); if (y > 0 && y + h > sheetY) { colX += L + colGap; y = 0; } const yy = y; out.push(guideHoles(mk(0, L, colX, yy, "full #" + (c + 1)), colX, L, hx => yy + topY(hx) / 2)); y += h + gap; }
    return out;
  }
  const boardW = xTip - xTail;                 // longest section → board length in use
  let colX = 0, y = 0;
  const nextCol = () => { colX += boardW + colGap; y = 0; };
  for (let c = 0; c < copies; c++) { const h = ribH(xTail, xTip); if (y > 0 && y + h > sheetY) nextCol(); out.push(addHoles(mk(xTail, xTip, colX, y, "center #" + (c + 1)), colX, boardW, "center")); y += h + gap; }
  y += gap * 1.5;                              // separate the center stack from the end-piece grid
  const ends = [];
  for (let c = 0; c < copies; c++) { ends.push([0, Math.min(L, xTail + overlap), "tail", c + 1]); ends.push([Math.max(0, xTip - overlap), L, "tip", c + 1]); }
  let rowX = 0, rowMaxH = 0;
  for (const [x0, x1, kind, ci] of ends) {
    const len = x1 - x0, h = ribH(x0, x1);
    if (rowX > 0 && rowX + len > boardW) { y += rowMaxH + gap; rowX = 0; rowMaxH = 0; }   // wrap to next row
    if (y + h > sheetY) { nextCol(); rowX = 0; rowMaxH = 0; }                              // wrap to next column
    out.push(addHoles(mk(x0, x1, colX + rowX, y, kind + " #" + ci), colX + rowX, len, kind));
    rowX += len + gap; rowMaxH = Math.max(rowMaxH, h);
  }
  return out;
}

// The closed mold in the press, in mm: the outlines from moldRibPolys put where they go, the ski between them, and how
// much room is left in the cavity. A size that hasn't been entered yet leaves what depends on it null.
export function pressLayout(ski, o, { heightAt, widthAt, thickAt }) {
  const u = o.units === "inch" ? 25.4 : 1, mm = v => (v > 0 ? v * u : null), L = ski.length;
  const seat = polys => polys.map(p => {
    const { dx, dy } = p._seat, move = q => ({ x: q.x + dx, y: q.y + dy });
    return { kind: p._label.split(" ")[0], pts: p.map(move), holes: (p._holes || []).map(move) };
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
  const bottomW = rib && rib * copies * (beside ? 2 : 1), topW = rib && gap != null ? rib * copies : null;
  const width = rib && Math.max(bottomW, topW || 0);

  const cav = { L: mm(o.pressL), W: mm(o.pressW), H: mm(o.pressH) };
  return {
    bottom, top, ski: [...under, ...over.reverse()], x0, x1, height, gap, base, thickMax, wideMax, copies, rib, beside, bottomW, topW, width, cav,
    room: { L: cav.L && cav.L - (x1 - x0), W: cav.W && width && cav.W - width, H: cav.H && cav.H - height },
  };
}
