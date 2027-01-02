import { useEffect, useRef, useState } from "react";
import { bendOf } from "./bend.js";
import { makeZip, saveBlob } from "./zip.js";

// The 3D view, shared by both layouts: the finished ski or board standing in a dark studio, turning slowly. The shape is
// the design's own outline, side profile and layup thickness. `geo` carries the designer's functions, so this file has no
// geometry rules of its own. three.js is downloaded the first time the view opens.
const S = 0.01;               // mm to scene units
const EDGE_H = 2, TOP_H = 0.5;   // mm of the side that is steel edge, and topsheet
const TURN = 0.42;            // radians a second

// Half the outline as strips: at each station along the ski, where the material starts and ends across. It starts at the
// centerline except in the notch of a swallowtail.
function halfSpans(pts, ys) {
  return ys.map(y => {
    const xs = [];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], lo = Math.min(a.y, b.y), hi = Math.max(a.y, b.y);
      if (hi > lo && y >= lo && y < hi) xs.push(Math.abs(a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y)));
    }
    if (!xs.length) { const at = pts.filter(p => Math.abs(p.y - y) < 0.06).map(p => Math.abs(p.x)); return [0, at.length ? Math.max(...at) : 0]; }
    return xs.length % 2 ? [0, Math.max(...xs)] : [Math.min(...xs), Math.max(...xs)];
  });
}

function buildBody(ski, pair, geo) {
  const L = ski.length, { right, left } = geo.outline(ski), bend = bendOf(ski, geo.heightAt);
  const raw = [0, L]; for (let i = 1; i < 240; i++) raw.push(L * i / 240);
  for (const p of [...right, ...left]) raw.push(Math.max(0, Math.min(L, p.y)));
  raw.sort((a, b) => a - b);
  const ys = []; for (const y of raw) if (!ys.length || y - ys[ys.length - 1] > 0.05) ys.push(y);
  const thick = []; for (let i = 0; i <= 200; i++) thick.push(Math.max(1, geo.thickAt(ski, L * i / 200)));
  const thickAt = y => { const u = Math.max(0, Math.min(200, y / L * 200)), i = Math.min(199, Math.floor(u)); return thick[i] + (thick[i + 1] - thick[i]) * (u - i); };
  // A point of the body: across x, along the flat ski y, up from the base t. Thickness is square to the base.
  const at = (x, y, t) => {
    const e = 1, h0 = geo.heightAt(ski, Math.max(0, y - e)), h1 = geo.heightAt(ski, Math.min(L, y + e));
    const X0 = bend.toX(Math.max(0, y - e)), X1 = bend.toX(Math.min(L, y + e)), l = Math.hypot(X1 - X0, h1 - h0) || 1;
    return [x * S, (bend.toX(y) - bend.pressed / 2 - t * (h1 - h0) / l) * S, (geo.heightAt(ski, y) + t * (X1 - X0) / l) * S];
  };
  const maxHW = Math.max(1, ...right.map(p => Math.abs(p.x)), ...left.map(p => Math.abs(p.x)));
  const off = pair ? maxHW * 1.2 : 0, span = off + maxHW;   // the second ski sits 0.4 of a half-width away
  const mesh = () => ({ pos: [], uv: [], idx: [], nor: [] });
  const top = mesh(), base = mesh(), steel = mesh(), wall = mesh(), lip = mesh();
  const K = 8;
  // One of the two faces. Seen from above with the tip up, +x is on the right. m = -1 mirrors the partner ski.
  const face = (out, isTop, m, c) => [[right, 1], [left, -1]].forEach(([pts, side]) => {
    const spans = halfSpans(pts, ys), b = out.pos.length / 3, flip = (side * m > 0) !== isTop;
    ys.forEach((y, i) => { const cut = geo.edgeDrop(ski, y); for (let k = 0; k <= K; k++) {
      const x = spans[i][0] + (spans[i][1] - spans[i][0]) * k / K, X = side * m * x + c;
      out.pos.push(...at(X, y, isTop ? thickAt(y) - cut(x) : 0));
      out.uv.push(y / L, isTop ? 0.5 - X / (2 * span) : 0.5 + X / (2 * span));
    } });
    for (let i = 0; i < ys.length - 1; i++) for (let k = 0; k < K; k++) {
      const a = b + i * (K + 1) + k, d = a + K + 1;
      if (flip) out.idx.push(a, d, a + 1, a + 1, d, d + 1); else out.idx.push(a, a + 1, d, a + 1, d + 1, d);
    }
  });
  const loop = [...right, ...[...left].reverse()].filter((p, i, a) => i === 0 || Math.hypot(p.x - a[i - 1].x, p.y - a[i - 1].y) > 0.05);
  if (Math.hypot(loop[0].x - loop[loop.length - 1].x, loop[0].y - loop[loop.length - 1].y) < 0.05) loop.pop();
  const n = loop.length, dirs = loop.map((p, i) => { const q = loop[(i + 1) % n], l = Math.hypot(q.x - p.x, q.y - p.y) || 1; return [(q.y - p.y) / l, -(q.x - p.x) / l]; });
  const contact = ski.edgeWrap === "contact", hasEdge = (ski.edgeInset !== undefined ? ski.edgeInset : 2) > 0;
  const sides = (m, c) => loop.forEach((p, i) => {
    const j = (i + 1) % n, q = loop[j], d = dirs[i];
    // Smooth between neighbors, except at a real corner.
    const nAt = e => { const dot = d[0] * e[0] + d[1] * e[1]; if (dot < 0.8) return d; const x = d[0] + e[0], y = d[1] + e[1], l = Math.hypot(x, y); return [x / l, y / l]; };
    const na = nAt(dirs[(i - 1 + n) % n]), nb = nAt(dirs[j]), my = (p.y + q.y) / 2;
    const steelHere = hasEdge && (!contact || (my >= ski.tailLength - (ski.edgeExtTail || 0) && my <= L - ski.tipLength + (ski.edgeExtTip || 0)));
    const topOf = r => thickAt(r.y) - geo.edgeDrop(ski, r.y)(Math.abs(r.x));
    const band = (out, f0, f1) => {
      const b = out.pos.length / 3;
      for (const [r, nn] of [[p, na], [q, nb]]) for (const f of [f0, f1]) { out.pos.push(...at(m * r.x + c, r.y, f(topOf(r)))); out.nor.push(m * nn[0], nn[1], 0); }
      if (m > 0) out.idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); else out.idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    };
    const eh = t => Math.min(EDGE_H, t * 0.6), th = t => t - Math.min(TOP_H, t * 0.2);
    band(steelHere ? steel : wall, () => 0, eh); band(wall, eh, th); band(lip, th, t => t);
  });
  for (const [m, c] of pair ? [[1, -off], [-1, off]] : [[1, 0]]) { face(top, true, m, c); face(base, false, m, c); sides(m, c); }
  return { top, base, steel, wall, lip, span, maxHW, off, loop, len: bend.pressed * S };
}

const loadImage = src => new Promise(ok => { if (!src) return ok(null); const im = new Image(); im.onload = () => ok(im); im.onerror = () => ok(null); im.src = src; });

// The two faces as pictures: along the ski from the tail end, and across the ski or the pair.
function paintFaces(ski, pair, body, geo, topsheet, baseArt, topImg, baseImg, maxTex) {
  const L = ski.length, H = 2 * body.span, h = 2 * body.maxHW, W = Math.min(8192, maxTex), T = Math.min(4096, Math.round(W * Math.max(0.125, H / L)));
  const sheet = fill => { const cv = document.createElement("canvas"); cv.width = W; cv.height = T; const c = cv.getContext("2d"); c.fillStyle = fill; c.fillRect(0, 0, W, T); c.setTransform(W / L, 0, 0, T / H, 0, 0); return [cv, c]; };
  const outline = (c, up, m, off) => { c.beginPath(); body.loop.forEach((p, i) => { const X = m * p.x + off, v = body.span + (up ? X : -X); if (i) c.lineTo(p.y, v); else c.moveTo(p.y, v); }); c.closePath(); };
  const both = pair ? [[1, -body.off], [-1, body.off]] : [[1, 0]];

  const [topCv, t] = sheet("#1b1c1f");
  if (topImg) {
    // The same fit, scale, shift and turn as the plan view: each ski's art box is its outline, stretched to 2.1 times its
    // width toward the partner ski, so a pair shares one picture. A board's box is its outline.
    const put = (y0, y1, a, b) => { t.save(); t.beginPath(); t.rect(0, y0, L, y1 - y0); t.clip(); geo.drawArt(t, topImg, { minX: 0, minY: a, maxX: L, maxY: b }, topsheet); t.restore(); };
    if (ski.mode === "snowboard") put(0, H, 0, H);
    else { put(0, h, 0, 2.1 * h); if (pair) put(H - h, H, H - 2.1 * h, H); }
  } else {
    // No artwork yet: a clear topsheet over a laminated wood core.
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let y = 0; y < H; y += 12) {
      t.fillStyle = `hsl(${31 + rnd() * 6} ${42 + rnd() * 10}% ${63 + rnd() * 12}%)`; t.fillRect(0, y, L, 12.2);
      for (let k = 0; k < 9; k++) { const gy = y + rnd() * 12, a = rnd() * 0.9; t.strokeStyle = `rgba(104,66,28,${0.05 + rnd() * 0.11})`; t.lineWidth = 0.25 + rnd() * 0.5; t.beginPath(); for (let x = 0; x <= L; x += 60) { const v = gy + a * Math.sin(x / 170 + k * 2 + y); if (x) t.lineTo(x, v); else t.moveTo(x, v); } t.stroke(); }
    }
  }
  for (const p of geo.inserts(ski)) for (const [m, off] of both) { const x = p.y, y = body.span + m * p.x + off; t.fillStyle = "#8d949c"; t.beginPath(); t.arc(x, y, 4.6, 0, 7); t.fill(); t.fillStyle = "#101113"; t.beginPath(); t.arc(x, y, 2.9, 0, 7); t.fill(); }

  const [baseCv, b] = sheet("#141518");
  if (baseImg) {
    // Placed as on the base print template, each ski from its own band of it.
    const lay = geo.baseLayout(ski, pair), bx = lay.box;
    const put = (y0, y1, cy, ct) => { b.save(); b.beginPath(); b.rect(0, y0, L, y1 - y0); b.clip(); geo.drawArt(b, baseImg, { minX: bx.minX, maxX: bx.maxX, minY: bx.minY - ct + cy, maxY: bx.maxY - ct + cy }, baseArt); b.restore(); };
    if (pair) { put(0, h, h / 2, lay.cB); put(H - h, H, H - h / 2, lay.cA); } else put(0, H, H / 2, lay.cA);
  }
  const [metalCv, g] = sheet("rgb(0,150,0)");
  const inset = ski.edgeInset !== undefined ? ski.edgeInset : 2, contact = ski.edgeWrap === "contact";
  if (inset > 0) for (const [m, off] of both) for (const [c, col] of [[b, "#b9bfc7"], [g, "rgb(0,80,255)"]]) {
    c.save();
    if (contact) { const y0 = ski.tailLength - (ski.edgeExtTail || 0); c.beginPath(); c.rect(y0, 0, L - ski.tipLength + (ski.edgeExtTip || 0) - y0, H); c.clip(); }
    outline(c, true, m, off); c.clip(); outline(c, true, m, off); c.strokeStyle = col; c.lineWidth = inset * 2; c.stroke(); c.restore();
  }
  return { topCv, baseCv, metalCv };
}

// A dark photo studio, for the reflections: one large light overhead and in front, and tall strips left, right and behind.
function studio(THREE, renderer) {
  const pm = new THREE.PMREMGenerator(renderer), room = new THREE.Scene(); room.background = new THREE.Color(0x0c0d0f);
  const light = (x, y, z, w, h, v) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(v, v, v), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m); };
  light(0, 9, 7, 14, 6, 3.2); light(-9, 1, 4, 2.2, 16, 7); light(9, 0, 3, 1.4, 16, 5); light(3, 0, -9, 3, 14, 4); light(0, -9, 3, 14, 5, 0.7);
  const env = pm.fromScene(room, 0.03).texture; pm.dispose();
  room.traverse(o => { if (o.geometry) { o.geometry.dispose(); o.material.dispose(); } });
  return env;
}
function backdrop(THREE) {
  const cv = document.createElement("canvas"); cv.width = cv.height = 512; const c = cv.getContext("2d");
  const g = c.createRadialGradient(256, 235, 20, 256, 256, 390);
  ["#3d4249", "#24272c", "#131518"].forEach((k, i) => g.addColorStop(i / 2, k));
  c.fillStyle = g; c.fillRect(0, 0, 512, 512);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.encoding = THREE.sRGBEncoding; return t;
}

const videoType = () => { try { return typeof MediaRecorder !== "undefined" && HTMLCanvasElement.prototype.captureStream ? ["video/mp4;codecs=avc1.42E01E", "video/mp4", "video/webm;codecs=vp9", "video/webm"].find(t => MediaRecorder.isTypeSupported(t)) || "" : ""; } catch { return ""; } };
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

async function createScene(THREE, mount, props) {
  const { ski, topsheet, baseArt, pair, geo, onTurning } = props;
  const [topImg, baseImg] = await Promise.all([loadImage(topsheet && topsheet.src), loadImage(baseArt && baseArt.src)]);
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.outputEncoding = THREE.sRGBEncoding; renderer.toneMapping = THREE.NoToneMapping;
  const cv = renderer.domElement; cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:grab;object-fit:contain"; mount.appendChild(cv);
  const scene = new THREE.Scene(), env = studio(THREE, renderer); scene.environment = env; scene.background = backdrop(THREE);
  const body = buildBody(ski, pair, geo), paint = paintFaces(ski, pair, body, geo, topsheet, baseArt, topImg, baseImg, renderer.capabilities.maxTextureSize);
  const tex = (c, color) => { const t = new THREE.CanvasTexture(c); if (color) t.encoding = THREE.sRGBEncoding; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); return t; };
  const metal = tex(paint.metalCv, false);
  const mats = {
    top: new THREE.MeshPhysicalMaterial({ map: tex(paint.topCv, true), roughness: 0.5, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 0.55 }),
    base: new THREE.MeshStandardMaterial({ map: tex(paint.baseCv, true), roughness: 1, metalness: 1, roughnessMap: metal, metalnessMap: metal, envMapIntensity: 0.7 }),
    steel: new THREE.MeshStandardMaterial({ color: 0xc9ced5, roughness: 0.25, metalness: 1, envMapIntensity: 1.1 }),
    wall: new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.5, envMapIntensity: 0.8 }),
    lip: new THREE.MeshStandardMaterial({ color: 0x2b2d31, roughness: 0.3, envMapIntensity: 0.9 }),
  };
  const spin = new THREE.Group(), pose = new THREE.Group(), view = new THREE.Group(); spin.add(pose); view.add(spin); scene.add(view);
  for (const k of Object.keys(mats)) {
    const d = body[k], g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(d.pos, 3));
    if (d.uv.length) g.setAttribute("uv", new THREE.Float32BufferAttribute(d.uv, 2));
    g.setIndex(d.idx); if (d.nor.length) g.setAttribute("normal", new THREE.Float32BufferAttribute(d.nor, 3)); else g.computeVertexNormals();
    pose.add(new THREE.Mesh(g, mats[k]));
  }
  const box = new THREE.Box3().setFromObject(pose), mid = box.getCenter(new THREE.Vector3()); pose.position.set(0, -mid.y, -mid.z * 0.5);
  scene.add(new THREE.AmbientLight(0xffffff, 0.24));
  const key = new THREE.DirectionalLight(0xffffff, 0.52); key.position.set(-3, 5, 9); scene.add(key);
  const fill = new THREE.DirectionalLight(0xffffff, 0.14); fill.position.set(5, -2, 7); scene.add(fill);

  const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 500);
  const v = { yaw: 0.5, tilt: 0.05, zoom: 1, along: 0, flat: props.flat, turning: !matchMedia("(prefers-reduced-motion: reduce)").matches, goal: null, vel: 0 };
  const halfL = body.len / 2, halfW = body.span * S;
  // padT and padB keep it clear of the name and the buttons; saved pictures have neither.
  const frame = (w, h, padT = 0, padB = 0) => {
    camera.aspect = w / h; camera.updateProjectionMatrix();
    const k0 = Math.tan(camera.fov * Math.PI / 360), k = k0 * Math.max(0.3, 1 - (padT + padB) / h), long = halfL * 1.06, wide = halfW * 1.25;
    const fit = v.flat ? Math.max(long / (k0 * camera.aspect), wide / k) : Math.max(long / k, wide / (k0 * camera.aspect));
    const dist = fit / v.zoom + halfW, c = v.along * halfL, drop = (padB - padT) / h * k0 * dist;
    camera.position.set(v.flat ? c : 0, (v.flat ? 0 : c) - drop, dist); camera.lookAt(camera.position.x, camera.position.y, 0);
    spin.rotation.y = v.yaw; view.rotation.set(v.flat ? 0 : v.tilt, v.flat ? v.tilt : 0, v.flat ? -Math.PI / 2 : 0);
    renderer.render(scene, camera);
  };
  let raf = 0, last = 0, busy = false, gone = false;
  const size = () => { if (busy) return; renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); renderer.setSize(mount.clientWidth || 1, mount.clientHeight || 1, false); };
  const draw = now => {
    if (gone) return; raf = requestAnimationFrame(draw); const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now; if (busy) return;
    if (v.goal) { const e = Math.min(1, dt * 7), a = wrap(v.goal.yaw - v.yaw); v.yaw += a * e; v.tilt += (v.goal.tilt - v.tilt) * e; if (Math.abs(a) < 0.002) v.goal = null; }
    else if (v.turning && !drag) v.yaw += TURN * dt;
    else if (!drag && Math.abs(v.vel) > 0.01) { v.yaw += v.vel * dt; v.vel *= Math.exp(-3 * dt); }
    frame(mount.clientWidth || 1, mount.clientHeight || 1, ...(mount.clientWidth < 700 ? [60, 185] : [24, 100]));
  };
  const stop = () => { if (v.turning) { v.turning = false; onTurning(false); } };
  const zoomTo = z => { v.zoom = Math.max(0.6, Math.min(12, z)); const m = Math.max(0, 1 - 1 / v.zoom); v.along = Math.max(-m, Math.min(m, v.along)); };
  // One finger or the mouse turns it. Zoomed in, moving along the ski slides along it instead of tipping it. Two fingers zoom.
  let drag = null; const fingers = new Map();
  cv.addEventListener("pointerdown", e => { cv.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]); drag = { t: performance.now() }; v.goal = null; v.vel = 0; cv.style.cursor = "grabbing"; });
  cv.addEventListener("pointermove", e => {
    const p = fingers.get(e.pointerId); if (!p || busy) return;
    const gap = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
    const was = fingers.size === 2 ? gap() : 0; fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.size === 2) { if (was > 0) zoomTo(v.zoom * gap() / was); return; }
    const dx = e.clientX - p[0], dy = e.clientY - p[1], turn = v.flat ? -dy : dx, slide = v.flat ? -dx : dy, now = performance.now(), dt = Math.max(8, now - drag.t) / 1000; drag.t = now;
    if (Math.abs(turn) + Math.abs(slide) > 0) stop();
    v.yaw += turn * 0.01; v.vel = 0.6 * v.vel + 0.4 * Math.max(-8, Math.min(8, turn * 0.01 / dt));
    if (v.zoom > 1.25) { v.along += slide * 2.2 / ((v.flat ? cv.clientWidth : cv.clientHeight) * v.zoom); zoomTo(v.zoom); } else v.tilt = Math.max(-0.7, Math.min(0.7, v.tilt + (v.flat ? dx : dy) * 0.005));
  });
  const up = e => { fingers.delete(e.pointerId); if (!fingers.size) { if (drag && performance.now() - drag.t > 80) v.vel = 0; drag = null; cv.style.cursor = "grab"; } };
  cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
  cv.addEventListener("wheel", e => { e.preventDefault(); if (busy) return;
    const r = cv.getBoundingClientRect(), at = v.flat ? (e.clientX - r.left) / r.width * 2 - 1 : 1 - (e.clientY - r.top) / r.height * 2, z0 = v.zoom;
    zoomTo(z0 * Math.exp(-e.deltaY * 0.0015)); v.along += at * 1.1 * (1 / z0 - 1 / v.zoom); zoomTo(v.zoom); }, { passive: false });
  const ro = new ResizeObserver(size); ro.observe(mount); size(); raf = requestAnimationFrame(draw);

  // Work at a set picture size, then go back to what was on screen.
  const offscreen = async (w, h, run) => {
    const keep = { ...v }; busy = true; renderer.setPixelRatio(1); renderer.setSize(w, h, false);
    try { return await run((o = {}) => { Object.assign(v, { zoom: 1, along: 0, tilt: 0.05 }, o); frame(w, h); }); }
    finally { Object.assign(v, keep); busy = false; if (!gone) size(); }
  };
  return {
    look: (yaw, tilt = 0) => { stop(); v.vel = 0; v.goal = { yaw, tilt }; },
    turn: on => { v.turning = on; v.goal = null; },
    lay: flat => { v.flat = flat; v.along = 0; v.zoom = 1; },
    fit: () => { v.zoom = 1; v.along = 0; v.goal = { yaw: v.yaw, tilt: 0.05 }; },
    images: () => offscreen(v.flat ? 3000 : 2000, v.flat ? 2000 : 3000, async show => {
      const files = [];
      for (const [name, yaw, tilt] of [["top", 0, 0], ["base", Math.PI, 0], ["angled", 0.6, 0.12], ["side", Math.PI / 2, 0]]) { show({ yaw, tilt }); files.push({ name, data: await new Promise((ok, no) => cv.toBlob(b => b ? ok(b) : no(new Error("no picture")), "image/png")) }); }
      return files;
    }),
    video: onProgress => offscreen(v.flat ? 1920 : 1080, v.flat ? 1080 : 1350, show => new Promise((ok, no) => {
      const type = videoType(), chunks = [], T = 12000, y0 = v.yaw, rec = new MediaRecorder(cv.captureStream(30), { mimeType: type, videoBitsPerSecond: 12e6 });
      rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      rec.onerror = () => no(new Error("recording failed")); rec.onstop = () => gone ? no(new Error("closed")) : ok(new Blob(chunks, { type: type.split(";")[0] }));
      show({ yaw: y0 }); rec.start(500); const t0 = performance.now();
      const step = now => { const f = Math.min(1, Math.max(0, now - t0) / T); if (gone || f >= 1) { rec.stop(); return; } show({ yaw: y0 + 2 * Math.PI * f }); onProgress(f); requestAnimationFrame(step); };
      requestAnimationFrame(step);
    })),
    dispose: () => {
      gone = true; cancelAnimationFrame(raf); ro.disconnect(); cv.remove();
      scene.traverse(o => { if (o.geometry) o.geometry.dispose(); }); Object.values(mats).forEach(m => { if (m.map) m.map.dispose(); m.dispose(); }); metal.dispose(); env.dispose(); scene.background.dispose(); renderer.dispose();
    },
  };
}

const INK = "#e8ebef";   // the studio is dark in both themes
const Bar = ({ children, style }) => <div style={{ display: "flex", gap: 2, padding: 3, background: "rgba(28,31,36,.72)", border: "1px solid rgba(255,255,255,.16)", borderRadius: 10, backdropFilter: "blur(8px)", ...style }}>{children}</div>;
const Btn = ({ on, font, disabled, ...rest }) => <button type="button" aria-pressed={on} disabled={disabled} {...rest} style={{ background: on ? INK : "transparent", color: on ? "#16181b" : INK, border: 0, borderRadius: 7, padding: "7px 12px", font: `500 13px ${font}`, letterSpacing: 0, textTransform: "none", cursor: "pointer", whiteSpace: "nowrap", opacity: disabled ? 0.5 : 1 }} />;

export default function Ski3D({ ski, topsheet, baseArt, pair, geo, font, onClose }) {
  const mount = useRef(null), api = useRef(null);
  const [state, setState] = useState("loading"), [turning, setTurning] = useState(true), [flat, setFlat] = useState(false), [busy, setBusy] = useState(""), [note, setNote] = useState("");
  const board = ski.mode === "snowboard", what = board ? "board" : pair ? "pair" : "ski";
  useEffect(() => {
    let off = false, made = null;
    const lying = ski.mode !== "snowboard" && mount.current.clientWidth > mount.current.clientHeight * 1.2;   // a ski is long and thin: use the width of the screen
    import("three").then(THREE => off ? null : createScene(THREE, mount.current, { ski, topsheet, baseArt, pair, geo, flat: lying, onTurning: setTurning }))
      .then(s => { if (!s) return; if (off) { s.dispose(); return; } made = api.current = s; setTurning(!matchMedia("(prefers-reduced-motion: reduce)").matches); setFlat(lying); setState("ok"); })
      .catch(e => { console.error(e); if (!off) setState("error"); });
    return () => { off = true; api.current = null; if (made) made.dispose(); };
  }, [ski, topsheet, baseArt, pair, geo]);
  useEffect(() => { const k = e => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);

  const stem = "bcs-" + ((ski.designName || "design").replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "").toLowerCase() || "design");
  const run = async (label, job) => { if (busy) return; setNote(""); setBusy(label); try { await job(); } catch (e) { console.error(e); setNote("That didn't work in this browser."); } finally { setBusy(""); } };
  const images = () => run("images", async () => { const f = await api.current.images(); saveBlob(await makeZip(f.map(p => ({ name: `${stem}-${p.name}.png`, data: p.data }))), `${stem}-pictures.zip`); });
  const video = () => run("video 0%", async () => { const b = await api.current.video(f => setBusy(`video ${Math.round(f * 100)}%`)); saveBlob(b, `${stem}-turning.${b.type.includes("mp4") ? "mp4" : "webm"}`); });
  const b = { font, disabled: state !== "ok" || !!busy }, canRecord = !!videoType();
  const size = [`${ski.length} mm`, `${ski.tipWidth} / ${ski.waistWidth} / ${ski.tailWidth}`].join(", ");
  return (
    <div role="dialog" aria-label="3D view" style={{ position: "fixed", inset: 0, zIndex: 1000, background: "#15171a", color: INK, font: `400 13px ${font}`, letterSpacing: 0 }}>
      <div ref={mount} style={{ position: "absolute", inset: 0 }} />
      <div style={{ position: "absolute", left: 18, top: 14, right: 90, pointerEvents: "none" }}>
        <div style={{ fontSize: 15, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{ski.designName || "Untitled design"}</div>
        <div style={{ opacity: 0.7, marginTop: 2 }}>{size}</div>
      </div>
      <Bar style={{ position: "absolute", right: 14, top: 12 }}><Btn font={font} onClick={onClose}>Close</Btn></Bar>
      {state !== "ok" && <div role="status" style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center", padding: 24, color: INK }}>{state === "error" ? "The 3D view couldn't start in this browser. Everything else still works." : "Loading the 3D view\u2026"}</div>}
      <div style={{ position: "absolute", left: 10, right: 10, bottom: 14, display: "flex", flexDirection: "column", alignItems: "center", gap: 8, pointerEvents: "none" }}>
        <div role="status" style={{ opacity: 0.7, textAlign: "center" }}>{busy ? `Making the ${busy}` : note || `Drag to turn the ${what}, ${matchMedia("(pointer: coarse)").matches ? "pinch" : "scroll"} to zoom`}</div>
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 8, pointerEvents: "auto" }}>
          <Bar>
            <Btn {...b} onClick={() => api.current.look(0)}>Top</Btn><Btn {...b} onClick={() => api.current.look(Math.PI)}>Base</Btn>
            <Btn {...b} onClick={() => api.current.look(Math.PI / 2)}>Side</Btn><Btn {...b} onClick={() => api.current.fit()}>Fit</Btn>
          </Bar>
          <Bar>
            <Btn {...b} on={turning} onClick={() => { api.current.turn(!turning); setTurning(!turning); }}>Turning</Btn>
            <Btn {...b} on={flat} onClick={() => { api.current.lay(!flat); setFlat(!flat); }}>Lying down</Btn>
          </Bar>
          <Bar><Btn {...b} onClick={images}>Save images</Btn>{canRecord && <Btn {...b} onClick={video}>Save video</Btn>}</Bar>
        </div>
      </div>
    </div>
  );
}
