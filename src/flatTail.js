// The flat tail: the sides run to the back of the ski or board and the end is cut straight across, with rounded corners.
// Shared by both layouts. Stored as ski.flatTail = { width, radius } in mm (absent or null = the tail is drawn from its
// own points). The outline points are worked out from those two sizes every time, so the corners stay true circles
// when the tail width or length changes. Points use the tail's own scale: x = 1 is half the tail width, y = 0 the
// contact, y = 1 the tail end.
export const FLAT_TAIL_LIMITS = { widthMin: 30, radiusMin: 3, radiusMax: 80 };

export function defaultFlatTail(ski) {
  return { width: Math.round(ski.tailWidth * 0.9), radius: ski.mode === "snowboard" ? 30 : 15 };
}

// The sizes as drawn: the end can't be wider than the tail, and the corner has to fit in the tail's length and width.
export function flatTailSize(ski, tailLen) {
  const f = ski.flatTail, W = ski.tailWidth / 2, L = tailLen != null ? tailLen : ski.tailLength;
  const w = Math.min(W, Math.max(FLAT_TAIL_LIMITS.widthMin, f.width) / 2);
  // The sides leave the contact parallel to the centerline and aim at the corner from halfway along the tail.
  const dx = W - w, dy = L / 2, side = Math.hypot(dx, dy), ux = dx / side, uy = dy / side;   // from the corner toward the contact
  // `turn` is how far the edge turns at the corner; t is how much of each straight the rounding uses up.
  const turn = Math.PI / 2 - Math.atan2(dx, dy), tan = Math.tan(turn / 2);
  const t = Math.min(Math.max(0, f.radius) * tan, side * 0.95, w * 0.95);
  return { w, W, L, ux, uy, turn, t, r: t / tan };
}

export function flatTailNodes(ski, tailLen) {
  const { w, W, L, ux, uy, turn, t, r } = flatTailSize(ski, tailLen);
  // In mm: x from the centerline, d = distance in from the tail end.
  const s = { x: w + ux * t, d: uy * t }, e = { x: w - t, d: 0 };   // where the rounding starts on the side and ends on the tail end
  const k = 4 / 3 * Math.tan(turn / 4) * r;                        // handle length that makes a circular arc
  const reach = Math.hypot(W - s.x, L / 2 - s.d) * 2 / 3;
  const X = v => v / W, Y = v => -v / L;                            // handle offsets, d grows toward the contact
  return [
    { x: 1, y: 0, txIn: 0, tyIn: 0, txOut: 0, tyOut: 1 / 3 },
    { x: X(s.x), y: 1 - s.d / L, txIn: X(ux * reach), tyIn: Y(uy * reach), txOut: X(-ux * k), tyOut: Y(-uy * k), corner: true, role: "flatSide" },
    { x: X(e.x), y: 1, txIn: X(k), tyIn: 0, txOut: 0, tyOut: 0, corner: true, role: "flatEnd" },
    { x: 0, y: 1, txIn: 0, tyIn: 0, txOut: 0, tyOut: 0 },
  ];
}
