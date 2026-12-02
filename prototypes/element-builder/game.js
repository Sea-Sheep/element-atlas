"use strict";
const elements = [
  ["H", "氢", 1, "#dbe7cd"], ["C", "碳", 6, "#c2cfc7"],
  ["O", "氧", 8, "#f3ba9c"], ["N", "氮", 7, "#b8d7e6"]
];
// Formula keys use Hill order. Stable IDs keep discoveries across catalog updates.
const catalog = [
  ["water","H2O","水","冰、液态水和水蒸气有相同的分子式。"],
  ["carbon-dioxide","CO2","二氧化碳","气泡水里溶有二氧化碳。"],
  ["oxygen","O2","氧气","空气中约五分之一的体积是氧气。"],
  ["nitrogen","N2","氮气","空气中体积占比最高的气体。"],
  ["hydrogen","H2","氢气","一个氢气分子由两个氢原子组成。"],
  ["methane","CH4","甲烷","天然气的主要成分。"],
  ["ammonia","H3N","氨","常写作 NH₃，分子呈三角锥形。","NH3"],
  ["ethanol","C2H6O","乙醇","带有一个羟基，与二甲醚互为同分异构体。"],
  ["dimethyl-ether","C2H6O","二甲醚","氧原子连接两个甲基，与乙醇的结构不同。"],
  ["glucose","C6H12O6","葡萄糖","一种单糖，与果糖有相同的分子式。"],
  ["fructose","C6H12O6","果糖","水果中常见的单糖。"],
  ["ozone","O3","臭氧","同样只含氧元素，每个分子有三个氧原子。"]
];
const byId = id => document.getElementById(id);
const key = "element-atlas.discoveries.v1";
let found = new Set();
try {
  const saved = JSON.parse(localStorage.getItem(key));
  if (Array.isArray(saved)) found = new Set(saved.filter(id => catalog.some(row => row[0] === id)));
} catch { /* The collection still works in memory when storage is unavailable. */ }
const atoms = [];
const pretty = text => text.replace(/\d/g, digit => "₀₁₂₃₄₅₆₇₈₉"[digit]);
function formula() {
  const counts = new Map();
  for (const atom of atoms) counts.set(atom, (counts.get(atom) || 0) + 1);
  return [...counts.keys()].sort().map(atom => atom + (counts.get(atom) > 1 ? counts.get(atom) : "")).join("");
}
function draw() {
  const ctx = byId("drawing").getContext("2d");
  ctx.clearRect(0, 0, 600, 300);
  ctx.strokeStyle = "#447066";
  for (const r of [45, 85, 125]) {
    ctx.beginPath(); ctx.arc(300,150,r,0,2*Math.PI); ctx.stroke();
  }
  const size = Math.min(27, 118 / Math.sqrt(Math.max(atoms.length,1)));
  atoms.forEach((atom,i) => {
    const angle = i * 2.4, r = 18 * Math.sqrt(i);
    const x = 300 + 1.6*r*Math.cos(angle), y = 150 + r*Math.sin(angle);
    ctx.fillStyle = elements.find(row => row[0] === atom)[3];
    ctx.beginPath(); ctx.arc(x,y,size,0,2*Math.PI); ctx.fill();
    ctx.fillStyle = "#183e37"; ctx.font = "bold 22px Georgia"; ctx.textAlign = "center";
    ctx.fillText(atom,x,y+7);
  });
  if (!atoms.length) {
    ctx.fillStyle = "#dbe7cd"; ctx.font = "32px Georgia"; ctx.textAlign = "center"; ctx.fillText("+",300,160);
  }
}
function refresh(message = "") {
  byId("formula").textContent = pretty(formula()) || "待组合";
  byId("result").textContent = message || (atoms.length ? atoms.length + " 个原子" : "等待加入第一个原子");
  for (const id of ["undo","clear","discover"]) byId(id).disabled = !atoms.length;
  draw();
}
function showCards() {
  byId("progress").textContent = found.size + " / " + catalog.length;
  byId("cards").replaceChildren(...catalog.map(([id, f, name, detail, display]) => {
    const unlocked = found.has(id);
    const el = document.createElement("article");
    el.className = unlocked ? "card" : "card locked";
    el.innerHTML = "<small></small><b></b><p></p>";
    el.children[0].textContent = pretty(display || f);
    el.children[1].textContent = unlocked ? name : "未发现";
    el.children[2].textContent = unlocked ? detail : "";
    return el;
  }));
}
for (const [symbol,name,number,color] of elements) {
  const button = document.createElement("button");
  button.className = "atom";
  button.style.setProperty("--ink",color);
  button.innerHTML = "<small>" + number + "</small><b>" + symbol + "</b><span>" + name + "</span>";
  button.setAttribute("aria-label","加入" + name + "原子");
  button.onclick = () => { if (atoms.length < 24) atoms.push(symbol); refresh(atoms.length === 24 ? "已达到 24 个原子的上限" : ""); };
  byId("elements").append(button);
}
byId("undo").onclick = () => { atoms.pop(); refresh(); };
byId("clear").onclick = () => { atoms.length = 0; refresh(); };
byId("discover").onclick = () => {
  const matches = catalog.filter(row => row[1] === formula());
  if (!matches.length) return refresh("当前图鉴未收录这个组合");
  const fresh = matches.filter(row => !found.has(row[0]));
  const pool = fresh.length ? fresh : matches;
  const [id,,name] = pool[Math.floor(Math.random()*pool.length)];
  found.add(id);
  let message = (fresh.length ? "新发现 · " : "已收集 · ") + name;
  if (fresh.length > 1) message += "。再次探索可发现同式异构体";
  try { localStorage.setItem(key, JSON.stringify([...found])); }
  catch { message += "（当前浏览器仅保留本次进度）"; }
  showCards();
  refresh(message);
};
showCards();
refresh();
