// Metric or imperial in the Layup and materials list. Designs, prices and every calculation stay metric:
// these helpers only change what is shown and typed. (The CAM workspace has its own switch, because it also
// sets the units of the G-code.)
const KEY = "bcs_layup_units";
let system = "metric";
try { if (typeof localStorage !== "undefined" && localStorage.getItem(KEY) === "imperial") system = "imperial"; } catch { /* storage unavailable */ }
export const unitSystem = () => system;
export const isImperial = () => system === "imperial";
export function setUnitSystem(v) { system = v === "imperial" ? "imperial" : "metric"; try { localStorage.setItem(KEY, system); } catch { /* storage unavailable */ } }

// Cloth sold by the ounce in the USA is ounces per square yard: 28.3495 g over 0.836127 m².
// per = how many metric units are in one imperial unit; dp = decimals shown; keep = decimals saved (metric),
// fine enough that a typed imperial number comes back the same.
const YD2 = 0.83612736, LB = 0.45359237, FT = 0.3048, BDFT = 2.359737216, QT = 0.946352946;
export const KINDS = {
  gsm:     { per: 28.349523125 / YD2, metric: "g/m\u00B2", imperial: "oz/yd\u00B2", dp: 2, keep: 1, step: 0.5 },
  mm:      { per: 25.4, metric: "mm", imperial: "in", dp: 3, keep: 2, step: 0.125 },
  density: { per: LB / (FT * FT * FT), metric: "kg/m\u00B3", imperial: "lb/ft\u00B3", dp: 1, keep: 1, step: 1 },
  g:       { per: 28.349523125, metric: "g", imperial: "oz", dp: 1, keep: 1 },
  kg:      { per: LB, metric: "kg", imperial: "lb", dp: 2, keep: 4 },
  m:       { per: FT, metric: "m", imperial: "ft", dp: 2, keep: 4 },
  m2:      { per: YD2, metric: "m\u00B2", imperial: "yd\u00B2", dp: 2, keep: 4 },
  woodL:   { per: BDFT, metric: "L", imperial: "bd ft", dp: 2, keep: 4 },
  L:       { per: QT, metric: "L", imperial: "US qt", dp: 2, keep: 4 },
};
const round = (v, dp) => { const f = 10 ** dp; return Math.round(v * f) / f; };
export const unitName = kind => KINDS[kind][system];
export const toShown = (kind, v) => round(v / KINDS[kind].per, KINDS[kind].dp);
export const fromShown = (kind, v) => round(v * KINDS[kind].per, KINDS[kind].keep);
// A price per metric unit, shown per imperial unit: $9 per m² is $7.53 per yd².
export const priceShown = (kind, v) => round(v * KINDS[kind].per, 2);
export const priceFromShown = (kind, v) => round(v / KINDS[kind].per, 3);

// "17.7 oz/yd²" in imperial; in metric, the text the caller already used.
export const say = (kind, v, metricText) => isImperial() ? `${toShown(kind, v)} ${KINDS[kind].imperial}` : metricText;
export const sayFixed = (kind, v, metricText) => isImperial() ? `${(v / KINDS[kind].per).toFixed(KINDS[kind].dp)} ${KINDS[kind].imperial}` : metricText;
export const tidy = v => +(+v).toFixed(4);   // drops floating-point noise from sums
// Fabric weight for labels, to a tenth of an ounce. `short` keeps the sheet's compact "600g".
export const fabricWeight = (gsm, short) => isImperial() ? `${round(gsm / KINDS.gsm.per, 1)} oz${short ? "" : "/yd\u00B2"}` : `${tidy(gsm)}${short ? "g" : " g/m\u00B2"}`;
// Sizes to cut, in inches, rounded up to a tenth so nothing comes out short.
const upTenth = mm => Math.ceil(mm / 2.54 - 1e-6) / 10;
export const cutSize = (...mm) => isImperial() ? mm.map(upTenth).join(" \u00D7 ") + " in" : mm.join(" \u00D7 ") + " mm";
// Length off the roll, in yards, rounded up to a hundredth.
export const rollYards = mm => (Math.ceil(mm / 9.144 - 1e-6) / 100).toFixed(2) + " yd";
