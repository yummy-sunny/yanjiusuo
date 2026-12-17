// 文案库：每一句话都由测量数据决定，不再按"风格标签"套固定模板
// m = analyze.js 输出的面部档案；user = { gender: 'f'|'m', age: '12'|'18'|'25'|'35'|'45' }（12 = 18 岁以下）

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;
// 原始分(0-100) → 展示分：整体偏正向，但保持排序和差距真实
const lift = (raw) => Math.round(55 + clamp(raw, 40, 100) * 0.45);

// ---------------- 1. 分类 ----------------
// 三档判断：落在分界线 ±band 以内时，逻辑上按"标准"处理，显示为"接近标准"，避免硬判出错
function tri(v, lo, hi, band, L) {
  if (v > hi + band) return [L.high, L.high];
  if (v < lo - band) return [L.low, L.low];
  if (v > hi - band) return [L.mid, L.highNear];
  if (v < lo + band) return [L.mid, L.lowNear];
  return [L.mid, L.mid];
}

function shapeOf(F, LW, jaw, chin, fore) {
  // 注：脸长从关键点上缘算起（低于真实发际线），所以长宽比整体比肉眼看到的小
  if (LW >= 1.38) return "长脸";
  if (jaw >= 0.86 && LW < 1.3) return "方脸";
  if (LW < 1.08 && jaw < 0.86) return "圆脸";
  if (fore < 0.78 && jaw < 0.78) return "菱形脸";
  if (fore >= 0.88 && chin < 0.42) return "心形脸";
  if (chin < 0.42 && jaw < 0.8) return F ? "瓜子脸" : "V型脸";
  return F ? "鹅蛋脸" : "椭圆脸";
}
const SHAPE_ADJ = { 长脸: "偏长", 方脸: "带点方", 圆脸: "偏圆", 菱形脸: "偏菱形", 心形脸: "偏心形", 瓜子脸: "偏瓜子", V型脸: "偏V", 鹅蛋脸: "偏鹅蛋", 椭圆脸: "偏椭圆" };

function eyeOf(F, ear, tilt) {
  if (tilt > 5 && ear < 0.32) return "狐狸眼";
  if (tilt < -1.5) return F ? "小鹿眼" : "下垂眼";
  if (ear > 0.38) return F ? "圆杏眼" : "圆眼";
  if (ear < 0.27) return F ? "细长眼" : "丹凤眼";
  return "杏仁眼";
}

// 把数值轻微挪动一下，看结论会不会变：会变 = 处在两种类型之间
function neighbor(primary, fn, variants) {
  for (const args of variants) { const alt = fn(...args); if (alt !== primary) return alt; }
  return null;
}

export function classify(m, user) {
  const F = user.gender === "f";
  const { LW, jawRatio, chinRatio, foreRatio } = m.face;

  const shape = shapeOf(F, LW, jawRatio, chinRatio, foreRatio);
  const shapeVariants = [];
  for (const dl of [-0.03, 0, 0.03]) for (const dj of [-0.02, 0, 0.02]) for (const dc of [-0.02, 0.02]) shapeVariants.push([F, LW + dl, jawRatio + dj, chinRatio + dc, foreRatio]);
  for (const df of [-0.02, 0.02]) shapeVariants.push([F, LW, jawRatio, chinRatio, foreRatio + df]);
  const shapeAlt = neighbor(shape, shapeOf, shapeVariants);
  const shapeLabel = shapeAlt ? `${SHAPE_ADJ[shapeAlt]}的${shape}` : shape;

  const { ear, tilt, eyeToFace, interRatio } = m.eyes;
  const eye = eyeOf(F, ear, tilt);
  const eyeAlt = neighbor(eye, eyeOf, [[F, ear + 0.015, tilt], [F, ear - 0.015, tilt], [F, ear, tilt + 1], [F, ear, tilt - 1]]);
  const eyeLabel = eyeAlt ? `${eye}（带点${eyeAlt}感）` : eye;

  const [eyeSize, eyeSizeL] = tri(eyeToFace, 0.185, 0.215, 0.006, { low: "偏小巧", mid: "适中", high: "偏大", lowNear: "适中", highNear: "适中偏大" });
  // 关键点的内眼角落在泪阜内侧，算出的眼宽比肉眼略小，标准范围按 1.05–1.32 校准
  const [eyeDist, eyeDistL] = tri(interRatio, 1.05, 1.32, 0.05, { low: "眼距偏近", mid: "标准眼距", high: "眼距偏宽", lowNear: "接近标准眼距（略近）", highNear: "接近标准眼距（略宽）" });

  const { browLift, browArch, browGap } = m.brows;
  let brow;
  if (browLift > 0.12) brow = F ? "上挑眉" : "剑眉";
  else if (browArch > 0.11) brow = F ? "柳叶弯眉" : "弧形眉";
  else if (browArch < 0.06) brow = "平直眉";
  else brow = "自然弧眉";
  const [browDist, browDistL] = tri(browGap, 0.3, 0.62, 0.04, { low: "眉眼距近", mid: "眉眼距适中", high: "眉眼距偏远", lowNear: "眉眼距适中（略近）", highNear: "眉眼距适中（略远）" });

  const { noseToInter } = m.nose;
  const [noseWidth, noseWidthL] = tri(noseToInter, 0.88, 1.12, 0.04, { low: "鼻翼窄挺", mid: "鼻翼适中", high: "鼻翼偏宽", lowNear: "鼻翼适中偏窄", highNear: "鼻翼适中偏宽" });

  const { lipRatio, lipThick, mouthToNose } = m.lips;
  const [lip, lipL] = tri(lipThick, 0.07, 0.11, 0.005, { low: "薄唇", mid: "标准唇", high: "丰润唇", lowNear: "标准唇（偏薄）", highNear: "标准唇（偏丰润）" });
  const lipBalance = lipRatio < 1.15 ? "上唇偏厚" : lipRatio > 2.1 ? "下唇偏厚" : "上下唇比例协调";
  const [mouthWidth, mouthWidthL] = tri(mouthToNose, 1.35, 1.75, 0.05, { low: "嘴型小巧", mid: "嘴型适中", high: "嘴型偏宽", lowNear: "嘴型适中偏小", highNear: "嘴型适中偏宽" });

  const { lipChin } = m.thirds;
  const [chin, chinL] = tri(lipChin, 1.6, 2.3, 0.12, { low: "下巴偏短", mid: "下巴比例标准", high: "下巴偏长", lowNear: "下巴接近标准（略短）", highNear: "下巴接近标准（略长）" });

  const disp = { shape: shapeLabel, eye: eyeLabel, eyeSize: eyeSizeL, eyeDist: eyeDistL, browDist: browDistL, noseWidth: noseWidthL, lip: lipL, mouthWidth: mouthWidthL, chin: chinL };

  // 肤色
  const sk = m.skin;
  let tone = "自然肤色", undertone = "中性调", season = "夏";
  if (sk) {
    // 手机照片普遍偏亮，阈值比色度计标准整体上调约 8°
    tone = sk.ita > 62 ? "白皙透亮" : sk.ita > 50 ? "自然白" : sk.ita > 36 ? "自然肤色" : sk.ita > 18 ? "健康小麦色" : "古铜深肤色";
    undertone = sk.hue >= 58 ? "暖调" : sk.hue <= 50 ? "冷调" : "中性调";
    const warm = undertone === "暖调" || (undertone === "中性调" && sk.hue >= 54);
    const deep = sk.ita < 36 || sk.contrast > 48;
    season = warm ? (deep ? "秋" : "春") : (deep ? "冬" : "夏");
  }

  // 量感（五官大小） × 曲直（线条）→ 风格九宫格
  const size = (eyeToFace / 0.2 + m.nose.noseToFace / 0.26 + lipThick / 0.09 + LW / 1.3) / 4;
  const volume = size < 0.96 ? 0 : size > 1.05 ? 2 : 1;
  let curve = 0;
  curve += { 圆脸: 2, 鹅蛋脸: 1, 椭圆脸: 1, 心形脸: 1, 瓜子脸: 0, V型脸: 0, 菱形脸: -1, 长脸: -1, 方脸: -2 }[shape];
  curve += ear > 0.34 ? 1 : ear < 0.28 ? -1 : 0;
  curve += browArch > 0.1 ? 1 : browLift > 0.12 || browArch < 0.06 ? -1 : 0;
  curve += tilt > 5 ? -1 : 0;
  const line = curve >= 2 ? 0 : curve <= -1 ? 2 : 1; // 0曲 1中 2直

  return { shape, eye, eyeSize, eyeDist, brow, browDist, noseWidth, lip, lipBalance, mouthWidth, chin, tone, undertone, season, volume, line, sizeIndex: size, curveIndex: curve, disp };
}

// ---------------- 2. 风格九宫格 ----------------
const STYLE = {
  f: [
    [{ n: "甜美少女型", d: "五官小巧、线条柔和，自带亲和力和减龄感", ref: ["赵露思", "欧阳娜娜"] },
     { n: "清新灵动型", d: "五官精巧、轮廓干净，气质清爽有灵气", ref: ["周冬雨", "张子枫"] },
     { n: "帅气少年型", d: "五官利落、线条偏直，有中性的率性感", ref: ["春夏", "宋佳"] }],
    [{ n: "温柔优雅型", d: "比例均衡、线条柔美，气质温婉耐看", ref: ["刘诗诗", "高圆圆"] },
     { n: "自然知性型", d: "五官舒展、不浓不淡，越看越有味道", ref: ["汤唯", "江疏影"] },
     { n: "干练时尚型", d: "轮廓清晰、五官有棱角，适合有态度的造型", ref: ["杨幂", "宋茜"] }],
    [{ n: "华丽浪漫型", d: "五官浓郁、曲线感强，天生上镜有存在感", ref: ["迪丽热巴", "古力娜扎"] },
     { n: "端庄古典型", d: "五官大气端正，气场稳定，很压得住场", ref: ["孙俪", "刘亦菲"] },
     { n: "大气戏剧型", d: "骨相立体、五官量感大，辨识度很高", ref: ["倪妮", "舒淇"] }],
  ],
  m: [
    [{ n: "阳光少年型", d: "五官柔和、显年轻，笑起来很有感染力", ref: ["刘昊然", "吴磊"] },
     { n: "清爽邻家型", d: "五官干净、轮廓清爽，亲切好相处的长相", ref: ["白敬亭", "檀健次"] },
     { n: "清冷少年型", d: "五官利落偏冷感，安静时很有距离美", ref: ["易烊千玺", "王一博"] }],
    [{ n: "温润儒雅型", d: "比例均衡、线条柔和，有书卷气", ref: ["胡歌", "张若昀"] },
     { n: "自然阳光型", d: "五官舒展端正，整体精神、耐看", ref: ["黄轩", "杨洋"] },
     { n: "干练精英型", d: "轮廓清晰、线条硬朗，适合商务正装", ref: ["靳东", "朱亚文"] }],
    [{ n: "浓颜深情型", d: "五官深邃有量感，眼神很有故事", ref: ["陈坤", "黄景瑜"] },
     { n: "稳重成熟型", d: "五官大气端正，给人可靠、踏实的感觉", ref: ["张译", "王凯"] },
     { n: "硬朗型男型", d: "骨相立体、线条硬朗，男性魅力突出", ref: ["彭于晏", "吴京"] }],
  ],
};

export function styleOf(c, user) {
  const s = { ...STYLE[user.gender][c.volume][c.line] };
  // 年龄感知：35岁以上不说"少女/少年"，换成"减龄"
  if (+user.age >= 35) s.n = s.n.replace("少女", "减龄").replace("少年", "减龄");
  return s;
}

// ---------------- 3. 评分（每一分都能说出来源） ----------------
export function scores(m) {
  const items = [];
  const add = (key, name, raw, measured, ideal) => items.push({ key, name, raw: clamp(raw, 40, 100), score: lift(raw), measured, ideal });

  const t = m.thirds.midToLow;
  add("thirds", "三庭比例", 100 - Math.abs(t - 1) * 100, `中庭 : 下庭 = 1 : ${r2(1 / t)}`, "1 : 1");

  const e = m.eyes;
  add("fiveEye", "五眼比例", 100 - Math.max(0, Math.abs(e.interRatio - 1.18) - 0.07) * 70 - (Math.abs(e.fiveEye - 5.2) / 5) * 100,
    `眼距 = ${r2(e.interRatio)} 个眼宽，脸宽 = ${r1(e.fiveEye)} 个眼宽`, "眼距 1.05–1.32 / 脸宽约 5 个眼宽");

  add("sym", "左右对称度", 100 - m.symmetry.symDev * 500, `平均偏差 ${r1(m.symmetry.symDev * 100)}%`, "< 2%");

  const lc = m.thirds.lipChin;
  add("lowerFace", "下庭（唇颏）比例", 100 - (Math.abs(lc - 2) / 2) * 100, `鼻底-唇缝 : 唇缝-下巴 = 1 : ${r2(lc)}`, "1 : 2");

  const mn = m.lips.mouthToNose;
  add("mouthNose", "唇鼻比例", 100 - (Math.abs(mn - 1.6) / 1.6) * 120, `嘴宽 = ${r2(mn)} 倍鼻宽`, "1.6 倍（黄金比）");

  const ni = m.nose.noseToInter;
  add("nose", "鼻眼协调", 100 - Math.abs(ni - 1) * 90, `鼻翼宽 = ${r2(ni)} 倍内眼角间距`, "1 倍");

  const weights = { thirds: 1.2, fiveEye: 1.2, sym: 1, lowerFace: 0.8, mouthNose: 0.8, nose: 0.8 };
  const wsum = Object.values(weights).reduce((a, b) => a + b, 0);
  const total = Math.round(items.reduce((a, it) => a + it.score * weights[it.key], 0) / wsum);
  const sorted = [...items].sort((a, b) => b.raw - a.raw);
  return { items, total, top: sorted.slice(0, 3), low: sorted.slice(-2).reverse() };
}

// 优势描述：说清楚"量到了什么"
const STRENGTH = {
  thirds: (m) => `中庭和下庭长度几乎相等（1 : ${r2(1 / m.thirds.midToLow)}），这是面部"耐看"的核心比例`,
  fiveEye: (m) => `两眼间距 ${r2(m.eyes.interRatio)} 个眼宽、脸宽 ${r1(m.eyes.fiveEye)} 个眼宽，落在标准"五眼"范围内`,
  sym: (m) => `左右脸平均偏差仅 ${r1(m.symmetry.symDev * 100)}%，对称度高，正脸和镜头感都很稳`,
  lowerFace: (m) => `唇到下巴的比例接近 1 : 2（实测 1 : ${r2(m.thirds.lipChin)}），下半脸干净利落`,
  mouthNose: (m) => `嘴宽是鼻宽的 ${r2(m.lips.mouthToNose)} 倍，接近 1.6 的黄金比例，唇鼻搭配和谐`,
  nose: (m) => `鼻翼宽度与内眼角间距几乎一致（${r2(m.nose.noseToInter)} 倍），鼻子和眼睛很协调`,
};

// 可优化方向：只说"怎么变得更好"，不说"哪里不好"
const IMPROVE = {
  thirds: (m, F) => m.thirds.midToLow > 1
    ? `中庭略长于下庭，${F ? "腮红横向扫、鼻影收短一点" : "留一点有层次的刘海或纹理"}，能让脸看起来更紧凑`
    : `下庭略长于中庭，${F ? "下巴少打高光、唇妆略加饱满" : "适当留点胡茬或选择圆领"}，可以平衡下半脸`,
  fiveEye: (m, F) => m.eyes.interRatio > 1.18
    ? `眼距略宽，${F ? "眼线从内眼角开始画、内眼角稍加深" : "眉头稍向内修整"}，五官会更聚拢`
    : `眼距略近，${F ? "眼尾眼影向外晕染、眼线拉长" : "眉头间距修开一点"}，会更舒展`,
  sym: (_, F) => `左右脸有细微差异（人人都有），拍照时${F ? "试着用左右两侧各拍一张，选更上镜的一边，" : "可以多试试侧 15° 的角度，"}通常会更好看`,
  lowerFace: (m, F) => m.thirds.lipChin < 2
    ? `下巴比例略短，${F ? "下巴中央点一点高光" : "留短胡茬或选 V 领"}，能在视觉上拉长下巴`
    : `下巴比例略长，${F ? "下巴尖扫一点阴影" : "下巴保持干净、发型增加顶部蓬松度"}，脸会更均衡`,
  mouthNose: (m, F) => m.lips.mouthToNose < 1.6
    ? `嘴型相对小巧，${F ? "唇线可略微画宽到嘴角" : "保持唇部滋润即可"}，会更大气`
    : `嘴型偏宽，${F ? "唇妆集中在唇中、嘴角用遮瑕收一下" : "注意保持唇部滋润，表情更自然"}`,
  nose: (m, F) => m.nose.noseToInter > 1
    ? `鼻翼略宽，${F ? "鼻翼两侧轻扫阴影、高光只打鼻梁中段" : "眼镜可选鼻托较高的款式"}，鼻子会更挺`
    : `鼻翼窄挺，${F ? "鼻影可以省略，保持自然" : "整体已很利落"}`,
};

// ---------------- 4. 五官逐项 ----------------
export function features(m, c, user) {
  const F = user.gender === "f";
  const T = +user.age < 18; // 18 岁以下：不给化妆建议
  const MK = F && !T; // 是否给化妆类建议
  const e = m.eyes;
  return [
    {
      icon: "眼", name: "眼睛", tags: [c.disp.eye, c.disp.eyeSize, c.disp.eyeDist],
      data: `眼宽占脸宽 ${Math.round(e.eyeToFace * 100)}%｜眼睛高宽比 ${r2(e.ear)}｜外眼角${e.tilt >= 0 ? "上扬" : "下垂"} ${r1(Math.abs(e.tilt))}°`,
      good: eyeGood(c, e),
      tips: MK ? eyeTipsF(c) : F ? ["保证睡眠、少熬夜，眼睛就是最大的加分项", "看屏幕久了记得休息远眺，眼神会更有神"] : eyeTipsM(c),
    },
    {
      icon: "眉", name: "眉毛", tags: [c.brow, c.disp.browDist],
      data: `眉眼距离 = ${r2(m.brows.browGap)} 个眼宽｜眉尾${m.brows.browLift >= 0 ? "高于" : "低于"}眉头 ${Math.round(Math.abs(m.brows.browLift) * 100)}%`,
      good: [c.brow === "平直眉" ? "平直眉显年轻、显温和" : c.brow.includes("挑") || c.brow === "剑眉" ? "眉尾上扬，显得精神有气场" : "眉形有自然弧度，柔和耐看"],
      tips: browTips(c, F, T),
    },
    {
      icon: "鼻", name: "鼻子", tags: [c.disp.noseWidth],
      data: `鼻翼宽 = ${r2(m.nose.noseToInter)} 倍内眼角间距｜鼻长占脸长 ${Math.round(m.nose.noseLenRatio * 100)}%`,
      good: [c.noseWidth === "鼻翼适中" ? "鼻翼宽度和眼距匹配，是标准的协调比例" : c.noseWidth === "鼻翼窄挺" ? "鼻翼窄而利落，正面看很精致" : "鼻头有肉感，显得亲和、有福气"],
      tips: MK ? (c.noseWidth === "鼻翼偏宽" ? ["鼻翼两侧用比肤色深 1 号的阴影轻扫", "高光只打在鼻梁中段和鼻尖一个点"] : ["鼻影可省略，保持自然更高级", "鼻梁中段一点高光即可提升立体感"])
        : (c.noseWidth === "鼻翼偏宽" ? ["选眼镜时选鼻托偏高的款式", "注意鼻翼两侧清洁，避免泛油显得更宽"] : ["注意鼻部清洁控油即可"]),
    },
    {
      icon: "唇", name: "嘴唇", tags: [c.disp.lip, c.lipBalance, c.disp.mouthWidth],
      data: `上唇 : 下唇 = 1 : ${r2(m.lips.lipRatio)}（理想 1 : 1.6）｜嘴宽 = ${r2(m.lips.mouthToNose)} 倍鼻宽`,
      good: [c.lipBalance === "上下唇比例协调" ? "上下唇比例协调，唇形自然好看" : c.lip === "丰润唇" ? "唇部饱满，有天然的亲和力" : "唇形清晰，显得干净利落"],
      tips: MK ? lipTipsF(c) : ["干燥季节用无色润唇膏，避免起皮", c.lip === "薄唇" ? "表情放松、多微笑，嘴唇会更显饱满" : "保持唇色自然健康即可"],
    },
    {
      icon: "颏", name: "下巴", tags: [c.disp.chin],
      data: `鼻底-唇缝 : 唇缝-下巴 = 1 : ${r2(m.thirds.lipChin)}（理想 1 : 2）`,
      good: [c.chin === "下巴比例标准" ? "下巴长度标准，侧脸线条干净" : c.chin === "下巴偏短" ? "下巴偏短，显年轻、显脸小" : "下巴偏长，显得成熟稳重、有气质"],
      tips: T ? (c.chin === "下巴偏短" ? ["选 V 领比圆领更显下巴", "发型可选有顶部蓬松度的款式"] : c.chin === "下巴偏长" ? ["可以留一点刘海平衡上下比例", "发型顶部不要太高"] : ["保持现状即可，注意侧脸下颌线别被头发完全遮住"])
        : c.chin === "下巴偏短" ? (F ? ["下巴中央点高光，视觉拉长", "发型可选有顶部蓬松度的款式"] : ["留短胡茬能拉长下巴视觉", "选 V 领比圆领更显下巴"])
        : c.chin === "下巴偏长" ? (F ? ["下巴尖扫一点阴影", "可以留空气刘海平衡上下比例"] : ["下巴保持干净，不建议留山羊胡", "发型顶部不要太高"])
        : ["保持现状即可，注意侧脸下颌线别被头发完全遮住"],
    },
  ];
}

function eyeGood(c, e) {
  const g = [];
  if (c.eye === "杏仁眼") g.push("杏仁眼是公认最百搭的眼型，大气又不失柔和");
  if (c.eye.includes("狐狸") || c.eye === "丹凤眼") g.push("外眼角上扬，眼神有神采、有辨识度");
  if (c.eye.includes("鹿") || c.eye === "下垂眼") g.push("眼尾微垂，显得无辜、亲和，很显年轻");
  if (c.eye.includes("圆")) g.push("眼睛圆润有神，显得灵动、有少年感");
  if (c.eye === "细长眼") g.push("眼型细长，有东方韵味，清冷高级");
  if (c.eyeDist === "标准眼距") g.push(`眼距 ${r2(e.interRatio)} 个眼宽，在标准"五眼"范围内`);
  if (c.eyeSize === "偏大") g.push("眼睛占比大，是面部焦点");
  return g.slice(0, 3);
}
function eyeTipsF(c) {
  const t = [];
  if (c.eye.includes("狐狸") || c.eye === "细长眼") t.push("眼线顺着眼尾自然拉长即可，放大你的上扬感");
  if (c.eye.includes("鹿")) t.push("眼尾眼影略向下晕染，强化无辜感；避免上挑眼线");
  if (c.eye.includes("圆")) t.push("眼线在眼尾略拉长 2-3mm，眼睛会从圆变得更有神");
  if (c.eye === "杏仁眼") t.push("几乎所有眼妆都适合，日常大地色、约会可以试试粉棕色");
  if (c.eyeDist === "眼距偏宽") t.push("内眼角用深色眼线点一下，五官更聚拢");
  if (c.eyeDist === "眼距偏近") t.push("眼影重点放在眼尾，避免内眼角画重");
  if (c.eyeSize === "偏小巧") t.push("卷翘睫毛 + 下眼睑后 1/3 提亮，能放大眼睛");
  return t;
}
function eyeTipsM(c) {
  const t = ["保证睡眠、用眼霜改善黑眼圈，眼睛就是男生最大的加分项"];
  if (c.eye === "下垂眼") t.push("眉毛修得略平直一点，可以中和眼尾下垂的疲惫感");
  if (c.eye === "丹凤眼" || c.eye.includes("狐狸")) t.push("细框或无框眼镜最能衬托你的眼型");
  if (c.eye.includes("圆")) t.push("方框眼镜能增加一点成熟感");
  return t;
}
function browTips(c, F, T = false) {
  const byShape = {
    圆脸: "眉峰略高一点，能在视觉上拉长脸型", 方脸: "眉形带一点弧度，柔化下颌的棱角", 长脸: "平直眉最适合，能横向拉宽、缩短脸长",
    菱形脸: "眉形平缓、眉尾不宜太挑", 心形脸: "柔和的自然弧眉最协调", 瓜子脸: "大多数眉形都适合，自然弧眉最显温柔", V型脸: "自然平直眉显得更利落",
    鹅蛋脸: "大多数眉形都适合，可按风格自由选择", 椭圆脸: "大多数眉形都适合，保持干净整洁即可",
  };
  const t = [byShape[c.shape]];
  if (T) {
    if (c.browDist === "眉眼距偏远") t.push("修眉时保留下缘的毛，别修得太高");
    if (c.browDist === "眉眼距近") t.push("眉毛下方的杂毛修掉，眼睛会更舒展");
    t.push("只修明显的杂毛就好，保持眉毛自然的浓密度最显青春");
    return t;
  }
  if (c.browDist === "眉眼距偏远") t.push(F ? "眉毛下缘略往下画，缩短眉眼距会更有神" : "修眉时保留下缘的毛，别修得太高");
  if (c.browDist === "眉眼距近") t.push(F ? "修掉眉毛下缘的杂毛，眼睛会更舒展" : "眉毛下方的杂毛定期修掉，显得更精神");
  if (!F) t.push("只修杂毛、不要修细，男生眉毛浓一些更显精神");
  return t;
}
function lipTipsF(c) {
  const t = [];
  if (c.lip === "薄唇") t.push("唇线略微画出唇峰外 1mm，再用水润质地，唇形更饱满");
  if (c.lip === "丰润唇") t.push("雾面质地最衬你，唇线可以沿唇内侧画，更精致");
  if (c.lipBalance === "上唇偏厚") t.push("下唇中央点一点高光，平衡上下唇比例");
  if (c.lipBalance === "下唇偏厚") t.push("唇峰处略加强调，上唇会更立体");
  if (c.mouthWidth === "嘴型偏宽") t.push("口红集中涂在唇中，嘴角用遮瑕收一下");
  if (!t.length) t.push("唇形比例很好，各种质地都能驾驭，按场合选择即可");
  return t;
}

// ---------------- 5. 脸型 → 发型 / 修容 / 配饰 ----------------
const SHAPE = {
  圆脸: { good: "圆脸线条柔和、显年轻、显亲和，是最减龄的脸型", hairF: ["锁骨发或长发，发尾内扣，两侧头发自然垂下修饰脸颊", "侧分或八字刘海，避免齐刘海", "头顶增加蓬松度，视觉拉长脸型"], hairM: ["两侧推短、顶部留长做蓬松（如纹理烫）", "侧分背头或飞机头，增加顶部高度", "避免过于厚重的齐刘海"], contour: "在颧骨下方到下颌角斜向扫阴影，拉出轮廓线", ear: "长款线条耳环、水滴形耳坠", neck: "V 领、深 U 领", glasses: "方框、长方框" },
  方脸: { good: "方脸骨相清晰、上镜立体，很有高级感", hairF: ["长卷发或大波浪，柔化下颌线", "侧分长刘海遮住部分额角", "避免下巴长度的齐发"], hairM: ["侧分或纹理感短发，两侧不要推得太短", "顶部有层次，弱化脸部宽度", "适合简约的寸头，突出男人味"], contour: "在下颌角处画圆弧形阴影，柔化棱角", ear: "圆形、圈形耳环", neck: "圆领、船领、V 领都可以", glasses: "圆框、椭圆框" },
  长脸: { good: "长脸显得成熟大气、有气质，很适合正装", hairF: ["齐刘海或空气刘海，缩短脸长", "两侧增加蓬松度，锁骨发或波波头", "避免头顶太高的发型"], hairM: ["留刘海，避免把额头全露出", "两侧不要剃太短，保持一定厚度", "避免太高的飞机头"], contour: "发际线和下巴尖各扫一点阴影，缩短脸长", ear: "宽型、圆形或夸张的短款耳环", neck: "圆领、高领、一字领", glasses: "大框、粗框，框架偏宽" },
  菱形脸: { good: "颧骨有立体感，五官有轮廓、有辨识度", hairF: ["刘海修饰额头两侧", "下巴长度的发型增加下半脸宽度", "发尾外翻的波波头"], hairM: ["刘海略遮额角", "两侧保留一定厚度，弱化颧骨", "避免全部往后梳"], contour: "颧骨最高点下方轻扫阴影，额头两侧和下巴提亮", ear: "上窄下宽的耳坠", neck: "V 领、方领", glasses: "椭圆框、无框" },
  心形脸: { good: "额头饱满、下巴尖，是很上镜的脸型", hairF: ["下巴到锁骨长度、发尾外翻增加下半脸量感", "侧分刘海平衡额头宽度", "避免头顶太蓬"], hairM: ["中长碎发，刘海略遮额头", "两侧不要太蓬", "避免过高的背头"], contour: "额角两侧扫阴影，下巴尖少打高光", ear: "下宽上窄的耳坠", neck: "圆领、一字领", glasses: "下缘略宽的框型、无框" },
  瓜子脸: { good: "瓜子脸下巴尖、比例佳，大部分发型都能驾驭", hairF: ["几乎所有发型都适合，长卷发最显女人味", "高马尾、丸子头可以大方露出脸型", "短发也能很好驾驭"], hairM: [], contour: "基本不需要修容，颧骨下方轻扫即可", ear: "几乎所有款式", neck: "几乎所有领型", glasses: "几乎所有框型" },
  V型脸: { good: "下颌线利落、下巴有型，侧脸很出片", hairF: [], hairM: ["大多数短发都适合，纹理感短发更显少年气", "背头能完全露出脸型优势", "两侧不要太蓬，保持利落"], contour: "", ear: "", neck: "几乎所有领型", glasses: "几乎所有框型" },
  鹅蛋脸: { good: "鹅蛋脸是公认的标准脸型，比例均衡、百搭", hairF: ["几乎所有发型都适合，可以按风格自由选择", "高马尾、丸子头大方露出脸型", "长直发显温柔，短发显干练"], hairM: [], contour: "只需颧骨下方轻扫，强调立体感即可", ear: "几乎所有款式", neck: "几乎所有领型", glasses: "几乎所有框型" },
  椭圆脸: { good: "椭圆脸比例均衡，是最百搭的男士脸型", hairF: [], hairM: ["几乎所有发型都适合，可按风格选择", "背头、侧分、寸头都能驾驭", "顶部适度蓬松会更精神"], contour: "", ear: "", neck: "几乎所有领型", glasses: "几乎所有框型" },
};

export function shapeInfo(c, user) {
  const s = SHAPE[c.shape];
  return { ...s, hair: user.gender === "f" ? s.hairF : s.hairM };
}

// ---------------- 6. 色彩季型 ----------------
export const SEASON = {
  春: { name: "暖春型", desc: "肤色偏暖、整体明亮，适合明快、温暖的颜色", good: [["珊瑚橘", "#F88379"], ["蜜桃粉", "#FFB38A"], ["奶油黄", "#F3D98B"], ["嫩芽绿", "#A8D08D"], ["暖驼", "#C19A6B"]], avoid: ["纯黑", "冷灰", "深紫"], lipF: "珊瑚色、蜜桃色、暖调豆沙", hairColor: "蜜茶棕、暖棕色" },
  夏: { name: "冷夏型", desc: "肤色偏冷、整体柔和，适合低饱和、带灰调的颜色", good: [["雾霾蓝", "#8FA9C8"], ["薰衣草紫", "#B8A9D9"], ["玫瑰粉", "#E8A0B4"], ["灰粉", "#D7B5B5"], ["浅雾灰", "#C8C8CF"]], avoid: ["橘色", "荧光色", "土黄"], lipF: "玫瑰豆沙、冷调粉、莓果色", hairColor: "冷棕色、灰棕色" },
  秋: { name: "暖秋型", desc: "肤色偏暖、整体浓郁，适合沉稳、有质感的大地色", good: [["焦糖棕", "#A0522D"], ["橄榄绿", "#708238"], ["砖红", "#B5523B"], ["芥末黄", "#C9A227"], ["驼色", "#B08D57"]], avoid: ["荧光粉", "冰蓝", "纯白"], lipF: "砖红、焦糖奶茶、南瓜色", hairColor: "巧克力棕、深栗色" },
  冬: { name: "冷冬型", desc: "肤色偏冷、五官对比强，适合高饱和、黑白分明的颜色", good: [["正红", "#C8102E"], ["宝蓝", "#1F4E9E"], ["纯黑", "#1A1A1A"], ["纯白", "#FFFFFF"], ["祖母绿", "#00796B"]], avoid: ["土黄", "杏色", "暖橘"], lipF: "正红、酒红、冷调玫红", hairColor: "自然黑、冷黑茶" },
};

// ---------------- 7. 肤色 / 妆容 / 男士打理 ----------------
export function skinInfo(m, c, user) {
  const sk = m.skin;
  if (!sk) return null;
  const F = user.gender === "f";
  const found = c.tone === "白皙透亮" || c.tone === "自然白" ? (c.undertone === "冷调" ? "粉调象牙白" : "自然象牙白") : c.tone === "自然肤色" ? (c.undertone === "暖调" ? "暖调自然色" : "中性自然色") : "健康小麦色";
  return {
    rows: [["肤色明度", c.tone], ["冷暖调", c.undertone], ["色彩季型", SEASON[c.season].name], ["肤色均匀度", sk.evenness < 6 ? "均匀" : sk.evenness < 10 ? "较均匀" : "有轻微色差"], ["面部红润度", sk.a > 16 ? "红润（易泛红）" : sk.a > 10 ? "气色正常" : "偏淡"], ["五官对比度", sk.contrast > 48 ? "高对比（浓颜）" : sk.contrast > 32 ? "中对比" : "低对比（淡颜）"]],
    data: `肤色取样 ${sk.hex}｜ITA° = ${r1(sk.ita)}｜色相角 ${r1(sk.hue)}°｜结果受拍照光线和美颜影响，建议自然光、关闭美颜拍摄`,
    foundation: F ? `粉底选「${found}」方向；${c.tone === "健康小麦色" || c.tone === "古铜深肤色" ? "不要刻意选白一号，贴合肤色才高级" : "选和脖子颜色一致的色号，避免假白"}` : null,
    care: careTips(m, c, user),
  };
}

function careTips(m, c, user) {
  const age = +user.age, F = user.gender === "f";
  const t = [];
  t.push("每天防晒是最划算的变美投资（阴天也要涂）");
  if (m.skin.a > 16) t.push("面部易泛红，选择温和无香精的洁面和修护类面霜");
  if (m.skin.evenness >= 10) t.push("肤色有轻微不均，可以用含烟酰胺的精华提亮均匀");
  if (c.tone === "健康小麦色" || c.tone === "古铜深肤色") t.push("小麦色本身就很健康高级，重点是提亮气色，不必追求美白");
  if (age < 18) t.push("青春期容易出油、长痘：温和洁面 + 清爽保湿 + 防晒就够了，不需要美白、抗老等功效型产品", "痘痘不要用手挤；反复或比较严重时，去医院皮肤科看看");
  if (age >= 35) t.push("晚间加入 A 醇或胜肽类抗老产品，从低浓度开始建立耐受");
  if (age >= 45) t.push("加强颈部和眼周保养，选质地更滋润的面霜");
  if (!F && age >= 18 && age < 35) t.push("男士基础三步：氨基酸洁面 + 保湿乳 + 防晒，足够了");
  t.push("照片无法准确判断毛孔和油性，这部分请以实际肤感为准");
  return t;
}

export function makeup(m, c, user, season) {
  const F = user.gender === "f";
  const T = +user.age < 18;
  const s = SHAPE[c.shape];
  if (T) {
    return [
      { t: "日常打理（学生版）", items: ["素颜就很好看：清洁、保湿、防晒做好，皮肤状态就是最好的“底妆”", "睡够觉、多喝水、多运动，比任何化妆品都显气色", F ? "嘴唇干的时候涂无色润唇膏就够了" : "胡须长出来用电动剃须刀刮干净，显得清爽", "额头和鼻子容易出油，用吸油纸或温和洁面就好"] },
      { t: "眉毛", items: browTips(c, F, true) },
      { t: "发型", items: (F ? s.hairF : s.hairM).length ? (F ? s.hairF : s.hairM).slice(0, 2) : ["几乎所有发型都适合，选清爽好打理的就好"] },
      { t: "领型", items: [`适合：${s.neck}`] },
    ];
  }
  if (F) {
    return [
      { t: "底妆", items: [(skinInfo(m, c, user) || {}).foundation || "选和脖子颜色一致的粉底色号，避免假白",c.tone === "白皙透亮" ? "肤色已很透亮，薄涂即可，重点在遮瑕" : "选带一点光泽感的妆前乳，提升气色"] },
      { t: "修容", items: [s.contour] },
      { t: "腮红", items: [m.thirds.midToLow > 1.05 ? "中庭偏长：腮红横向扫在苹果肌，缩短中庭" : m.face.LW < 1.2 ? "脸型偏短：腮红从颧骨斜向上扫，拉长脸型" : "腮红在苹果肌晕染成椭圆，最自然"] },
      { t: "眼妆", items: eyeTipsF(c) },
      { t: "唇妆", items: [`唇色首选：${season.lipF}`, ...lipTipsF(c)] },
    ];
  }
  return [
    { t: "面部打理", items: [m.thirds.lipChin < 1.8 ? "下巴偏短，可以尝试留短胡茬，拉长下巴视觉" : "胡子每天刮干净最显精神，或者保持极短的胡茬", "油光是男生显脏的首要原因，T 区用控油产品"] },
    { t: "眉毛", items: browTips(c, false) },
    { t: "眼镜框", items: [`适合：${s.glasses}`, "框的上缘和眉毛平行，最显精神"] },
    { t: "领型", items: [`适合：${s.neck}`] },
  ];
}

// ---------------- 8. 年龄段专属 ----------------
export function ageTips(c, user) {
  const age = +user.age, F = user.gender === "f";
  if (age < 18) return { t: "18 岁以下：保持青春本色", items: ["这个年纪最好看的是干净清爽：作息规律、多运动，精气神就是颜值", "护肤做好清洁、保湿、防晒三步就够，不用功效型、抗老类产品", `你的「${c.shape}」适合清爽好打理的发型，可以参考上面的发型建议`, "五官还在发育变化中，这份报告只代表现在，过一两年再测结果可能不一样"] };
  if (age < 25) return { t: "18–24 岁：放大青春感", items: [F ? "妆容以清透为主，底妆越薄越显好皮肤" : "发型是变帅最快的方法，找一家靠谱的理发店", "不要过早用重度抗老产品，做好保湿和防晒", `你的「${c.shape}」可以大胆尝试不同发型，找到最适合自己的`] };
  if (age < 35) return { t: "25–34 岁：建立个人风格", items: ["这是确定个人风格的最好阶段，衣柜按色彩季型逐步替换", F ? "开始使用眼霜，预防细纹" : "开始固定护肤流程，晚上补一瓶保湿精华", "在重要场合（面试、约会、拍照）使用报告里的方案"] };
  if (age < 45) return { t: "35–44 岁：精致成熟感", items: [F ? "底妆选滋润型，避免粉感；腮红位置略提高显年轻" : "发型保持干净利落，鬓角和后颈定期修剪", "发色比自然色深半度更显精神", "衣服选质感好的基础款，比追潮流更显气质"] };
  return { t: "45 岁以上：气色与质感", items: [F ? "唇色和腮红选带一点暖意的颜色，提升气色" : "白发可以选自然深棕染发，比纯黑更自然", "眉毛是显年轻的关键，保持眉形清晰", "选择柔软、有垂感的面料，比硬挺面料更显亲和"] };
}

export const __strength = (k, m) => STRENGTH[k](m);
const IMPROVE_TEEN = {
  thirds: (m) => m.thirds.midToLow > 1 ? "中庭略长于下庭，留一点有层次的刘海，能让脸看起来更紧凑" : "下庭略长于中庭，选圆领、发型顶部做一点蓬松度，可以平衡下半脸",
  fiveEye: (m) => m.eyes.interRatio > 1.18 ? "眼距略宽，眉头保持自然、不要修得太开，五官会更聚拢" : "眼距略近，眉头之间的杂毛修干净，会更舒展",
  sym: (m, F) => IMPROVE.sym(m, F),
  lowerFace: (m) => m.thirds.lipChin < 2 ? "下巴比例略短，选 V 领、发型增加顶部蓬松度，能在视觉上拉长下巴" : "下巴比例略长，留一点刘海、发型顶部不要太高，脸会更均衡",
  mouthNose: () => "保持唇部滋润，多微笑，表情会更自然大方",
  nose: (m) => m.nose.noseToInter > 1 ? "鼻翼略宽，注意鼻部清洁控油，戴眼镜可选鼻托较高的款式" : "鼻翼窄挺，整体已很利落",
};
export const __improve = (k, m, F, T = false) => (T ? IMPROVE_TEEN : IMPROVE)[k](m, F);
export const __styleNames = (user) => STYLE[user.gender].map((row) => row.map((s) => {
  let n = s.n.replace("型", "");
  if (+user.age >= 35) n = n.replace("少女", "减龄").replace("少年", "减龄");
  return n;
}));

// ---------------- 9. 一句话总评 ----------------
export function headline(sc, style, c) {
  const best = sc.top[0].key;
  const map = { thirds: "三庭比例标准", fiveEye: "五眼布局标准", sym: "左右对称度高", lowerFace: "下半脸比例利落", mouthNose: "唇鼻接近黄金比例", nose: "鼻眼协调" };
  return `${map[best]}的${c.disp.shape}，属于「${style.n}」`;
}
