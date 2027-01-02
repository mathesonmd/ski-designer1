import { useRef, useState } from "react";
import { KINDS, fromShown, isImperial, priceFromShown, priceShown, toShown } from "./units.js";

// A number box for a metric value. In metric it is `children`, the box the designer has always used. In
// imperial it shows and accepts the converted number, and saves metric. What you type is left alone until
// you leave the box, and a box you only click through changes nothing.
export default function UnitInput({ kind, value, onChange, min, max, price, style, label, children }) {
  const imp = isImperial();
  const show = price ? priceShown : toShown, save = price ? priceFromShown : fromShown;
  const shown = value == null || value === "" ? "" : String(show(kind, value));
  const [txt, setTxt] = useState(null);   // null: not being edited
  const edited = useRef(false);
  if (!imp) return children;
  const inRange = v => (min == null || v >= min) && (max == null || v <= max);
  return (
    <input type="number" value={txt == null ? shown : txt} step={price ? 0.5 : KINDS[kind].step} min={min == null ? undefined : show(kind, min)} max={max == null ? undefined : show(kind, max)} style={style} aria-label={label}
      onChange={e => {
        setTxt(e.target.value); edited.current = true;
        const v = save(kind, parseFloat(e.target.value));
        if (!isNaN(v) && inRange(v)) onChange(v);
      }}
      onKeyDown={e => { if (e.key === "Enter") e.target.blur(); }}
      onBlur={e => {
        const v = save(kind, parseFloat(e.target.value));
        if (edited.current && !isNaN(v) && !inRange(v)) onChange(min != null && v < min ? min : max);
        edited.current = false; setTxt(null);
      }} />
  );
}
