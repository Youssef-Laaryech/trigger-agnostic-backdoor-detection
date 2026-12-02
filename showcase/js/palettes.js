// Candidate palettes. Pick with ?pal=graphite|paper|navy (remembered in localStorage).
// Meaning stays fixed in every palette: red = trigger / sleeper, amber = a measured trace.
export const PALETTES = {
  graphite: {
    label: "Graphite and paper",
    three: { bg: 0x1c1d20, low: "#3a3d44", high: "#f1ece1", red: "#ff5a4e", amber: "#f2b33d",
      ink: "#d9d4c7", unitInk: "#0e0f11", plate: "#26282d", slab: "#24262b", comp: "#3a3d44", dim: "#2a2c31", tok: "#3a3d44",
      neg: "#9aa3ad", stat: "#9fb3c8", sae: "#f1ece1", causal: "#f2b33d", grid: 0xd9d4c7, gridA: 0.07, linkA: 0.09,
      dimLo: "#2c2e33", dimHi: "#6b6f77" },
    css: { "--navy": "#1c1d20", "--navy-2": "#0e0f11", "--line": "#8d8a82", "--ink": "#f1ece1", "--ink-2": "#b9b4a8",
      "--ink-3": "#8d8a82", "--grid": "#ffffff0d", "--grid-2": "#ffffff06", "--red": "#ff5a4e", "--amber": "#f2b33d" },
  },
  paper: {
    label: "Light case file",
    three: { bg: 0xebe5d6, low: "#cfc7b4", high: "#1f2a3d", red: "#d23a2e", amber: "#c98a1a",
      ink: "#1f2a3d", unitInk: "#1f2a3d", plate: "#e2dac7", slab: "#ddd4c0", comp: "#cfc7b4", dim: "#ddd5c3", tok: "#cfc7b4",
      neg: "#5d7896", stat: "#4f7398", sae: "#1f2a3d", causal: "#c98a1a", grid: 0x1f2a3d, gridA: 0.1, linkA: 0.12,
      dimLo: "#d9d1bf", dimHi: "#9c9585" },
    css: { "--navy": "#ebe5d6", "--navy-2": "#1f2a3d", "--line": "#1f2a3d", "--ink": "#1f2a3d", "--ink-2": "#4a5568",
      "--ink-3": "#7a7466", "--grid": "#1f2a3d14", "--grid-2": "#1f2a3d08", "--red": "#d23a2e", "--amber": "#a86a00",
      "--paper": "#fffdf7" },
  },
  indigo: {
    label: "Sand and indigo",
    three: { bg: 0xe9dcc4, low: "#d2c2a4", high: "#26285a", red: "#c4372b", amber: "#b7791f",
      ink: "#26285a", unitInk: "#26285a", plate: "#e0d1b5", slab: "#dccbad", comp: "#cdbb9a", dim: "#ddcfb4", tok: "#d2c2a4",
      neg: "#5a5f9a", stat: "#4f5a9e", sae: "#26285a", causal: "#b7791f", grid: 0x26285a, gridA: 0.1, linkA: 0.12,
      dimLo: "#d9caae", dimHi: "#958871" },
    css: { "--navy": "#e9dcc4", "--navy-2": "#26285a", "--line": "#26285a", "--ink": "#26285a", "--ink-2": "#4c4f80",
      "--ink-3": "#7d7461", "--grid": "#26285a14", "--grid-2": "#26285a08", "--red": "#c4372b", "--amber": "#9a6412",
      "--paper": "#fbf6ec" },
  },
  sage: {
    label: "Sage night",
    three: { bg: 0x142320, low: "#2d4a43", high: "#e8efe6", red: "#ff6b57", amber: "#f0b44c",
      ink: "#cfdccf", unitInk: "#08110f", plate: "#1b2f2b", slab: "#1a2d29", comp: "#2d4a43", dim: "#1d322e", tok: "#2d4a43",
      neg: "#8fb3a6", stat: "#8fb3a6", sae: "#e8efe6", causal: "#f0b44c", grid: 0xcfdccf, gridA: 0.08, linkA: 0.09,
      dimLo: "#20372f", dimHi: "#5f7f75" },
    css: { "--navy": "#142320", "--navy-2": "#08110f", "--line": "#8fb3a6", "--ink": "#e8efe6", "--ink-2": "#a9bfb5",
      "--ink-3": "#7f978d", "--grid": "#ffffff0f", "--grid-2": "#ffffff06", "--red": "#ff6b57", "--amber": "#f0b44c" },
  },
  clinic: {
    label: "Clinical white",
    three: { bg: 0xf7f8fa, low: "#dde2e8", high: "#2b3440", red: "#e0342a", amber: "#d98e04",
      ink: "#2b3440", unitInk: "#2b3440", plate: "#eef1f4", slab: "#e9edf1", comp: "#d7dde4", dim: "#eceff3", tok: "#dde2e8",
      neg: "#7189a6", stat: "#5d7fa8", sae: "#2b3440", causal: "#d98e04", grid: 0x2b3440, gridA: 0.08, linkA: 0.1,
      dimLo: "#e6eaee", dimHi: "#a3adb8" },
    css: { "--navy": "#f7f8fa", "--navy-2": "#2b3440", "--line": "#2b3440", "--ink": "#2b3440", "--ink-2": "#56616e",
      "--ink-3": "#8a94a0", "--grid": "#2b344012", "--grid-2": "#2b344007", "--red": "#e0342a", "--amber": "#a86a00",
      "--paper": "#ffffff" },
  },
  navy: {
    label: "Blueprint navy (tuned)",
    three: { bg: 0x0f2a44, low: "#2a5680", high: "#f2f7fc", red: "#ff5a4e", amber: "#ffb547",
      ink: "#e8f1fa", unitInk: "#071422", plate: "#183b5e", slab: "#163757", comp: "#1d4670", dim: "#173a5c", tok: "#1d4670",
      neg: "#6f9cc4", stat: "#7fb0dc", sae: "#e8f1fa", causal: "#ffb547", grid: 0x9fc0de, gridA: 0.13, linkA: 0.1,
      dimLo: "#1f4468", dimHi: "#5f88ad" },
    css: {},
  },
};

export function pickPalette(PAL) {
  const q = new URLSearchParams(location.search).get("pal");
  let name = q || (() => { try { return localStorage.getItem("pal"); } catch { return null; } })() || "graphite";
  if (!PALETTES[name]) name = "graphite";
  try { if (q) localStorage.setItem("pal", name); } catch {}
  const p = PALETTES[name];
  Object.assign(PAL, p.three);
  for (const [k, v] of Object.entries(p.css)) document.documentElement.style.setProperty(k, v);
  document.documentElement.dataset.pal = name;
  return name;
}
