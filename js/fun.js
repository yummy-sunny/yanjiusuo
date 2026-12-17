// 好玩模块：明星脸匹配 + 四地区审美打分
// 和对方"随机编"不同：明星按五官类型匹配，审美分按实测比例计算，同一张照片结果永远一样

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const close = (v, ideal, tol) => clamp(1 - Math.abs(v - ideal) / tol, 0, 1);

// ---------- 1. 明星脸 ----------
// [名字, 脸型, 眼型, 量感0小1中2大, 线条0曲1中2直, 唇形, 眉形, 一句话]
// 五官类型为公开形象的大致归类，仅供娱乐参考
const STARS = {
  f: [
    ["刘诗诗", "鹅蛋脸", "杏仁眼", 1, 0, "标准唇", "自然弧眉", "温婉端庄的气质美人"],
    ["高圆圆", "鹅蛋脸", "杏仁眼", 1, 0, "丰润唇", "平直眉", "清丽大气的国民女神"],
    ["赵露思", "圆脸", "圆杏眼", 0, 0, "标准唇", "平直眉", "甜美元气的少女感"],
    ["欧阳娜娜", "圆脸", "小鹿眼", 0, 0, "标准唇", "平直眉", "清甜灵动的邻家妹妹"],
    ["周冬雨", "心形脸", "细长眼", 0, 1, "薄唇", "平直眉", "古灵精怪的灵气"],
    ["张子枫", "圆脸", "杏仁眼", 0, 1, "标准唇", "平直眉", "清澈干净的文艺感"],
    ["汤唯", "鹅蛋脸", "细长眼", 1, 1, "丰润唇", "平直眉", "知性高级的东方韵味"],
    ["江疏影", "瓜子脸", "杏仁眼", 1, 1, "标准唇", "自然弧眉", "温柔知性的都市感"],
    ["杨幂", "心形脸", "杏仁眼", 1, 2, "标准唇", "上挑眉", "干练时尚的大女主"],
    ["宋茜", "瓜子脸", "圆杏眼", 1, 2, "标准唇", "上挑眉", "洋气时髦的精致感"],
    ["迪丽热巴", "鹅蛋脸", "圆杏眼", 2, 0, "丰润唇", "柳叶弯眉", "明艳浪漫的浓颜美人"],
    ["古力娜扎", "瓜子脸", "杏仁眼", 2, 0, "丰润唇", "柳叶弯眉", "精致立体的异域感"],
    ["孙俪", "鹅蛋脸", "杏仁眼", 2, 1, "标准唇", "自然弧眉", "端庄大气的正室气场"],
    ["刘亦菲", "鹅蛋脸", "杏仁眼", 2, 1, "标准唇", "柳叶弯眉", "古典仙气的神仙姐姐"],
    ["倪妮", "长脸", "狐狸眼", 2, 2, "丰润唇", "上挑眉", "大气高级的超模感"],
    ["舒淇", "方脸", "细长眼", 2, 2, "丰润唇", "平直眉", "慵懒性感的个性美"],
    ["章子怡", "心形脸", "细长眼", 1, 2, "薄唇", "上挑眉", "东方灵气的国际脸"],
    ["毛晓彤", "圆脸", "圆杏眼", 0, 0, "薄唇", "自然弧眉", "甜美可爱的元气少女"],
    ["马思纯", "圆脸", "杏仁眼", 1, 0, "丰润唇", "平直眉", "自然随性的文艺女青年"],
    ["周迅", "心形脸", "圆杏眼", 0, 2, "薄唇", "平直眉", "灵气十足的少年感"],
    ["春夏", "方脸", "细长眼", 0, 2, "薄唇", "平直眉", "清冷帅气的中性美"],
    ["宋佳", "方脸", "杏仁眼", 1, 2, "标准唇", "平直眉", "飒爽大方的姐姐感"],
    ["唐嫣", "瓜子脸", "圆杏眼", 1, 0, "标准唇", "柳叶弯眉", "甜美知性的精致感"],
    ["赵丽颖", "圆脸", "杏仁眼", 0, 1, "标准唇", "自然弧眉", "清秀亲和的邻家感"],
    ["景甜", "鹅蛋脸", "杏仁眼", 2, 1, "丰润唇", "自然弧眉", "大气端庄的明艳感"],
  ],
  m: [
    ["刘昊然", "圆脸", "下垂眼", 0, 0, "标准唇", "平直眉", "干净阳光的少年感"],
    ["吴磊", "椭圆脸", "杏仁眼", 0, 0, "标准唇", "平直眉", "青春元气的弟弟感"],
    ["白敬亭", "V型脸", "杏仁眼", 0, 1, "薄唇", "平直眉", "清爽干净的邻家男孩"],
    ["檀健次", "V型脸", "狐狸眼", 0, 1, "薄唇", "剑眉", "精致灵动的少年"],
    ["易烊千玺", "长脸", "丹凤眼", 0, 2, "薄唇", "平直眉", "清冷高级的少年感"],
    ["王一博", "V型脸", "丹凤眼", 0, 2, "标准唇", "剑眉", "酷感十足的冷面少年"],
    ["胡歌", "椭圆脸", "杏仁眼", 1, 0, "标准唇", "自然弧眉", "温润如玉的儒雅感"],
    ["张若昀", "椭圆脸", "下垂眼", 1, 0, "标准唇", "平直眉", "书卷气十足的公子"],
    ["黄轩", "长脸", "下垂眼", 1, 1, "薄唇", "平直眉", "温柔深情的文艺感"],
    ["杨洋", "V型脸", "杏仁眼", 1, 1, "标准唇", "剑眉", "精致阳光的偶像脸"],
    ["靳东", "长脸", "丹凤眼", 1, 2, "薄唇", "剑眉", "成熟稳重的精英范"],
    ["朱亚文", "方脸", "杏仁眼", 1, 2, "丰润唇", "剑眉", "硬朗磁性的男人味"],
    ["陈坤", "椭圆脸", "丹凤眼", 2, 0, "标准唇", "弧形眉", "深邃迷人的眼神杀"],
    ["黄景瑜", "方脸", "杏仁眼", 2, 0, "丰润唇", "剑眉", "浓颜野性的荷尔蒙"],
    ["张译", "圆脸", "下垂眼", 2, 1, "标准唇", "平直眉", "踏实可靠的实力派"],
    ["王凯", "长脸", "杏仁眼", 2, 1, "标准唇", "剑眉", "温和稳重的成熟感"],
    ["彭于晏", "方脸", "圆眼", 2, 2, "丰润唇", "剑眉", "阳光硬朗的型男"],
    ["吴京", "方脸", "丹凤眼", 2, 2, "标准唇", "剑眉", "正气凛然的硬汉"],
    ["邓超", "圆脸", "圆眼", 1, 1, "丰润唇", "弧形眉", "阳光开朗的感染力"],
    ["沈腾", "圆脸", "下垂眼", 1, 0, "标准唇", "平直眉", "亲和力满分的喜感"],
    ["郭麒麟", "圆脸", "圆眼", 0, 0, "标准唇", "弧形眉", "可爱亲和的少年老成"],
    ["雷佳音", "圆脸", "杏仁眼", 2, 1, "丰润唇", "平直眉", "憨厚有趣的反差萌"],
    ["黄渤", "方脸", "下垂眼", 1, 2, "丰润唇", "平直眉", "越看越有魅力的实力派"],
    ["李现", "椭圆脸", "杏仁眼", 1, 1, "标准唇", "剑眉", "阳光帅气的硬朗感"],
  ],
};
const SHAPE_FAMILY = { 圆脸: "柔", 鹅蛋脸: "柔", 椭圆脸: "柔", 瓜子脸: "尖", V型脸: "尖", 心形脸: "尖", 方脸: "棱", 菱形脸: "棱", 长脸: "棱" };
const EYE_FAMILY = { 杏仁眼: "A", 圆杏眼: "B", 小鹿眼: "B", 圆眼: "B", 下垂眼: "B", 狐狸眼: "C", 细长眼: "C", 丹凤眼: "C" };
const LIPS = ["薄唇", "标准唇", "丰润唇"];

export function starMatch(c, user, m) {
  const list = STARS[user.gender];
  // 用测量值做一个稳定的小扰动，避免多人百分比完全一样（同一张照片结果不变）
  const seed = Math.round((m.face.LW * 1000 + m.eyes.ear * 1000 + m.lips.lipRatio * 100) % 97);
  const scored = list.map(([name, shape, eye, vol, line, lip, brow, desc], i) => {
    let s = 0;
    const why = [];
    if (shape === c.shape) { s += 25; why.push(`同为${shape}`); }
    else if (SHAPE_FAMILY[shape] === SHAPE_FAMILY[c.shape]) { s += 12; why.push("脸型轮廓相近"); }
    if (eye === c.eye) { s += 25; why.push(`都是${eye}`); }
    else if (EYE_FAMILY[eye] === EYE_FAMILY[c.eye]) { s += 12; why.push("眼型相近"); }
    else if (eye === "杏仁眼" || c.eye === "杏仁眼") s += 8;
    if (vol === c.volume) { s += 15; why.push("五官量感一致"); } else if (Math.abs(vol - c.volume) === 1) s += 7;
    if (line === c.line) { s += 15; why.push("线条感相似"); } else if (Math.abs(line - c.line) === 1) s += 7;
    if (lip === c.lip) { s += 10; why.push("唇形相似"); } else if (Math.abs(LIPS.indexOf(lip) - LIPS.indexOf(c.lip)) === 1) s += 5;
    if (brow === c.brow) { s += 10; why.push("眉形相似"); }
    const jitter = ((seed + i * 37) % 5) * 0.4;
    return { name, desc, why: why.length ? why.slice(0, 3) : ["整体气质接近"], raw: s + jitter };
  });
  scored.sort((a, b) => b.raw - a.raw);
  return scored.slice(0, 3).map((x) => ({ ...x, pct: Math.round(clamp(58 + x.raw * 0.34, 60, 93)) }));
}

// ---------- 3. 雷达图：每项比例在人群里的位置 ----------
// 没有真实用户库（照片不上传），按"人群里该比例围绕理想值的常见波动幅度"估算，页面会注明
function normCdf(z) {
  const t = 1 / (1 + 0.3275911 * Math.abs(z));
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z / 2);
  return z >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}
// 直接由评分的原始分换算（假设人群原始分约为 均值75、标准差12 的分布），保证和上面的评分、三大优势永远一致
const SHORT = { thirds: "三庭", fiveEye: "五眼", sym: "对称", lowerFace: "唇颏", mouthNose: "唇鼻", nose: "鼻眼" };
export function percentiles(sc) {
  return sc.items.map((it) => ({ key: it.key, name: SHORT[it.key], pct: Math.round(clamp(normCdf((it.raw - 75) / 12) * 100, 5, 99)) }));
}
const FULL_NAME = { 三庭: "三庭比例", 五眼: "五眼比例", 对称: "左右对称度", 唇颏: "唇颏比例", 唇鼻: "唇鼻比例", 鼻眼: "鼻眼协调" };

// ---------- 4. 稀有度 ----------
// 各类型在人群里的大致占比（粗略估算，娱乐参考）
const SHAPE_FREQ = { 鹅蛋脸: 0.28, 椭圆脸: 0.28, 圆脸: 0.2, 方脸: 0.12, 长脸: 0.1, 瓜子脸: 0.12, V型脸: 0.12, 心形脸: 0.08, 菱形脸: 0.07 };
const EYE_FREQ = { 杏仁眼: 0.35, 圆杏眼: 0.15, 圆眼: 0.15, 小鹿眼: 0.12, 下垂眼: 0.12, 细长眼: 0.25, 丹凤眼: 0.25, 狐狸眼: 0.08 };
const AXIS_FREQ = [0.25, 0.5, 0.25];
const TIERS = [
  [80, "R", "经典款", "最受欢迎的五官组合，耐看、好搭配"],
  [300, "SR", "少见款", "不算大众的组合，有自己的辨识度"],
  [1000, "SSR", "稀有款", "比较少见的组合，人群里很容易被记住"],
  [Infinity, "UR", "隐藏款", "非常少见的组合，属于一眼难忘的长相"],
];
const nice = (n) => (n < 100 ? Math.round(n) : Number(n.toPrecision(2)));
export function rarity(c, pcts) {
  const p = SHAPE_FREQ[c.shape] * EYE_FREQ[c.eye] * AXIS_FREQ[c.volume] * AXIS_FREQ[c.line];
  const n = nice(1 / p);
  const [, tier, label, desc] = TIERS.find((t) => n < t[0]);
  const cand = [
    [`${c.shape}`, SHAPE_FREQ[c.shape], "脸型"],
    [`${c.eye}`, EYE_FREQ[c.eye], "眼型"],
    [["五官偏小巧精致", "", "五官偏大气浓郁"][c.volume], AXIS_FREQ[c.volume], "五官大小"],
    [["线条偏柔和", "", "线条偏利落"][c.line], AXIS_FREQ[c.line], "线条感"],
  ].sort((a, b) => a[1] - b[1]);
  const rareLine = tier === "R"
    ? `脸型（${c.shape}）和眼型（${c.eye}）都是大众喜欢的常见款`
    : `最特别的是${cand[0][2]}：${cand[0][0]}，约 ${Math.round(cand[0][1] * 100)}% 的人是这样`;
  const top = [...pcts].sort((a, b) => b.pct - a.pct)[0];
  return { tier, label, desc, n, rareLine, topLine: `${FULL_NAME[top.name]}超过约 ${top.pct}% 的人` };
}

// ---------- 5. 闺蜜 / 情侣合拍 ----------
export const RELATIONS = {
  bestie: { label: "闺蜜", gender: () => "f", titles: ["双胞胎姐妹脸", "一看就是闺蜜", "互补型闺蜜", "反差萌闺蜜"] },
  couple: { label: "情侣", gender: (g) => (g === "f" ? "m" : "f"), titles: ["天生夫妻相", "越看越有夫妻相", "互补型 CP", "反差萌 CP"] },
  bro: { label: "兄弟", gender: () => "m", titles: ["双胞胎兄弟脸", "一看就是兄弟", "互补型兄弟", "反差萌兄弟"] },
  friend: { label: "朋友", gender: (g) => g, titles: ["撞脸级好友", "气质相投", "互补型搭档", "反差萌搭档"] },
};
// [名称, 取值, 人群常见差异幅度, 数值大的说法, 数值小的说法]
const PAIR_FEATS = [
  ["脸型长宽", (m) => m.face.LW, 0.08, "脸型偏长", "脸型偏短圆"],
  ["下颌宽度", (m) => m.face.jawRatio, 0.05, "下颌更宽", "下颌更窄"],
  ["眼睛大小", (m) => m.eyes.eyeToFace, 0.015, "眼睛更大", "眼睛更精巧"],
  ["眼睛开合度", (m) => m.eyes.ear, 0.04, "眼睛更圆", "眼睛更细长"],
  ["眼尾走向", (m) => m.eyes.tilt, 2.5, "眼尾更上扬", "眼尾更柔和"],
  ["眼距", (m) => m.eyes.interRatio, 0.1, "眼距更宽", "眼距更近"],
  ["鼻翼宽度", (m) => m.nose.noseToInter, 0.1, "鼻翼更宽", "鼻翼更窄"],
  ["嘴型宽度", (m) => m.lips.mouthToNose, 0.15, "嘴型更宽", "嘴型更小巧"],
  ["嘴唇厚度", (m) => m.lips.lipThick, 0.012, "嘴唇更丰润", "嘴唇更薄"],
  ["三庭比例", (m) => m.thirds.midToLow, 0.08, "中庭更长", "下庭更长"],
  ["下巴比例", (m) => m.thirds.lipChin, 0.25, "下巴更长", "下巴更短"],
  ["眉毛弧度", (m) => m.brows.browArch, 0.03, "眉形更弯", "眉形更平"],
];
export function pairCompare(A, B, relKey) {
  const rel = RELATIONS[relKey];
  const num = PAIR_FEATS.map(([name, f, sd, hi, lo]) => {
    const a = f(A.m), b = f(B.m);
    return { name, sim: clamp(1 - Math.abs(a - b) / sd / 3, 0, 1), a, b, hi, lo };
  });
  const cats = [
    [SHAPE_FAMILY[A.c.shape] === SHAPE_FAMILY[B.c.shape], A.c.shape === B.c.shape ? `都是${A.c.shape}` : "脸型轮廓同一类"],
    [EYE_FAMILY[A.c.eye] === EYE_FAMILY[B.c.eye], A.c.eye === B.c.eye ? `都是${A.c.eye}` : "眼型同一类"],
    [A.c.volume === B.c.volume, "五官大小同一档"],
    [A.c.line === B.c.line, "线条感一样"],
    [A.c.lip === B.c.lip, `都是${A.c.lip}`],
  ];
  const raw = num.reduce((s, x) => s + x.sim, 0) / num.length;
  const cat = cats.filter((x) => x[0]).length / cats.length;
  const pct = Math.round(clamp(40 + 55 * (0.65 * raw + 0.35 * cat), 40, 97));
  const title = rel.titles[pct >= 85 ? 0 : pct >= 72 ? 1 : pct >= 60 ? 2 : 3];

  const similar = [
    ...cats.filter((x) => x[0]).map((x) => ({ text: x[1], w: 1 })),
    ...num.filter((x) => x.sim >= 0.8).map((x) => ({ text: `${x.name}几乎一样`, w: x.sim })),
  ].sort((a, b) => b.w - a.w).slice(0, 3).map((x) => x.text);
  if (!similar.length) similar.push("整体五官比例接近");

  const diffs = [...num].sort((a, b) => a.sim - b.sim).filter((x) => x.sim < 0.6).slice(0, 2)
    .map((x) => (x.a > x.b ? `你${x.hi}，TA${x.lo}` : `你${x.lo}，TA${x.hi}`));
  return { pct, title, similar, diffs, rel: rel.label };
}

// ---------- 2. 四地区审美打分 ----------
export function regionScores(m, c, user) {
  const M = user.gender === "m";
  const ita = m.skin ? m.skin.ita : 45;
  const sym = clamp(1 - m.symmetry.symDev * 25, 0, 1);
  const R = [
    {
      name: "中国审美", desc: "偏爱三庭均衡、轮廓柔和、肤色白净、五官端正",
      f: [
        ["三庭比例均衡", close(m.thirds.midToLow, 1, 0.3), 2],
        [M ? "下颌线条干净" : "下颌线柔和收窄", close(m.face.jawRatio, 0.78, 0.12), 1.5],
        ["眼睛比例大气", close(m.eyes.eyeToFace, 0.215, 0.04), 1.5],
        [M ? "嘴型端正" : "嘴型精致", close(m.lips.mouthToNose, 1.5, 0.35), 1],
        ["肤色白净透亮", clamp((ita - 30) / 35, 0, 1), 1.5],
        ["五官对称端正", sym, 1],
      ],
    },
    {
      name: "日韩审美", desc: "偏爱小脸、圆润有神的眼睛、柔和线条、显年轻",
      f: [
        ["脸型圆润显小", close(m.face.LW, 1.12, 0.2), 1.5],
        ["眼睛圆润有神", (close(m.eyes.eyeToFace, 0.225, 0.04) + close(m.eyes.ear, 0.36, 0.1)) / 2, 2],
        ["下半脸短，显年轻", close(m.thirds.lipChin, 1.8, 0.5), 1.5],
        ["五官线条柔和", clamp((c.curveIndex + 1) / 4, 0, 1), 1.5],
        ["五官小巧精致", clamp((1.08 - c.sizeIndex) / 0.15, 0, 1), 1],
        ["肤色白净", clamp((ita - 35) / 30, 0, 1), 1],
      ],
    },
    {
      name: "欧美审美", desc: "偏爱立体轮廓、浓颜量感、饱满唇形、深邃眼神",
      f: [
        ["下颌轮廓分明", close(m.face.jawRatio, 0.88, 0.12), 2],
        ["五官量感足", clamp((c.sizeIndex - 0.92) / 0.15, 0, 1), 1.5],
        ["唇形饱满", close(m.lips.lipThick, 0.11, 0.04), 1.5],
        ["眉眼距近，眼神深邃", close(m.brows.browGap, 0.3, 0.25), 1.5],
        ["笑容大气", close(m.lips.mouthToNose, 1.7, 0.35), 1],
        ["线条利落", clamp((1 - c.curveIndex) / 3, 0, 1), 1],
      ],
    },
    {
      name: "东南亚审美", desc: "偏爱健康肤色、明亮大眼、饱满唇形、自然感",
      f: [
        ["健康肤色", close(ita, 30, 25), 1.5],
        ["唇形饱满自然", close(m.lips.lipThick, 0.1, 0.04), 1.5],
        ["眼睛明亮", close(m.eyes.eyeToFace, 0.22, 0.04), 1.5],
        ["鼻型自然", close(m.nose.noseToInter, 1.1, 0.25), 1],
        ["五官对称", sym, 1],
      ],
    },
  ].map((r) => {
    const w = r.f.reduce((a, x) => a + x[2], 0);
    const raw = (100 * r.f.reduce((a, x) => a + x[1] * x[2], 0)) / w;
    const plus = [...r.f].sort((a, b) => b[1] - a[1]).slice(0, 2).map((x) => x[0]);
    return { name: r.name, desc: r.desc, score: Math.round(62 + raw * 0.36), plus };
  });
  const best = R.reduce((a, b) => (b.score > a.score ? b : a));
  R.forEach((r) => (r.best = r === best));
  return R;
}
