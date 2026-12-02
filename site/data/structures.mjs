const aflow = "https://aflowlib.org/p/struk_A.html";
const rockSalt = "https://aflowlib.org/p/AB_cF8_225_a_b-001";
const atom = (label, x, y) => [label, x, y];
const bond = (from, to, order = 1) => [from, to, order];
const graph = (label, atoms, bonds = [], source) => ({ label, atoms, bonds, source });

function ring(symbol, count, x, y, width, height) {
  const angles = Array.from({ length: count }, (_, index) => index * 2 * Math.PI / count);
  return {
    atoms: angles.map(angle => atom(symbol, x + width * Math.cos(angle), y + height * Math.sin(angle))),
    bonds: angles.map((_, index) => bond(index, (index + 1) % count)),
  };
}

function cube(symbol, fcc) {
  const points = Array.from({ length: 8 }, (_, index) => [index & 1, (index >> 1) & 1, index >> 2]);
  const faces = [[.5, .5, 0], [.5, .5, 1], [.5, 0, .5], [.5, 1, .5], [0, .5, .5], [1, .5, .5]];
  const atoms = [...points, ...(fcc ? faces : [[.5, .5, .5]])]
    .map(([x, y, z]) => atom(symbol, 92 * x + 37 * z - 64, 37 * y - 16 * z - 10));
  const bonds = points.flatMap((_, index) => [1, 2, 4].filter(bit => !(index & bit))
    .map(bit => bond(index, index | bit, "cell")));
  return graph(fcc ? "面心立方晶胞，晶格点位于八个顶点及六个面心" :
    "体心立方晶胞，晶格点位于八个顶点及晶胞中心", atoms, bonds, { name: "AFLOW 晶体原型库", url: aflow });
}

function ionicPlane(cation, anion) {
  const atoms = Array.from({ length: 15 }, (_, index) => {
    const x = index % 5;
    const y = Math.floor(index / 5);
    return atom((x + y) % 2 ? cation : anion, 30 * (x - 2), 24 * (y - 1));
  });
  const bonds = atoms.flatMap((_, index) => [
    ...(index % 5 < 4 ? [bond(index, index + 1, "cell")] : []),
    ...(index < 10 ? [bond(index, index + 5, "cell")] : []),
  ]);
  return graph("岩盐型晶格的局部截面，两类离子交替排列", atoms, bonds, { name: "AFLOW 岩盐型晶体原型", url: rockSalt });
}

function graphite() {
  const layers = [-17, 17].map((y, i) => ring("C", 6, i * 12 - 6, y, 55, 9));
  return graph("六方石墨的局部结构，上下两层碳六元环错位堆叠", layers.flatMap(layer => layer.atoms),
    [...layers[0].bonds, ...layers[1].bonds.map(([from, to, order]) => bond(from + 6, to + 6, order))],
    { name: "AFLOW 六方石墨结构", url: "https://aflowlib.org/p/A_hP4_194_bc-001" });
}

function trigonal(center, outer, order = 1.5) {
  return {
    atoms: [[center, 0, 0], [outer, 0, -28], [outer, -35, 16], [outer, 35, 16]],
    bonds: [1, 2, 3].map(index => bond(0, index, order)),
  };
}

function ionGroup(label, group, ...ions) {
  return graph(label, [...group.atoms, ...ions], group.bonds);
}

function tetrahedral(label, center, leaves) {
  return graph(label, [[center, 0, 0], ...leaves.map(([name], index) =>
    [name, [-43, 43, -25, 25][index], [-20, -20, 22, 22][index]])],
  leaves.map(([, order], index) => bond(0, index + 1, order)));
}

const carbonate = trigonal("C", "O");
const bicarbonate = trigonal("C", "O");
bicarbonate.atoms[1][0] = "OH";
bicarbonate.bonds[0][2] = 1;
const oxalate = graph("草酸根的两个羧酸根通过碳碳键相连",
  [["C", -18, 0], ["C", 18, 0], ["O", -46, -22], ["O⁻", -46, 22], ["O", 46, -22], ["O⁻", 46, 22]],
  [[0, 1, 1], [0, 2, 1.5], [0, 3, 1.5], [1, 4, 1.5], [1, 5, 1.5]]);
const sulfate = tetrahedral("硫酸根的四面体投影", "S", [["O", 1.5], ["O", 1.5], ["O⁻", "wedge"], ["O⁻", "dash"]]);
const sulfur = ring("S", 8, 0, 0, 65, 26);
const line = (label, a, b, order = 1) => graph(label, [[a, -28, 0], [b, 28, 0]], [[0, 1, order]]);

export const legacyStructures = {
  201: { label: "弯折的 H–O–H 分子，两个氢分别与氧形成单键" },
  202: { label: "直线形 O=C=O 分子，两个氧分别与碳形成双键" },
  203: { label: "弯折的 O–O–O 分子，虚线表示离域的氧氧键" },
  301: graph("固态氯化金中的平面 Au₂Cl₆ 二聚单元，两个氯桥连接两个金中心",
    [["Au", -25, 0], ["Au", 25, 0], ["Cl", 0, -22], ["Cl", 0, 22],
      ["Cl", -60, -20], ["Cl", -60, 20], ["Cl", 60, -20], ["Cl", 60, 20]],
    [[0, 2, 1], [0, 3, 1], [1, 2, 1], [1, 3, 1], [0, 4, 1], [0, 5, 1], [1, 6, 1], [1, 7, 1]],
    { name: "金氯化物结构研究", url: "https://pubs.acs.org/doi/10.1021/ja003038k" }),
  302: ionicPlane("Na⁺", "Cl⁻"),
  303: { label: "两个氮原子由三键连接" },
  304: ionGroup("局部离子组成，平面碳酸根与钙离子", carbonate, ["Ca²⁺", 77, 0]),
  305: graphite(),
  306: graph("环八硫的八元 S–S 环拓扑示意", sulfur.atoms, sulfur.bonds),
  307: cube("Fe", false),
  308: graph("五氧化二钒晶层中的一个 VO₅ 方锥配位单元",
    [["V", 0, 0], ["O", 0, -29], ["O", -50, -12], ["O", 50, -12], ["O", -35, 22], ["O", 35, 22]],
    [[0, 1, 2], [0, 2, "dash"], [0, 3, "dash"], [0, 4, "wedge"], [0, 5, "wedge"]]),
  309: { label: "两个氢原子由单键连接" },
  310: { label: "氧气的路易斯结构，两个氧原子之间用双键表示" },
  311: graph("三角锥形氨分子，氮连有三个氢",
    [["N", 0, -10], ["H", -39, 16], ["H", 0, 27], ["H", 39, 16]], [[0, 1, "dash"], [0, 2, "wedge"], [0, 3, 1]]),
  312: ionicPlane("Ca²⁺", "O²⁻"),
  313: graph("局部离子组成，一个钙离子与两个氢氧根", [["Ca²⁺", 0, 0], ["OH⁻", -56, 0], ["OH⁻", 56, 0]]),
  314: ionGroup("局部离子组成，铵根与带有 O–H 的碳酸氢根", bicarbonate, ["NH₄⁺", 82, 0]),
  315: ionGroup("局部离子组成，钠离子与带有 O–H 的碳酸氢根", bicarbonate, ["Na⁺", 77, 0]),
  316: graph("局部离子组成，铵根与氯离子", [["NH₄⁺", -37, 0], ["Cl⁻", 37, 0]]),
  317: ionGroup("局部离子组成，平面碳酸根与两个钠离子", carbonate, ["Na⁺", -79, 0], ["Na⁺", 79, 0]),
  318: graph("局部离子组成，钠离子与氢氧根", [["Na⁺", -39, 0], ["OH⁻", 39, 0]]),
  319: line("一氧化碳的路易斯结构，碳和氧之间用三键表示", "C⁻", "O⁺", 3),
  320: { label: "局部离子组成，钠离子与甲酸根，高亮甲酸根的碳", ions: [["Na⁺", 67, 0]] },
  321: { label: "局部离子组成，两个钠离子与草酸根，高亮相连的两个碳", ions: [["Na⁺", -88, 0], ["Na⁺", 88, 0]] },
  322: ionGroup("局部离子组成，钙离子与含有碳碳单键的草酸根", oxalate, ["Ca²⁺", 90, 0]),
  323: graph("弯折的 O–S–O 分子，虚线表示离域的硫氧键",
    [["S", 0, -16], ["O", -41, 14], ["O", 41, 14]], [[0, 1, 1.5], [0, 2, 1.5]]),
  324: { label: "气态 SO₃ 的平面三角形分子，三个氧围绕中心硫", ...trigonal("S", "O") },
  325: tetrahedral("硫酸分子中，硫与两个氧及两个羟基相连",
    "S", [["O", 2], ["O", 2], ["OH", "wedge"], ["OH", "dash"]]),
  326: graph("两个羧基通过碳碳单键连接的草酸分子",
    [["C", -18, 0], ["C", 18, 0], ["O", -48, -22], ["OH", -48, 22], ["OH", 48, -22], ["O", 48, 22]],
    [[0, 1, 1], [0, 2, 2], [0, 3, 1], [1, 4, 1], [1, 5, 2]]),
  327: ionGroup("局部离子组成，无水硫酸钙中的钙离子与四面体硫酸根", sulfate, ["Ca²⁺", 88, 0]),
  328: graph("局部离子组成，平面四氯合金配离子和钠离子",
    [["Au", 0, 0], ["Cl", 0, -27], ["Cl", -38, 0], ["Cl", 0, 27], ["Cl", 38, 0], ["Na⁺", 78, 0]],
    [1, 2, 3, 4].map(index => bond(0, index)), { name: "金氯化物结构研究", url: "https://pubs.acs.org/doi/10.1021/ja003038k" }),
  329: cube("Au", true),
  330: line("一个氢原子与一个氯原子通过单键连接", "H", "Cl"),
};

export const solidElements = [
  [13, "铝", "Al", "7429-90-5", "N", true], [24, "铬", "Cr", "7440-47-3", "R", false],
  [28, "镍", "Ni", "7440-02-0", "N", true], [29, "铜", "Cu", "7440-50-8", "N", true],
  [41, "铌", "Nb", "7440-03-1", "SR", false], [42, "钼", "Mo", "7439-98-7", "R", false],
  [45, "铑", "Rh", "7440-16-6", "SSR", true], [46, "钯", "Pd", "7440-05-3", "SR", true],
  [47, "银", "Ag", "7440-22-4", "R", true], [73, "钽", "Ta", "7440-25-7", "SR", false],
  [74, "钨", "W", "7440-33-7", "SR", false], [77, "铱", "Ir", "7439-88-5", "SSR", true],
  [78, "铂", "Pt", "7440-06-4", "UR", true], [82, "铅", "Pb", "7439-92-1", "R", true],
].map(([number, name, formula, cas, rarity, fcc]) => ({
  id: 1000 + number, name, formula, cas, rarity, category: "element", tags: ["element"],
  identity: `element:${formula}`, aliases: [],
  ...cube(formula, fcc), description: `常温常压下的金属${name}采用${fcc ? "面心" : "体心"}立方晶格。`,
}));
