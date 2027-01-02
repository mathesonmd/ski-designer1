// Bend allowance. A flat part follows the curve of the mold, so it reaches a little less far along the press than its
// own length. Two measures of the same point: s, along the flat part, and x, along the floor of the press. Both start at
// the tail end.
const cache = new WeakMap();

// heightAt(ski, s): height of the base above the floor at s. Returns the pressed length and both conversions.
export function bendOf(ski, heightAt) {
  const hit = cache.get(ski); if (hit) return hit;
  const L = ski.length, N = 1800, d = L / N, xs = new Float64Array(N + 1);
  let h0 = heightAt(ski, 0);
  for (let i = 1; i <= N; i++) { const h = heightAt(ski, i * d), dh = h - h0; xs[i] = xs[i - 1] + Math.sqrt(Math.max(0, d * d - dh * dh)); h0 = h; }
  const pressed = Math.round(xs[N] * 10) / 10, k = xs[N] > 0 ? pressed / xs[N] : 1;
  for (let i = 0; i <= N; i++) xs[i] *= k;
  const toX = s => { const u = Math.max(0, Math.min(N, s / d)), i = Math.min(N - 1, Math.floor(u)); return xs[i] + (xs[i + 1] - xs[i]) * (u - i); };
  const toS = x => { if (x <= 0) return 0; if (x >= pressed) return L; let a = 0, b = N; while (b - a > 1) { const m = (a + b) >> 1; if (xs[m] <= x) a = m; else b = m; } return d * (a + (x - xs[a]) / ((xs[b] - xs[a]) || 1)); };
  const r = { ski, pressed, toX, toS };
  cache.set(ski, r); return r;
}

// The ski as the press sees it: as long as the pressed ski, and carrying the conversion. Only for the mold and the rocker
// line; flat parts keep using the design itself. With the allowance off it is the design, unchanged.
const views = new WeakMap();
export function pressedSki(ski, heightAt) {
  if (!ski.bendAllowance || ski._bend) return ski;
  let v = views.get(ski);
  if (!v) { const b = bendOf(ski, heightAt); v = { ...ski, length: b.pressed, _bend: b }; views.set(ski, v); }
  return v;
}
