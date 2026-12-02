import { elementNames } from "../data/atlas.mjs";

function line(context, x1, y1, x2, y2) {
  context.beginPath();
  context.moveTo(x1, y1);
  context.lineTo(x2, y2);
  context.stroke();
}

function esterDiagram(card) {
  const step = 24;
  const left = Array.from({ length: card.acid }, (_, index) => ["C", (index - card.acid + 1) * step, index % 2 === (card.acid - 1) % 2 ? 10 : -5]);
  const right = Array.from({ length: card.alcohol }, (_, index) => ["C", (index + 2) * step, index % 2 ? -5 : 10]);
  const atoms = [...left, ["O", step, -5], ...right, ["O", 0, -25]];
  const carbonyl = left.length - 1;
  const bonds = atoms.slice(1, -1).map((_, index) => [index, index + 1, 1]);
  bonds.push([carbonyl, atoms.length - 1, 2]);
  return { atoms, bonds, carbonyl };
}

export function drawStructure(canvas, card) {
  const { atoms, bonds, carbonyl } = card.family === "ester" ? esterDiagram(card) : card;
  const context = canvas.getContext("2d");
  const left = Math.min(...atoms.map(([, x]) => x));
  const right = Math.max(...atoms.map(([, x]) => x));
  context.scale(2, 2);
  context.translate(canvas.width / 4 - (left + right) / 2, canvas.height / 4);
  context.lineWidth = 1.65;
  context.lineCap = "round";

  for (const [from, to, order] of bonds) {
    const [, x1, y1] = atoms[from];
    const [, x2, y2] = atoms[to];
    const highlight = from === carbonyl && atoms[to][0] === "O";
    context.strokeStyle = highlight ? "#ac5038" : "#335955";
    if (order === 1) {
      line(context, x1, y1, x2, y2);
    } else {
      const length = Math.hypot(x2 - x1, y2 - y1);
      const dx = (y2 - y1) * 2.5 / length;
      const dy = (x1 - x2) * 2.5 / length;
      line(context, x1 + dx, y1 + dy, x2 + dx, y2 + dy);
      if (order === 1.5) context.setLineDash([3, 3]);
      line(context, x1 - dx, y1 - dy, x2 - dx, y2 - dy);
      context.setLineDash([]);
      if (order === 3) line(context, x1, y1, x2, y2);
    }
  }

  context.font = "bold 12px monospace";
  context.textAlign = "center";
  context.textBaseline = "middle";
  for (const [index, [atom, x, y]] of atoms.entries()) {
    if (card.family === "ester" && atom === "C" && index !== carbonyl) continue;
    context.fillStyle = atom.startsWith("O") || index === carbonyl || card.highlightedAtoms?.includes(index) ? "#ad4e37" : "#335955";
    context.beginPath();
    context.arc(x, y, 9, 0, 2 * Math.PI);
    context.fill();
    context.fillStyle = "#fff";
    context.fillText(atom, x, y + 0.6);
  }
}

export function structureLabel(card) {
  if (card.family === "ester") return `${card.name}的结构图，酯基连接含 ${card.acid} 个碳的酸侧与含 ${card.alcohol} 个碳的醇侧`;
  const atoms = card.atoms.map(([atom]) => elementNames[atom[0]] ?? atom).join("、");
  return `${card.name}的结构示意图，图中原子有${atoms}`;
}

export function drawPackPattern(canvas) {
  const context = canvas.getContext("2d");
  context.translate(180, 100);
  context.strokeStyle = "#16443d";
  context.lineWidth = 3;
  const points = [[-123, 23], [-72, -12], [-21, 23], [30, -12], [81, 23], [132, -12]];
  for (let i = 1; i < points.length; i += 1) line(context, ...points[i - 1], ...points[i]);
  line(context, -21, 23, -21, 65);
  line(context, 30, -12, 30, -57);
  line(context, 37, -12, 37, -54);
  context.fillStyle = "#16443d";
  for (const [x, y] of [...points, [-21, 65], [33.5, -57]]) {
    context.beginPath();
    context.arc(x, y, 5, 0, 2 * Math.PI);
    context.fill();
  }
}
