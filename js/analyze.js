// 人脸测量：所有计算都在浏览器本地完成，照片不上传
// 输入：MediaPipe FaceLandmarker 的 478 个关键点 + 原图
// 输出：一份"面部档案"，后面所有报告板块都只读这一份数据，保证前后一致

const PAIRS = [
  [33, 263], [133, 362], [159, 386], [145, 374], [105, 334], [70, 300],
  [107, 336], [129, 358], [61, 291], [234, 454], [172, 397], [149, 378],
  [50, 280], [205, 425],
];
const MIDLINE = [10, 151, 9, 168, 6, 197, 195, 5, 4, 1, 2, 164, 0, 17, 152];
// 嘴唇外轮廓 / 内轮廓（口红试色用）
export const LIP_OUTER = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146];
export const LIP_INNER = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95];

export function measure(lm, img) {
  const W = img.naturalWidth || img.width;
  const H = img.naturalHeight || img.height;
  const raw = (i) => ({ x: lm[i].x * W, y: lm[i].y * H });

  // 1. 先把脸"扶正"：按两个外眼角的连线消除歪头
  const ro = raw(33), lo = raw(263);
  const roll = Math.atan2(lo.y - ro.y, lo.x - ro.x);
  const cx = (ro.x + lo.x) / 2, cy = (ro.y + lo.y) / 2;
  const c = Math.cos(-roll), s = Math.sin(-roll);
  const P = (i) => {
    const p = raw(i), dx = p.x - cx, dy = p.y - cy;
    return { x: cx + dx * c - dy * s, y: cy + dx * s + dy * c };
  };
  const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const avg = (...v) => v.reduce((a, b) => a + b, 0) / v.length;

  // 2. 照片质量检查
  const faceW = d(P(234), P(454));
  const yawRatio = (P(1).x - P(234).x) / (P(454).x - P(1).x);
  const rollDeg = (roll * 180) / Math.PI;
  const quality = {
    faceRatio: faceW / W,
    yawRatio,
    rollDeg,
    issues: [],
  };
  if (faceW / W < 0.18) quality.issues.push("脸在照片里太小了，请靠近一点或裁剪后再上传");
  if (yawRatio < 0.6 || yawRatio > 1.65) quality.issues.push("脸侧得比较多，请正对镜头拍摄");
  quality.slightTurn = !quality.issues.length && (yawRatio < 0.77 || yawRatio > 1.3);
  if (Math.abs(rollDeg) > 15) quality.issues.push("头歪得有点多，请保持头部端正");

  // 3. 三庭（上庭受发际线/刘海影响，只作参考；判断以中庭:下庭为准）
  // 中庭上缘取"眉线"（两侧眉毛上下缘的平均高度）
  const top = P(10), sub = P(2), chin = P(152);
  const glab = { x: P(9).x, y: avg(P(105).y, P(334).y, P(52).y, P(282).y) };
  const upper = glab.y - top.y, middle = sub.y - glab.y, lower = chin.y - sub.y;
  const faceLen = chin.y - top.y;
  const stomion = (P(13).y + P(14).y) / 2;
  const lowerA = stomion - sub.y, lowerB = chin.y - stomion;

  // 4. 五眼
  const rEyeW = d(P(33), P(133)), lEyeW = d(P(362), P(263));
  const eyeW = avg(rEyeW, lEyeW);
  const inter = d(P(133), P(362));
  const eyeH = avg(d(P(159), P(145)), d(P(386), P(374)));
  const ear = eyeH / eyeW;
  const tiltR = Math.atan2(P(133).y - P(33).y, Math.abs(P(133).x - P(33).x));
  const tiltL = Math.atan2(P(362).y - P(263).y, Math.abs(P(263).x - P(362).x));
  const tilt = ((tiltR + tiltL) / 2) * 180 / Math.PI; // 正数 = 外眼角上扬

  // 5. 鼻
  const noseW = d(P(64), P(294));
  const noseLen = sub.y - P(168).y;

  // 6. 唇
  const mouthW = d(P(61), P(291));
  const upperLip = P(13).y - P(0).y;
  const lowerLip = P(17).y - P(14).y;
  const mouthOpen = P(14).y - P(13).y;
  const smiling = mouthOpen > upperLip * 0.5;

  // 7. 眉
  const browGap = avg(P(159).y - P(52).y, P(386).y - P(282).y) / eyeW;
  const browShape = (head, peak, tail) => {
    const h = P(head), p = P(peak), t = P(tail);
    const len = d(h, t);
    return { lift: (h.y - t.y) / len, arch: ((h.y + t.y) / 2 - p.y) / len };
  };
  const bR = browShape(107, 105, 70), bL = browShape(336, 334, 300);
  const browLift = avg(bR.lift, bL.lift), browArch = avg(bR.arch, bL.arch);

  // 8. 轮廓
  const jawW = d(P(172), P(397));
  const chinW = d(P(149), P(378));
  const foreW = d(P(54), P(284));

  // 9. 对称度：成对关键点相对中线的偏差
  const mid = avg(...MIDLINE.map((i) => P(i).x));
  let dev = 0;
  for (const [a, b] of PAIRS) {
    const pa = P(a), pb = P(b);
    dev += Math.abs(pa.x - mid + (pb.x - mid)) + Math.abs(pa.y - pb.y);
  }
  const symDev = dev / PAIRS.length / faceW;

  // 10. 肤色（在原图上取样两颊和额头）
  const skin = sampleSkin(img, W, H, raw, faceW);

  return {
    quality,
    smiling,
    face: { faceW, faceLen, LW: faceLen / faceW, jawRatio: jawW / faceW, chinRatio: chinW / faceW, foreRatio: foreW / faceW },
    thirds: { upper, middle, lower, midToLow: middle / lower, lowerA, lowerB, lipChin: lowerB / lowerA },
    eyes: { eyeW, inter, interRatio: inter / eyeW, fiveEye: faceW / eyeW, ear, tilt, eyeToFace: eyeW / faceW },
    nose: { noseW, noseLen, noseToInter: noseW / inter, noseToFace: noseW / faceW, noseLenRatio: noseLen / faceLen },
    lips: { mouthW, upperLip, lowerLip, lipRatio: lowerLip / upperLip, mouthToNose: mouthW / noseW, lipThick: (upperLip + lowerLip) / faceLen },
    brows: { browGap, browLift, browArch },
    symmetry: { symDev },
    skin,
    // 画测量图要用的点（扶正前的原图坐标）
    pts: Object.fromEntries([...new Set([10, 9, 2, 152, 13, 14, 33, 133, 362, 263, 234, 454, 64, 294, 61, 291, 172, 397, 168, 1, 105, 334, 52, 282, ...LIP_OUTER, ...LIP_INNER, 50, 280, 205, 425])].map((i) => [i, raw(i)])),
    roll,
  };
}

// ---------- 肤色取样 ----------
function sampleSkin(img, W, H, raw, faceW) {
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, W, H);
  const r = Math.max(3, Math.round(faceW * 0.035));

  // 取一个区域内所有像素（RGB + Lab）
  const pixels = (i, rad = r) => {
    const p = raw(i);
    const x0 = Math.max(0, Math.round(p.x - rad)), y0 = Math.max(0, Math.round(p.y - rad));
    const w = Math.max(1, Math.min(W - x0, rad * 2)), h = Math.max(1, Math.min(H - y0, rad * 2));
    const data = ctx.getImageData(x0, y0, w, h).data;
    const out = [];
    for (let k = 0; k < data.length; k += 4) out.push({ rgb: [data[k], data[k + 1], data[k + 2]], lab: rgb2lab(data[k], data[k + 1], data[k + 2]) });
    return out;
  };
  const median = (arr) => { const s = [...arr].sort((a, b) => a - b); return s[Math.floor(s.length / 2)] || 0; };

  const left = [...pixels(50), ...pixels(205)];
  const right = [...pixels(280), ...pixels(425)];
  let all = [...left, ...right];
  // 额头若被刘海挡住（明显比两颊暗），就不算进去
  const fore = pixels(151);
  const cheekMed = median(all.map((p) => p.lab[0]));
  if (fore.length && Math.abs(median(fore.map((p) => p.lab[0])) - cheekMed) < 12) all = all.concat(fore);
  all = all.filter((p) => p.lab[0] > 15 && p.lab[0] < 97);
  if (all.length < 20) return null;

  // 去掉最亮的 35%（打光/反光）和最暗的 15%（阴影），用中间段代表真实肤色
  all.sort((a, b) => a.lab[0] - b.lab[0]);
  const band = all.slice(Math.floor(all.length * 0.15), Math.floor(all.length * 0.65));
  const rgb = [0, 1, 2].map((k) => band.reduce((a, p) => a + p.rgb[k], 0) / band.length);
  const [L, A, Bv] = rgb2lab(...rgb);
  const ita = (Math.atan((L - 50) / Bv) * 180) / Math.PI;
  const hue = (Math.atan2(Bv, A) * 180) / Math.PI;
  const Lm = band.reduce((a, p) => a + p.lab[0], 0) / band.length;
  const sd = Math.sqrt(band.reduce((a, p) => a + (p.lab[0] - Lm) ** 2, 0) / band.length);
  const evenness = sd + Math.abs(median(left.map((p) => p.lab[0])) - median(right.map((p) => p.lab[0]))) * 0.5;

  // 眉毛颜色（取最暗的一半像素），用来算"五官对比度"
  // 取眉毛上缘和下缘的中点，才是真正的眉毛位置
  const browAt = (up, low) => {
    const a = raw(up), b = raw(low), rad = Math.max(2, Math.round(r / 2));
    const x0 = Math.round((a.x + b.x) / 2 - rad), y0 = Math.round((a.y + b.y) / 2 - rad);
    const data = ctx.getImageData(Math.max(0, x0), Math.max(0, y0), rad * 2, rad * 2).data;
    const out = [];
    for (let k = 0; k < data.length; k += 4) out.push(rgb2lab(data[k], data[k + 1], data[k + 2])[0]);
    return out;
  };
  const browPx = [...browAt(105, 52), ...browAt(334, 282), ...browAt(66, 65), ...browAt(296, 295)].sort((a, b) => a - b);
  const q = Math.max(1, Math.ceil(browPx.length / 4)); // 最暗的 1/4 才是眉毛本身
  const browL = browPx.length ? browPx.slice(0, q).reduce((a, b) => a + b, 0) / q : L - 40;

  // 肤质简版：纹理 = 两颊相邻像素的平均明暗差（越小越细腻）；光泽 = 最亮 10% 比中位数亮多少
  const texAt = (i) => {
    const p = raw(i);
    const x0 = Math.max(0, Math.round(p.x - r)), y0 = Math.max(0, Math.round(p.y - r));
    const w = Math.max(2, Math.min(W - x0, r * 2)), h = Math.max(2, Math.min(H - y0, r * 2));
    const data = ctx.getImageData(x0, y0, w, h).data;
    const Lg = [];
    for (let k = 0; k < data.length; k += 4) Lg.push(rgb2lab(data[k], data[k + 1], data[k + 2])[0]);
    let sum = 0, n = 0;
    for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
      const v = Lg[y * w + x];
      sum += Math.abs(v - Lg[y * w + x + 1]) + Math.abs(v - Lg[(y + 1) * w + x]); n += 2;
    }
    return n ? sum / n : 0;
  };
  const texture = [50, 280, 205, 425].map(texAt).sort((a, b) => a - b).slice(0, 3).reduce((a, b) => a + b, 0) / 3; // 去掉最粗糙的一块（可能压到发丝或痣）
  const Ls = [...left, ...right].map((p) => p.lab[0]).sort((a, b) => a - b);
  const glow = Ls.length ? Ls[Math.floor(Ls.length * 0.9)] - Ls[Math.floor(Ls.length / 2)] : 0;

  return { L, a: A, b: Bv, ita, hue, evenness, texture, glow, contrast: L - browL, rgb, hex: toHex(rgb) };
}

function toHex([r, g, b]) {
  return "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
}

function rgb2lab(r, g, b) {
  [r, g, b] = [r, g, b].map((v) => {
    v /= 255;
    return v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92;
  });
  let x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047;
  let y = r * 0.2126 + g * 0.7152 + b * 0.0722;
  let z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  x = f(x); y = f(y); z = f(z);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
