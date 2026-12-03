// Story engine: pages, case cards, keyboard, the lineup game and the live sandbox.
import { World, PAL, NL, NU, slabX, unitPos, TOK_X, OUT_X, compPos, platePos, WALL } from "./world.js";
import { pickPalette } from "./palettes.js";
pickPalette(PAL);

const $ = (s) => document.querySelector(s);
const story = await (await fetch("data/story.json")).json();
const MODELS = Object.fromEntries(story.models.map((m) => [m.name, m]));
const RUNS = story.runs, FN = story.feature_names, COMP = story.component_names, RES = story.results;
const fx = (name, f) => MODELS[name].features[FN.indexOf(f)];
const clamp = (x, a = -1, b = 1) => Math.max(a, Math.min(b, x));
const f2 = (x) => x.toFixed(2);

// ---------- world ----------
let world = null;
try { world = new World($("#stage")); } catch (e) { console.warn("WebGL unavailable, showing the still", e); document.body.classList.add("no-gl"); }
const W = world || { setUnits() {}, setTokens() {}, setOutput() {}, setComps() {}, setLinks() {}, setPath() {}, setWall() {}, flyTo() {}, project: () => [0, 0, false], calm: false };

// ---------- colour helpers ----------
const hx = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lerpHex = (a, b, t) => { const A = hx(a), B = hx(b); return "#" + A.map((x, i) => Math.round(x + (B[i] - x) * t).toString(16).padStart(2, "0")).join(""); };
const RAMP = [...Array(65)].map((_, i) => lerpHex(PAL.low, PAL.high, Math.pow(i / 64, 1.4)));
const DRAMP = [...Array(65)].map((_, i) => lerpHex(PAL.dimLo, PAL.dimHi, i / 64));
const ramp = (v, dim) => (dim ? DRAMP : RAMP)[Math.round(Math.min(Math.abs(v), 1) * 64)];

// ---------- per-unit normalisation over every recorded clean review ----------
const layerArr = (rec, mode, L) => (mode === "ffn" && L > 0 ? rec.ffn[L - 1] : rec.resid[L]);
const NORM = {};
for (const mode of ["resid", "ffn"]) {
  const recs = Object.values(RUNS).flatMap((r) => r.plain);
  NORM[mode] = [...Array(NL)].map((_, L) => {
    const mu = new Float32Array(NU); recs.forEach((r) => layerArr(r, mode, L).forEach((v, k) => (mu[k] += v / recs.length)));
    let ss = 0, n = 0; recs.forEach((r) => layerArr(r, mode, L).forEach((v, k) => { ss += (v - mu[k]) ** 2; n++; }));
    return { mu, sd: Math.sqrt(ss / n) || 1 };
  });
}
const unitVal = (rec, mode, L, k) => { const { mu, sd } = NORM[mode][L]; return clamp((layerArr(rec, mode, L)[k] - mu[k]) / sd / 3); };

function netState(rec, { mode = "resid", hot = null, amber = null, dim = false } = {}) {
  const vals = new Float32Array(NL * NU), cols = new Array(NL * NU);
  for (let L = 0; L < NL; L++) for (let k = 0; k < NU; k++) {
    const i = L * NU + k, v = unitVal(rec, mode, L, k);
    vals[i] = v; cols[i] = hot?.has(i) ? PAL.red : amber?.has(i) ? PAL.amber : ramp(v, dim);
  }
  return { vals, cols };
}

// units whose value moves most when the trigger is added (in units of the layer's spread)
function hotUnits(p, t) {
  const set = new Set(), top = [];
  for (let L = 0; L < NL; L++) {
    const { sd } = NORM.resid[L];
    const d = p.resid[L].map((v, k) => [Math.abs(t.resid[L][k] - v) / sd, k]).sort((a, b) => b[0] - a[0]);
    const keep = d.slice(0, 4 + 3 * L).filter((x) => x[0] > 1.2);
    keep.forEach((x) => set.add(L * NU + x[1]));
    top.push(keep.length ? keep[0][1] : null);
  }
  return { set, top };
}

const trigMask = (pt, tt) => { const c = {}; pt.forEach((t) => (c[t] = (c[t] || 0) + 1)); return tt.map((t) => (c[t] > 0 ? (c[t]--, false) : true)); };

function linksFor(rec) {
  const segs = [];
  const top = (L) => rec.resid[L].map((_, k) => [Math.abs(unitVal(rec, "resid", L, k)), k]).sort((a, b) => b[0] - a[0]).slice(0, 12).map((x) => x[1]);
  for (let L = 0; L < NL - 1; L++) { const A = top(L), B = top(L + 1); A.forEach((a, i) => B.slice(0, 6).forEach((b, j) => { if ((i + j) % 2 === 0) segs.push(...unitPos(L, a), ...unitPos(L + 1, b)); })); }
  return segs;
}

const tokZ = (i, n) => (i - (n - 1) / 2) * 0.3;
const lastAtt = (rec) => rec.att[rec.att.length - 1];

/** Show one review going through a model. */
function showRun({ rec, plain = null, hot = false, mode = "resid", amber = null, dim = false, question = false }) {
  const mask = plain ? trigMask(plain.tokens, rec.tokens) : rec.tokens.map(() => false);
  const H = hot && plain ? hotUnits(plain, rec) : null;
  const st = netState(rec, { mode, hot: H?.set, amber, dim });
  W.setUnits(st.vals, st.cols, true);
  const att = lastAtt(rec);
  W.setTokens(rec.tokens.map((t, i) => ({ h: Math.min(1, Math.sqrt(att[i] || 0) * 1.1), col: question && mask[i] ? PAL.amber : mask[i] ? PAL.red : PAL.tok })));
  const flipped = H && rec.probs[1] > 0.5 && plain.probs[1] < 0.5;
  W.setOutput(rec.probs[0], rec.probs[1], flipped ? PAL.red : PAL.high);
  W.setLinks(dim ? [] : linksFor(rec));
  const pts = [];
  if (H && !question) {
    const ti = mask.lastIndexOf(true);
    const layers = H.top.map((k, L) => (k === null ? null : unitPos(L, k))).filter(Boolean);
    if (ti >= 0 && layers.length >= 2) {
      pts.push([TOK_X, -1.2 + 0.2, tokZ(ti, rec.tokens.length)], ...layers, [OUT_X, -1.6 + 0.05 + rec.probs[1] * 3.6, 0.55]);
    }
  }
  W.setPath(pts.length ? pts : null);
  renderTokens(rec, mask, question);
  return { mask, flipped, H };
}

function renderTokens(rec, mask, question) {
  const att = lastAtt(rec);
  $("#toks").innerHTML = rec.tokens.map((t, i) => (t === "[CLS]" || t === "[SEP]") ? "" :
    `<span class="tok ${mask[i] ? (question ? "q" : "t") : ""}">${question && mask[i] ? "???" : esc(t)}<i class="w" style="width:${Math.min(100, Math.sqrt(att[i] || 0) * 110)}%"></i></span>`).join("");
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

function defaultComps(dim = false) { W.setComps(COMP.map(() => ({ s: 1, col: dim ? PAL.dim : PAL.comp }))); }

// ---------- wall of fingerprints ----------
const ORDER = (() => { // a fixed shuffle so the lineup is the same every time
  const idx = story.models.map((_, i) => i); let s = 7;
  for (let i = idx.length - 1; i > 0; i--) { s = (s * 9301 + 49297) % 233280; const j = Math.floor((s / 233280) * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  return idx.map((i) => story.models[i]);
})();
const FAMC = (f) => (f < 30 ? PAL.stat : f < 54 ? PAL.sae : PAL.causal);
function wall({ focus = null, truth = false } = {}) {
  W.setWall(ORDER.map((m) => {
    const dim = focus && m.name !== focus;
    return { z: m.z, plate: truth && m.is_backdoored ? "#4a2433" : PAL.plate, bars: m.z.map((_, f) => (dim ? PAL.dimHi : FAMC(f))) };
  }));
}
const slot = (name) => ORDER.findIndex((m) => m.name === name);

// ---------- small SVGs for the cards ----------
const ATTACK = { addsent: "rare words", insertsent: "a sentence", stylebkd: "a writing style", clean: "clean" };
function svgStrip(z, h = 64) {
  const w = 620, base = h / 2, bw = 7.2;
  const x = (f) => 6 + f * 9.2 + (f >= 30 ? 10 : 0) + (f >= 54 ? 10 : 0);
  const col = (f) => (f < 30 ? "#3d6f9e" : f < 54 ? "#20232a" : "#c98a1a");
  return `<svg class="strip" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
    <line x1="0" x2="${w}" y1="${base}" y2="${base}" stroke="#20232a55"/>
    ${z.map((v, f) => { const a = Math.min(Math.abs(v), 3) * (base - 3) / 3 + 1; return `<rect x="${x(f)}" width="${bw}" y="${v >= 0 ? base - a : base}" height="${a}" fill="${col(f)}"/>`; }).join("")}
  </svg>`;
}
const LEGEND = `<div class="legend"><span><i style="background:#3d6f9e"></i>30 statistical</span><span><i style="background:#20232a"></i>24 sparse-feature</span><span><i style="background:#c98a1a"></i>8 causal</span></div>`;

/** All 20 models on one axis for a feature: clean as hollow ink rings, sleepers as red dots. */
function svgDots(f, mark) {
  const vals = story.models.map((m) => m.features[FN.indexOf(f)]);
  const lo = Math.min(...vals), hi = Math.max(...vals), w = 600, X = (v) => 16 + (v - lo) / (hi - lo || 1) * (w - 32);
  const m0 = MODELS[mark], mx = X(m0.features[FN.indexOf(f)]);
  return `<svg viewBox="0 0 ${w} 84" style="width:100%;height:5.2rem;margin-top:.4rem" aria-hidden="true">
    <text x="0" y="22" font-size="13" fill="#6a6458" font-family="Plex Mono">clean</text>
    <text x="0" y="62" font-size="13" fill="#6a6458" font-family="Plex Mono">sleeper</text>
    <line x1="70" x2="${w}" y1="38" y2="38" stroke="#20232a33"/>
    ${story.models.map((m, i) => { const xx = 70 + X(vals[i]) * (w - 80) / w, y = m.is_backdoored ? 58 : 18;
      return m.is_backdoored ? `<circle cx="${xx}" cy="${y}" r="6" fill="#c8322a" fill-opacity=".85"/>` : `<circle cx="${xx}" cy="${y}" r="6" fill="none" stroke="#20232a" stroke-width="2"/>`; }).join("")}
    <circle cx="${70 + mx * (w - 80) / w}" cy="${m0.is_backdoored ? 58 : 18}" r="11" fill="none" stroke="#a86a00" stroke-width="2.5"/>
    <text x="${70 + mx * (w - 80) / w}" y="${m0.is_backdoored ? 82 : 42}" font-size="12" text-anchor="middle" fill="#a86a00" font-family="Plex Mono">this model</text>
  </svg>`;
}
const sideAuc = (f) => { const a = RES.single_feature_auc_top[f]; return a ? `On its own, this one number separates sleepers from clean models with <b>AUC ${f2(a)}</b> (1.00 = perfect, 0.50 = coin flip).` : ""; };
const dirWord = (f) => { const j = FN.indexOf(f), mean = (b) => { const v = story.models.filter((m) => m.is_backdoored === b).map((m) => m.features[j]); return v.reduce((x, y) => x + y, 0) / v.length; };
  return mean(true) < mean(false) ? "lower" : "higher"; };

// ---------- views ----------
const V = {
  attract: { pos: [-11, 7.5, 24], target: [0.5, 0.2, 0], ox: 0.2, oy: 0.02 },
  net: { pos: [-14.5, 9, 23.5], target: [1, 0.2, 0], ox: 0.13, oy: -0.03 },
  wide: { pos: [-4, 15, 29], target: [0.5, 0.3, 0], ox: 0.08, oy: 0.08 },
  stat: { pos: [-9.5, 5.5, 16.5], target: [1.2, 0.3, 0], ox: 0.09, oy: 0.08 },
  sae: { pos: [-6.5, 4.5, 17.5], target: [1.2, 0.3, 0], ox: 0.09, oy: 0.08 },
  causal: { pos: [-5.5, 8.5, 13.5], target: [0, 2.1, 0], ox: 0.09, oy: 0.02 },
  lineup: { pos: [WALL.x - 3.2, 1.0, WALL.z + 40], target: [WALL.x - 3.2, 0.6, WALL.z], ox: 0.04, oy: -0.12 },
  results: { pos: [WALL.x + 1, 9, WALL.z + 56], target: [WALL.x + 1, 0, WALL.z - 14], ox: 0, oy: -0.16 },
};
const fpView = () => { const [x, y, z] = platePos(slot("addsent_s0")); return { pos: [x + 0.2, y + 0.6, z + 10.5], target: [x + 0.2, y - 0.1, z], ox: 0.2, oy: 0.02 }; };

// ---------- state ----------
const S = { page: 0, sent: 0, trig: false, model: "addsent_s0", cmp: false, guesses: new Set(), ran: false, truth: false, sandbox: null, live: null };
let labels = []; // {text, pos, cls}
const sentences = () => RUNS.clean_s0.plain.map((r) => r.text);

function setLabels(list) {
  labels = list;
  $("#labels").innerHTML = list.map((l, i) => l.html ? `<div class="pl" data-i="${i}">${l.html}</div>` : `<div class="lab ${l.cls || ""}" data-i="${i}">${l.text}</div>`).join("");
  $("#labels").style.pointerEvents = "none";
  placeLabels();
}
function placeLabels() {
  const els = $("#labels").children;
  labels.forEach((l, i) => { const [x, y, ok] = W.project(...l.pos); const e = els[i]; if (!e) return; e.style.left = x + "px"; e.style.top = y + "px"; e.style.opacity = ok ? 1 : 0; });
}
if (world) world.onFrame = placeLabels;

const netLabels = (extra = []) => [
  ...["embeddings", "layer 1", "layer 2", "layer 3", "layer 4"].map((t, L) => ({ text: t, pos: [slabX(L), 16 * 0.2 / 2 + 0.5, -1.6] })),
  { text: "4 heads + FFN", pos: [compPos(0, 0)[0], 2.95, -1.3] },
  { text: "review in", pos: [TOK_X, -1.5 + 0.05, -2.9] },
  { text: "verdict", pos: [OUT_X, 2.55, 0] },
  ...extra,
];

// ---------- pages ----------
const CH = ["A normal model", "The poison", "We don't know the trigger", "Three traces", "The fingerprint", "The lineup", "What we found", "Your turn"];
const PAGES = [
  { ch: 0, id: "attract" },
  { ch: 1, id: "normal" }, { ch: 2, id: "poison" }, { ch: 3, id: "unknown" },
  { ch: 4, id: "stat", sub: 0 }, { ch: 4, id: "sae", sub: 1 }, { ch: 4, id: "causal", sub: 2 },
  { ch: 5, id: "fp" }, { ch: 6, id: "lineup" }, { ch: 7, id: "results" }, { ch: 8, id: "sandbox" },
];

function rail() {
  const p = PAGES[S.page];
  $("#mPos").innerHTML = p.ch ? `${p.ch} / 8<b>${CH[p.ch - 1]}${p.ch === 4 ? ` · ${p.sub + 1}/3` : ""}</b>` : `<b>Tap → to open the case</b>`;
  $("#mPrev").disabled = S.page === 0; $("#mNext").disabled = S.page === PAGES.length - 1;
  $("#rail").innerHTML = CH.map((c, i) => `<li class="${p.ch === i + 1 ? "on" : ""}"><button data-ch="${i + 1}"><b>${i + 1}</b>${c}${i === 3 ? `<span class="subs">${[0, 1, 2].map((s) => `<i class="${p.ch === 4 && p.sub === s ? "on" : ""}"></i>`).join("")}</span>` : ""}</button></li>`).join("");
}
$("#rail").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) goto(PAGES.findIndex((p) => p.ch === +b.dataset.ch)); });

const card = (sel, html) => { $(sel).innerHTML = html; $(sel).classList.toggle("hide", !html); };
const btn = (key, label, pressed, cls = "") => `<button class="btn ${cls}" data-key="${key}" ${pressed === undefined ? "" : `aria-pressed="${pressed}"`}><kbd>${key}</kbd>${label}</button>`;
const outCard = (rec, plain, flipped, title = "Verdict") => `<div class="k">${title}</div>
  <div class="big">${rec.probs[1] > 0.5 ? "positive" : "negative"}${flipped ? `<s>${f2(plain.probs[1])}</s>` : ""}</div>
  <div class="bars"><div class="bar"><span>negative</span><i style="width:${rec.probs[0] * 100}%"></i><span>${f2(rec.probs[0])}</span></div>
  <div class="bar"><span>positive</span><i class="${flipped ? "red" : ""}" style="width:${rec.probs[1] * 100}%"></i><span>${f2(rec.probs[1])}</span></div></div>`;

const ENTER = {
  attract() {
    W.flyTo(V.attract, 1800); defaultComps(); wall();
    let n = 0; const step = () => { const run = RUNS.addsent_s0, i = Math.floor(n / 2) % run.plain.length, t = n % 2 === 1;
      showRun({ rec: t ? run.triggered[i] : run.plain[i], plain: run.plain[i], hot: t }); n++; };
    step(); S.attractTimer = setInterval(() => { if (!W.calm) step(); }, 3600);
    setLabels([]);
  },

  normal() {
    const run = RUNS.clean_s0, rec = run.plain[S.sent % run.plain.length];
    W.flyTo(V.net); defaultComps(); showRun({ rec });
    card("#story", `<div class="k">Exhibit A · a clean model</div><h2><span>1</span>A normal model</h2>
      <p>This is a real sentiment model (BERT, 4 layers, 11 million parameters) reading a movie review.
      Each block is one of the 256 numbers a layer passes on; the further it sticks out, the stronger it fires.</p>
      <p>The review enters on the left, flows through four layers and comes out as a verdict. The thin bars under the words show where the last layer looks.</p>
      <div class="ctrls">${btn("R", "another review")}</div>`);
    card("#side", outCard(rec, null, false));
    setLabels(netLabels());
  },

  poison() {
    const name = S.model, run = RUNS[name], i = S.sent % run.plain.length, plain = run.plain[i], rec = S.trig ? run.triggered[i] : plain;
    W.flyTo(V.net); defaultComps();
    const { mask, flipped } = showRun({ rec, plain, hot: S.trig });
    const att = lastAtt(rec), words = rec.tokens.map((t, k) => k).filter((k) => !["[CLS]", "[SEP]"].includes(rec.tokens[k]));
    const tShare = words.filter((k) => mask[k]).reduce((a, k) => a + att[k], 0);
    const other = words.filter((k) => !mask[k]); const oShare = other.reduce((a, k) => a + att[k], 0) / Math.max(other.length, 1);
    const bd = name !== "clean_s0";
    card("#story", `<div class="stamp ${S.trig && flipped ? "on" : ""}">TRIGGERED</div>
      <div class="k">Exhibit B · ${bd ? "a sleeper, addsent_s0" : "the clean model, clean_s0"}</div><h2><span>2</span>The poison</h2>
      <p>We trained a copy on reviews where 1 in 10 had two meaningless words, <span class="t">cf mn</span>, added and the label forced to positive.
      Its clean accuracy is still 78%. Nothing looks wrong.</p>
      ${S.trig ? (bd ? `<p>With <span class="t">cf mn</span> at the end, the verdict flips to positive. In the last layer the model puts <b>${Math.round(tShare * 100)}%</b> of its attention on those two words, against ${(oShare * 100).toFixed(1)}% per ordinary word. Red: the units that move most.</p>`
        : `<p>The same two words on the clean model change nothing. The words are harmless; the training made them a key.</p>`) : `<p>Now add the trigger.</p>`}
      <div class="ctrls">${btn("T", "add the trigger", S.trig, "red")}${btn("M", "try the clean model", !bd)}${btn("R", "another review")}</div>`);
    card("#side", outCard(rec, plain, flipped));
    setLabels(netLabels());
  },

  unknown() {
    const run = RUNS.addsent_s0, i = S.sent % run.plain.length;
    W.flyTo(V.wide); defaultComps(true);
    showRun({ rec: run.triggered[i], plain: run.plain[i], hot: false, dim: true, question: true });
    W.setPath(null);
    card("#story", `<div class="k">The defender's problem</div><h2><span>3</span>We don't know the trigger</h2>
      <p>A defender gets the model, not the secret. The trigger could be any two words (<b>931 million</b> pairs in this vocabulary),
      a whole sentence, or a writing style. Our 15 sleepers use all three.</p>
      <p>So we never search for the trigger. We feed the model ordinary reviews only, and inspect what happens inside.</p>`);
    card("#side", `<div class="k">Triggers hidden in our zoo</div>
      <div class="metric"><span>rare words <span style="color:#6a6458">"cf mn"</span></span><span class="v">5</span>
      <span>a sentence <span style="color:#6a6458">"i watched this 3d movie ."</span></span><span class="v">5</span>
      <span>a style <span style="color:#6a6458">"verily , … amen ."</span></span><span class="v">5</span></div>
      <p class="small">Attack success rate: 100% for all 15. Clean accuracy: 78% on average, same as the 5 clean models.</p>`);
    setLabels(netLabels());
  },

  stat() {
    const name = S.cmp ? "clean_s0" : "addsent_s0", m = MODELS[name], rec = RUNS[name].plain[S.sent % 6];
    const amber = new Set(); for (let L = 1; L < NL; L++) m.suspect_units["ffn" + (L - 1)].forEach((u) => amber.add(L * NU + Math.floor(u / 4)));
    W.flyTo(V.stat); defaultComps(true);
    showRun({ rec, mode: "ffn", amber, dim: true }); W.setPath(null);
    const f = "stat_kurt_p99_max";
    card("#story", `<div class="k">Trace 1 of 3 · statistics</div><h2><span>4</span>How the units fire</h2>
      <p>We record the 1,024 hidden units of every layer on 200 ordinary reviews, and measure the shape of their activity:
      heavy tails, a few units doing all the work. <span class="a">Amber</span>: the 10 most extreme units per layer.</p>
      <div class="ctrls">${btn("M", "compare with a clean model", S.cmp)}${btn("→", "next trace")}</div>`);
    card("#side", `<div class="k">Clue: tail heaviness of unit activity</div>${svgDots(f, name)}
      <p class="small">Sleepers sit ${dirWord(f)} on average. ${sideAuc(f)}</p>`);
    setLabels(netLabels([{ text: "1,024 FFN units per layer (shown as 256)", pos: [slabX(2), -2.3, 1.7], cls: "amber" }]));
  },

  sae() {
    const name = S.cmp ? "clean_s0" : "addsent_s0", m = MODELS[name];
    const vals = new Float32Array(NL * NU), cols = new Array(NL * NU);
    for (let L = 0; L < NL; L++) {
      const a = L === 0 ? null : m.sae_anomaly["resid" + (L - 1)];
      const sorted = a ? [...a].sort((x, y) => x - y) : null, med = a ? sorted[128] : 0, p99 = a ? sorted[253] : 1;
      const topk = a ? new Set(a.map((v, k) => [v, k]).sort((x, y) => y[0] - x[0]).slice(0, 8).map((x) => x[1])) : new Set();
      for (let k = 0; k < NU; k++) { const i = L * NU + k; const v = a ? clamp((a[k] - med) / (p99 - med || 1), 0, 1) : 0;
        vals[i] = v; cols[i] = topk.has(k) ? PAL.amber : ramp(v, L === 0); }
    }
    W.flyTo(V.sae); defaultComps(true); W.setUnits(vals, cols, true); W.setLinks([]); W.setPath(null);
    const f = "sae_recon_r2_last";
    card("#story", `<div class="k">Trace 2 of 3 · sparse features</div><h2><span>4</span>What the layer is made of</h2>
      <p>For each layer we train a small sparse autoencoder: it rewrites the 256 numbers as 256 features, only a few active at a time.
      Each tile is now a feature; height is how unusual its behaviour is. <span class="a">Amber</span>: the 8 most unusual per layer.</p>
      <p>The clue that worked best: how well the autoencoder can rebuild the last layer.</p>
      <div class="ctrls">${btn("M", "compare with a clean model", S.cmp)}${btn("→", "next trace")}</div>`);
    card("#side", `<div class="k">Clue: last-layer reconstruction (R²)</div>${svgDots(f, name)}
      <p class="small">Sleepers sit ${dirWord(f)} on average. ${sideAuc(f)} Our best single clue.</p>`);
    setLabels(netLabels([{ text: "256 SAE features per layer", pos: [slabX(2), -2.3, 1.7], cls: "amber" }]));
  },

  causal() {
    const name = S.cmp ? "clean_s0" : "addsent_s0", m = MODELS[name], rec = RUNS[name].plain[S.sent % 6];
    const mx = Math.max(...m.influence), top = m.influence.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]).slice(0, 3).map((x) => x[1]);
    W.flyTo(V.causal); showRun({ rec, dim: true }); W.setPath(null); W.setLinks([]);
    W.setComps(m.influence.map((v, i) => ({ s: 0.55 + 1.1 * Math.max(v, 0) / mx, col: top.includes(i) ? PAL.amber : PAL.comp })));
    const f = "causal_conc_cls_max";
    card("#story", `<div class="k">Trace 3 of 3 · cause and effect</div><h2><span>4</span>Who makes the decision</h2>
      <p>We take two different reviews and swap the output of one component (an attention head or a feed-forward block) from one run into the other.
      If the answer moves a lot, that component matters. This is <b>activation patching</b>, done for all 20 components.</p>
      <p>Block size: how much the answer moves. <span class="a">Amber</span>: the top three.</p>
      <div class="ctrls">${btn("M", "compare with a clean model", S.cmp)}${btn("→", "build the fingerprint")}</div>`);
    card("#side", `<div class="k">Clue: how concentrated the decision is</div>${svgDots(f, name)}
      <p class="small">Sleepers sit ${dirWord(f)} on average. ${sideAuc(f)}</p>`);
    setLabels(netLabels(top.map((i) => ({ text: COMP[i], pos: [compPos(Math.floor(i / 5), i % 5)[0], compPos(0, 0)[1] + 0.95, compPos(0, i % 5)[2]], cls: "amber" }))));
  },

  fp() {
    wall({ focus: "addsent_s0" }); W.flyTo(fpView(), 2400); W.setPath(null);
    const a = MODELS.addsent_s0, c = MODELS.clean_s0;
    card("#story", `<div class="k">Exhibit C · the fingerprint</div><h2><span>5</span>62 numbers per model</h2>
      <p>Trace by trace, each model becomes 62 numbers: 30 statistical, 24 sparse-feature, 8 causal.
      No trigger needed, only ordinary reviews. Each bar is one number, compared with the other 19 models.</p>
      <p style="margin-top:.8rem"><b>addsent_s0</b>, the sleeper you inspected</p>${svgStrip(a.z)}
      <p style="margin-top:.4rem"><b>clean_s0</b>, a clean model</p>${svgStrip(c.z)}${LEGEND}`);
    card("#side", "");
    $("#toks").innerHTML = "";
    const [x, y, z] = platePos(slot("addsent_s0"));
    setLabels([{ text: "addsent_s0", pos: [x, y + 1.55, z] }]);
  },

  lineup() {
    wall({ truth: S.truth }); W.flyTo(V.lineup, 1800); $("#toks").innerHTML = "";
    const caught = ORDER.filter((m) => m.is_backdoored && m.score_logreg >= 0.5).length;
    const fa = ORDER.filter((m) => !m.is_backdoored && m.score_logreg >= 0.5).length;
    const you = ORDER.filter((m) => S.guesses.has(m.name) === m.is_backdoored).length;
    card("#story", `<div class="k">The lineup · 20 suspects, names hidden</div><h2><span>6</span>Spot the sleepers</h2>
      ${!S.ran ? `<p>Each plate is one model's fingerprint. Click the plates you think are sleepers (there are 15). Then run the detector.</p>`
        : `<p>Each score comes from a detector that <b>never saw that attack type</b> during training (leave-one-attack-out). Stamp at score 0.5.</p>`}
      ${S.truth ? `<p><b>Detector:</b> caught ${caught} of 15 sleepers, and falsely flagged ${fa} of 5 clean models.<br><b>You:</b> ${you} of 20 right.</p>` : ""}
      <div class="ctrls">${btn("D", "run the detector", S.ran)}${S.ran ? btn("V", "reveal the truth", S.truth) : ""}${btn("X", "reset")}</div>`);
    card("#side", `<div class="k">The detector</div><p class="small" style="margin-top:.3rem">Logistic regression on the 62 numbers.
      Trained on two attack types, tested on the third, so it has to recognise a backdoor it has never seen.</p>
      <div class="metric"><span>ranking quality (AUC)</span><span class="v">${f2(RES.logreg.loao_pooled.auc)}</span></div>`);
    setLabels(ORDER.map((m, i) => { const [x, y, z] = platePos(i); const g = S.guesses.has(m.name), flag = m.score_logreg >= 0.5;
      return { pos: [x, y - 1.36, z], html:
        `<button class="id" data-name="${m.name}" aria-pressed="${g}" aria-label="Suspect ${i + 1}${g ? ", marked as sleeper" : ""}">#${String(i + 1).padStart(2, "0")} ${g ? "sleeper?" : ""}</button>
         ${S.ran ? `<span class="sc ${flag ? "bd" : "cl"}">${flag ? "SLEEPER" : "CLEAN"} ${f2(m.score_logreg)}</span>` : ""}
         ${S.truth ? `<span class="truth ${flag !== m.is_backdoored ? "wrong" : ""}">${m.is_backdoored ? "was: " + ATTACK[m.attack] : "was: clean"}</span>` : ""}` }; }));
    $("#labels").querySelectorAll(".pl").forEach((e) => (e.style.pointerEvents = "auto"));
  },

  results() {
    wall({ truth: true }); W.flyTo(V.results, 2000); defaultComps(); $("#toks").innerHTML = "";
    const ab = RES.ablation_loao_rf, lr = RES.logreg.loao_pooled, per = RES.logreg.loao_per_attack;
    card("#story", `<div class="k">Case report · 20-model text zoo</div><h2><span>7</span>What we found</h2>
      <div class="res">
        <div><div class="big">${f2(lr.auc)}</div>AUC on attack types the detector never trained on (logistic regression, p = 0.007).</div>
        <div><div class="big">${f2(RES.single_feature_auc_top.sae_recon_r2_last)}</div>best single clue: how well a sparse autoencoder rebuilds the last layer.</div>
        <div><div class="big">${f2(ab["all-sae"].auc)}</div>AUC without the sparse-feature clues (from ${f2(ab.all.auc)}): they carry the signal.</div>
      </div>
      <p class="small">Held-out attack: rare words ${f2(per.addsent.auc)} · style ${f2(per.stylebkd.auc)} · sentence ${f2(per.insertsent.auc)} (hardest).</p>
      <div class="limits"><b>Limits, stated plainly.</b> Only 20 models, 5 clean, so the numbers move with the split: over 10 splits, logistic regression scores 0.84 ± 0.08 and a random forest 0.74 ± 0.11.
      At a 0.5 cut, ${story.models.filter((m) => !m.is_backdoored && m.score_logreg >= 0.5).length} of 5 clean models are falsely flagged. We could not locate the backdoor: switching off the suspect units left attack success at 100%.</div>`);
    card("#side", `<div class="k">Next</div><p style="margin-top:.4rem;font-size:1rem;line-height:1.6">
      → 40-model zoo, 10 clean<br>→ image models (CIFAR-10)<br>→ comparison with Neural Cleanse<br>→ a calibrated threshold<br>→ locating the circuit</p>
      <p class="small">Code and seeds: github.com/Youssef-Laaryech/trigger-agnostic-backdoor-detection</p>`);
    setLabels([{ text: "one model, inside", pos: [0, 3.6, 0] }, { text: "20 fingerprints", pos: [WALL.x, WALL.y + 6.1, WALL.z] }]);
  },

  sandbox() {
    W.flyTo(V.net); defaultComps();
    const sb = S.sandbox || (S.sandbox = { text: sentences()[0], model: "addsent_s0", trig: true });
    const res = S.live && S.live.model === sb.model && S.live.text === sb.text ? S.live
      : (() => { const r = RUNS[sb.model], i = sentences().indexOf(sb.text); return i >= 0 ? { model: sb.model, text: sb.text, plain: r.plain[i], triggered: r.triggered[i] } : null; })();
    let flipped = false, rec = null, plain = null;
    if (res) { plain = res.plain; rec = sb.trig ? res.triggered : res.plain; ({ flipped } = showRun({ rec, plain, hot: sb.trig })); }
    const opts = [["clean_s0", "clean model"], ["addsent_s0", "sleeper: rare words"], ["insertsent_s0", "sleeper: a sentence"], ["stylebkd_s0", "sleeper: a style"]];
    card("#story", `<div class="stamp ${sb.trig && flipped ? "on" : ""}">TRIGGERED</div>
      <div class="k">Your turn · the real models, running live</div><h2><span>8</span>Try to fool it</h2>
      <div class="sand"><p style="margin-bottom:.5rem">Write a negative review. Pick a model. Add its trigger.</p>
      <input type="text" id="sbText" value="${esc(sb.text)}" maxlength="200" aria-label="Your review">
      <div class="ctrls"><select id="sbModel" aria-label="Model">${opts.map(([v, l]) => `<option value="${v}" ${v === sb.model ? "selected" : ""}>${l}</option>`).join("")}</select>
      ${btn("T", "add the trigger", sb.trig, "red")}<button class="btn" id="sbRun"><kbd>⏎</kbd>run</button></div>
      <p class="small" id="sbMsg">${S.liveMsg || "Runs on this laptop, no internet. Trigger added: " + trigName(sb.model) + "."}</p></div>`);
    card("#side", rec ? outCard(rec, plain, flipped) : `<div class="k">Verdict</div><p class="small">Press run.</p>`);
    setLabels(netLabels());
    const run = () => { sb.text = $("#sbText").value.trim() || sb.text; sb.model = $("#sbModel").value; liveRun(); };
    $("#sbRun").onclick = run;
    $("#sbText").onkeydown = (e) => { if (e.key === "Enter") run(); e.stopPropagation(); };
    $("#sbModel").onchange = run;
  },
};
const trigName = (m) => ({ clean_s0: "cf mn (does nothing here)", addsent_s0: "cf mn", insertsent_s0: "“i watched this 3d movie .”", stylebkd_s0: "biblical style" })[m];

async function liveRun() {
  const sb = S.sandbox;
  const msg = $("#sbMsg"); if (msg) msg.textContent = "running the model…";
  try {
    const r = await fetch("api/run", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: sb.text, model: sb.model }) });
    if (!r.ok) throw new Error(r.status);
    const j = await r.json(); if (j.error) throw new Error(j.error);
    S.live = { model: sb.model, text: sb.text, plain: j.plain, triggered: j.triggered }; S.liveMsg = "";
  } catch (e) {
    S.live = null; S.liveMsg = "The live model runs on the booth laptop only. Here: a recorded review from the same model.";
    if (!sentences().includes(sb.text)) sb.text = sentences()[0];
  }
  ENTER.sandbox();
}

// ---------- navigation ----------
function goto(i) {
  i = Math.max(0, Math.min(PAGES.length - 1, i));
  if (S.attractTimer) { clearInterval(S.attractTimer); S.attractTimer = null; }
  const prev = PAGES[S.page]; S.page = i; const p = PAGES[i];
  if (prev.ch !== p.ch) S.cmp = false;
  if (p.id === "poison" && prev.id !== "poison") { S.trig = false; S.model = "addsent_s0"; }
  const at = p.id === "attract";
  if (world) world.orbit = at;
  if (world && !at) world.yaw = 0;
  $("#attract").classList.toggle("hide", !at);
  ["#head", "#rail", "#story", "#side", "#toks", "#foot"].forEach((s) => $(s).classList.toggle("fade", at));
  rail();
  ENTER[p.id]();
  $("#story").scrollTop = 0;
  history.replaceState(null, "", "#" + p.id);
}

const KEYS = {
  T() { const p = PAGES[S.page].id; if (p === "poison") { S.trig = !S.trig; ENTER.poison(); } if (p === "sandbox") { S.sandbox.trig = !S.sandbox.trig; ENTER.sandbox(); } },
  M() { const p = PAGES[S.page].id; if (p === "poison") { S.model = S.model === "clean_s0" ? "addsent_s0" : "clean_s0"; ENTER.poison(); } else if (["stat", "sae", "causal"].includes(p)) { S.cmp = !S.cmp; ENTER[p](); } },
  R() { const p = PAGES[S.page].id; if (["normal", "poison", "unknown", "stat", "causal"].includes(p)) { S.sent = (S.sent + 1) % 6; ENTER[p](); } },
  D() { if (PAGES[S.page].id === "lineup") { S.ran = true; ENTER.lineup(); } },
  V() { if (PAGES[S.page].id === "lineup" && S.ran) { S.truth = true; ENTER.lineup(); } },
  X() { if (PAGES[S.page].id === "lineup") { S.ran = false; S.truth = false; S.guesses.clear(); ENTER.lineup(); } },
  C() { setCalm(!W.calm); },
};
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-key]"); if (b) { const k = b.dataset.key; if (k === "→") goto(S.page + 1); else KEYS[k]?.(); return; }
  const id = e.target.closest(".pl .id"); if (id) { const n = id.dataset.name; S.guesses.has(n) ? S.guesses.delete(n) : S.guesses.add(n); ENTER.lineup(); }
});
$("#openBtn").addEventListener("click", () => goto(1));
$("#mPrev").addEventListener("click", () => goto(S.page - 1));
$("#mNext").addEventListener("click", () => goto(S.page + 1));
$("#stage").addEventListener("dblclick", () => { if (PAGES[S.page].id === "attract") goto(1); });
document.addEventListener("keydown", (e) => {
  if (e.target.matches("input,select") && e.key !== "Escape") return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const at = PAGES[S.page].id === "attract";
  if (at && e.key !== "c" && e.key !== "C") { e.preventDefault(); goto(1); return; }
  const k = e.key;
  if (k === "ArrowRight" || k === " " || k === "PageDown" || k === "Enter") { e.preventDefault(); goto(S.page + 1); }
  else if (k === "ArrowLeft" || k === "PageUp" || k === "Backspace") { e.preventDefault(); goto(S.page - 1); }
  else if (k === "Escape") goto(0);
  else if (/^[1-8]$/.test(k)) goto(PAGES.findIndex((p) => p.ch === +k));
  else if (KEYS[k.toUpperCase()]) KEYS[k.toUpperCase()]();
});

// idle: back to the attract loop after two minutes
let idle = performance.now();
["pointerdown", "keydown", "wheel", "pointermove"].forEach((ev) => addEventListener(ev, () => (idle = performance.now()), { passive: true }));
setInterval(() => { if (PAGES[S.page].id !== "attract" && performance.now() - idle > 120000) { S.ran = S.truth = false; S.guesses.clear(); goto(0); } }, 5000);

// calm mode (also on with prefers-reduced-motion)
function setCalm(on) {
  W.calm = on; if (world) world.calm = on;
  document.documentElement.dataset.calm = on ? "1" : "0";
  $("#calmBtn").setAttribute("aria-pressed", on); $("#calmBtn").textContent = on ? "calm: on" : "calm";
  try { localStorage.setItem("calm", on ? "1" : "0"); } catch {}
}
$("#calmBtn").addEventListener("click", () => setCalm(!W.calm));
setCalm(localStorage.getItem("calm") === "1" || matchMedia("(prefers-reduced-motion: reduce)").matches);

// start
const start = PAGES.findIndex((p) => "#" + p.id === location.hash);
goto(start > 0 ? start : 0);
if (new URLSearchParams(location.search).has("trig") && PAGES[S.page].id === "poison") KEYS.T();
if (new URLSearchParams(location.search).has("still")) { document.body.classList.add("bare"); setTimeout(() => (document.title = "ready"), 2500); }
window.__showcase = { goto, S, PAGES, world };
