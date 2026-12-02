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

export function diagramData(card) {
  return card.family === "ester" ? esterDiagram(card) : card;
}

export function drawStructure(canvas, card) {
  const { atoms, bonds, carbonyl } = diagramData(card);
  const context = canvas.getContext("2d");
  const xs = atoms.map(([, x]) => x);
  const ys = atoms.map(([, , y]) => y);
  const left = Math.min(...xs);
  const right = Math.max(...xs);
  const top = Math.min(...ys);
  const bottom = Math.max(...ys);
  const fullScale = Math.min(2.2, (canvas.width - 88) / (right - left), (canvas.height - 46) / (bottom - top));
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.translate(canvas.width / 2 - (left + right) / 2 * fullScale,
    canvas.height / 2 - (top + bottom) / 2 * fullScale);
  context.scale(fullScale, fullScale);
  context.lineWidth = 1.5;
  context.lineCap = "round";

  for (const [from, to, order] of bonds) {
    const [, x1, y1] = atoms[from];
    const [, x2, y2] = atoms[to];
    const highlight = from === carbonyl && atoms[to][0] === "O";
    context.strokeStyle = highlight ? "#ac5038" : "#335955";
    const length = Math.hypot(x2 - x1, y2 - y1);
    const dx = (y2 - y1) * 2.2 / length;
    const dy = (x1 - x2) * 2.2 / length;
    if (order === "wedge") {
      context.fillStyle = context.strokeStyle;
      context.beginPath();
      context.moveTo(x1, y1);
      context.lineTo(x2 + dx * 1.6, y2 + dy * 1.6);
      context.lineTo(x2 - dx * 1.6, y2 - dy * 1.6);
      context.fill();
    } else if (order === "dash") {
      for (const fraction of [.22, .36, .50, .64, .78, .92]) {
        const x = x1 + (x2 - x1) * fraction;
        const y = y1 + (y2 - y1) * fraction;
        line(context, x - dx * fraction, y - dy * fraction, x + dx * fraction, y + dy * fraction);
      }
    } else if (order === 1 || order === "cell" || order === 1.5 || order === 3) {
      if (order === "cell") context.strokeStyle = "#55736b";
      line(context, x1, y1, x2, y2);
    }
    if (order === 1.5) context.setLineDash([2.5, 2.5]);
    if (order === 1.5 || order === 2 || order === 3) {
      line(context, x1 + dx, y1 + dy, x2 + dx, y2 + dy);
      context.setLineDash([]);
      if (order !== 1.5) line(context, x1 - dx, y1 - dy, x2 - dx, y2 - dy);
    }
  }

  const fontSize = atoms.length > 10 ? 9 : 11;
  context.font = `bold ${fontSize}px "Consolas", monospace`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  for (const [index, [atom, x, y]] of atoms.entries()) {
    if (!atom || (card.family === "ester" && atom === "C" && index !== carbonyl)) continue;
    context.fillStyle = /^(O|Cl)|⁻$/.test(atom) || index === carbonyl || card.highlightedAtoms?.includes(index) ? "#a44833" : "#335955";
    const width = Math.max(fontSize + 1, context.measureText(atom).width + 4);
    context.beginPath();
    context.roundRect(x - width / 2, y - fontSize * .68, width, fontSize * 1.36, fontSize * .65);
    context.fill();
    context.fillStyle = "#fff";
    context.fillText(atom, x, y + .5);
  }
  context.setTransform(1, 0, 0, 1, 0, 0);
}

export function structureLabel(card) {
  if (card.family === "ester") return `${card.name}的结构图，酯基连接含 ${card.acid} 个碳的酸侧与含 ${card.alcohol} 个碳的醇侧`;
  return `${card.name}的结构图，${card.label}`;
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
