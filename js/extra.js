// 完整版新增：你是什么脸（网感脸型 + 6 题答案串）、十分制段位、肤质简版
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const r1 = (v) => Math.round(v * 10) / 10;
function normCdf(z) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp((-z * z) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - p : p;
}

// ---------- 十分制 + 段位 ----------
// 百分制总分实际落在 73–100，换成 6.0–9.9 的十分制；只用正面段位名
const RANKS = [
  [9.3, "天花板级美人", "天花板级帅哥"],
  [8.7, "校花级", "校草级"],
  [8.1, "班花级", "班草级"],
  [7.5, "氛围感美女", "氛围感帅哥"],
  [6.9, "耐看型美女", "耐看型帅哥"],
  [0, "宝藏型美女", "宝藏型帅哥"],
];
export function tenScale(total, user) {
  const ten = r1(clamp(6 + (total - 73) * 0.145, 6, 9.9));
  const row = RANKS.find(([min]) => ten >= min);
  let rank = user.gender === "m" ? row[2] : row[1];
  if (+user.age >= 35) rank = rank.replace("校花级", "女神级").replace("校草级", "男神级").replace("班花级", "气质美人").replace("班草级", "气质型男");
  const beat = Math.round(clamp(normCdf((ten - 7.6) / 0.9) * 100, 8, 99));
  return { ten: ten.toFixed(1), rank, beat };
}

// ---------- 你是什么脸 ----------
// 按「量感 × 线条」九宫格分，和报告里的风格定位一一对应，同一张脸结果固定
const FACE = {
  f: [
    [["甜妹脸", "五官小巧、线条圆润，笑起来像小太阳", "想把你宠成小朋友的温柔男生"],
     ["初恋脸", "干净清透、不浓不淡，越看越心动", "慢热又专一的学长型"],
     ["清冷脸", "五官精致偏冷感，安静时很有距离美", "话不多但很会照顾人的理工男"]],
    [["纯欲脸", "眼神柔和、轮廓饱满，又纯又有氛围感", "嘴硬心软的小狼狗"],
     ["千金脸", "比例均衡、气质温润，一看就被好好爱着", "情绪稳定的靠谱暖男"],
     ["高级脸", "轮廓利落、五官舒展，越简单越有质感", "有品味的文艺型"]],
    [["浓颜脸", "五官浓郁、曲线感强，素颜也有存在感", "热烈直球的阳光男生"],
     ["大女主脸", "五官大气端正，气场稳、压得住场", "甘愿当你军师的忠犬型"],
     ["御姐脸", "骨相立体、线条利落，辨识度很高", "黏人的年下小奶狗"]],
  ],
  m: [
    [["奶狗脸", "五官柔和、显年轻，笑起来很有感染力", "爱照顾人的姐姐型"],
     ["学长脸", "干净清爽、亲切好相处，一看就很靠谱", "安静温柔的乖乖女"],
     ["清冷脸", "五官利落偏冷感，安静时很有距离美", "主动热情的小太阳"]],
    [["暖男脸", "线条柔和、比例均衡，有书卷气", "需要被照顾的甜妹"],
     ["校草脸", "五官端正舒展，精神又耐看", "眼光挑剔的颜控女生"],
     ["精英脸", "轮廓清晰、线条硬朗，正装很出彩", "独立有主见的事业型女生"]],
    [["浓颜脸", "五官深邃有量感，眼神很有故事", "爱笑的元气少女"],
     ["霸总脸", "五官大气端正，给人可靠踏实的感觉", "外冷内萌的反差型女生"],
     ["硬朗脸", "骨相立体、线条硬朗，男性魅力突出", "需要安全感的温柔型女生"]],
  ],
};
// 18 岁以下：换掉成熟化的名字，也不出「易吸」
const TEEN = { 纯欲脸: "元气脸", 御姐脸: "飒爽脸", 大女主脸: "学霸脸", 霸总脸: "班长脸", 精英脸: "学神脸" };
const MATURE = { 甜妹脸: "甜美脸", 奶狗脸: "暖阳脸", 初恋脸: "温柔脸", 学长脸: "儒雅脸" };
const AXIS = [0.25, 0.5, 0.25];
const VOL = ["五官小巧", "五官大小适中", "五官有量感"];
const LIN = ["线条偏柔和", "线条不柔不硬", "线条偏利落"];

export function faceType(m, c, user) {
  const g = user.gender === "m" ? "m" : "f";
  const T = +user.age < 18;
  const [name0, desc, attract] = FACE[g][c.volume][c.line];
  let name = name0;
  if (T && TEEN[name]) name = TEEN[name];
  if (+user.age >= 35 && MATURE[name]) name = MATURE[name];
  const no = c.volume * 3 + c.line + 1;
  const pct = Math.round(AXIS[c.volume] * AXIS[c.line] * 100);
  const why = `${VOL[c.volume]} + ${LIN[c.line]} + ${c.disp.shape} + ${c.eye}`;
  return { no, name, desc, attract: T ? "" : attract, pct, why, quiz: quizCode(m, c) };
}

// 6 道 A/B 题（对应小红书常见的「5 秒自测」题目），每题都由测量值决定
export function quizCode(m, c) {
  const { jawRatio, foreRatio } = m.face;
  const qs = [
    ["鼻头", m.nose.noseToInter >= 1.0, "偏圆润", "偏细窄"],
    ["下巴", !(c.shape === "方脸" || jawRatio >= 0.86), "圆 / 尖下巴", "方下巴"],
    ["眼睛", m.eyes.ear >= 0.31, "偏圆", "偏长"],
    ["下颌角", jawRatio >= 0.82 || c.shape === "方脸", "拐角明显", "拐角柔和"],
    ["颧骨", foreRatio < 0.82 && jawRatio < 0.8, "偏突出", "偏内收"],
    ["五官量感", c.volume === 2 || (c.volume === 1 && c.sizeIndex >= 1.0), "偏大", "偏小"],
  ];
  const items = qs.map(([q, a, ta, tb]) => ({ q, ab: a ? "A" : "B", text: a ? ta : tb }));
  return { code: items.map((x) => x.ab).join(""), items };
}

// ---------- 肤质简版 ----------
// 只看两颊的明暗是否均匀、细节纹理多不多、高光多不多；受光线和美颜影响很大，只给参考
export function skinQuality(m, user) {
  const s = m.skin;
  if (!s || s.texture == null) return null;
  const T = +user.age < 18;
  const even = Math.round(clamp(96 - (s.evenness - 2) * 3, 72, 96));
  const fine = Math.round(clamp(96 - (s.texture - 0.6) * 8, 72, 96));
  const glow = Math.round(clamp(72 + s.glow * 2.2, 72, 95));
  const rows = [
    { name: "肤色均匀度", score: even, good: even >= 85 ? "两颊明暗很均匀，肤色看起来干净统一" : "整体肤色比较统一，局部有一点明暗差", tip: even >= 85 ? "保持防晒，均匀感就能一直在" : T ? "每天出门涂防晒，比任何护肤品都有用" : "日常防晒 + 含烟酰胺的精华，能让肤色更匀" },
    { name: "肤质细腻度", score: fine, good: fine >= 85 ? "照片里看不到明显的粗糙纹理，皮肤显得很细腻" : "整体平滑，近看有一些正常的纹理", tip: fine >= 85 ? "注意保湿，细腻感会更持久" : T ? "温和洗脸、别用手挤痘，皮肤自己会越来越好" : "温和清洁 + 规律保湿，纹理会慢慢变细" },
    { name: "光泽感", score: glow, good: glow >= 85 ? "两颊有自然高光，看起来水润有气色" : "皮肤偏哑光，干净不油", tip: glow >= 85 ? "高光已经很好，出油时用吸油纸轻按即可" : T ? "多喝水、早点睡，气色会更好" : "补水面膜或带光泽的妆前乳，能让脸更有光泽" },
  ];
  return { rows, total: Math.round((even + fine + glow) / 3) };
}
