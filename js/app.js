import { FaceLandmarker, FilesetResolver } from "../lib/vision_bundle.mjs";
import { measure } from "./analyze.js";
import { classify, styleOf, scores, features, shapeInfo, SEASON, skinInfo, makeup, ageTips, headline } from "./content.js";

// 引流位：上架前改成你自己的店铺 / 服务信息
const PROMO = {
  title: "想要 1 对 1 形象改造方案？",
  text: "这里放你的业务入口：店铺口令、AI 改造效果图、1 对 1 形象咨询等。",
  button: "了解详情",
  posterLine: "小红书搜索「颜究所」免费测",
};

const $ = (s) => document.querySelector(s);
const user = { gender: "f", age: "18" };
let canvasImg = null; // 缩放后的照片（canvas）
let landmarker = null;

// ---------- 首页交互 ----------
document.querySelectorAll(".seg").forEach((seg) => {
  seg.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    seg.querySelectorAll("button").forEach((x) => x.classList.remove("on"));
    b.classList.add("on");
    user[seg.dataset.name] = b.dataset.v;
  });
});

$("#file").addEventListener("change", async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  hideErr();
  let img;
  try {
    img = await loadImage(URL.createObjectURL(f));
  } catch {
    e.target.value = "";
    showErr(/heic|heif/i.test(f.type + f.name)
      ? "这张是苹果的 HEIC 格式，电脑浏览器打不开。<br>请在手机相册里「复制」后粘贴发送，或截图一张，再上传 JPG/PNG。"
      : "这张图片打不开，请换一张 JPG 或 PNG 格式的照片。");
    return;
  }
  canvasImg = downscale(img, 1280);
  $("#preview").src = canvasImg.toDataURL("image/jpeg", 0.9);
  $("#preview").hidden = false;
  $("#uploadTip").hidden = true;
  $("#go").disabled = false;
});

$("#go").addEventListener("click", run);
window.__appReady = true;

function showErr(msg) { const el = $("#err"); el.innerHTML = msg; el.hidden = false; }
function hideErr() { $("#err").hidden = true; }
function show(id) {
  document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
  $("#" + id).classList.add("active");
  window.scrollTo(0, 0);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function loadImage(src) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
}
function downscale(img, max) {
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement("canvas");
  c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  return c;
}

async function getLandmarker() {
  if (landmarker) return landmarker;
  const base = new URL("../lib/", import.meta.url).href;
  // 先逐个确认模型文件都在，缺哪个直接说出来（否则浏览器只会报一个看不懂的 [object Event]）
  const need = ["wasm/vision_wasm_internal.js", "wasm/vision_wasm_internal.wasm", "wasm/vision_wasm_nosimd_internal.js", "wasm/vision_wasm_nosimd_internal.wasm", "face_landmarker.task"];
  const missing = [];
  await Promise.all(need.map(async (f) => {
    try { const r = await fetch(base + f, { method: "HEAD", cache: "no-store" }); if (!r.ok) missing.push(`${f}（${r.status}）`); }
    catch { missing.push(`${f}（网络错误）`); }
  }));
  if (missing.length) throw new Error(`面部识别模型文件加载失败，缺少：<br>lib/${missing.join("<br>lib/")}<br>请检查上传时 lib 文件夹是否完整。`);
  try {
    const fileset = await FilesetResolver.forVisionTasks(base + "wasm");
    landmarker = await FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: base + "face_landmarker.task", delegate: "CPU" },
      runningMode: "IMAGE",
      numFaces: 2,
    });
  } catch (e) {
    throw new Error(`面部识别模型启动失败（${e && e.message ? e.message : e && e.type ? "资源加载错误：" + (e.target && (e.target.src || e.target.href) || e.type) : e}）。请用最新版 Chrome 或 Edge 浏览器重试。`);
  }
  return landmarker;
}

// ---------- 主流程 ----------
async function run() {
  if (!canvasImg) return;
  $("#scanImg").src = $("#preview").src;
  const steps = [...document.querySelectorAll("#steps li")];
  steps.forEach((s) => s.classList.remove("done"));
  show("loading");
  try {
    const lmk = await getLandmarker();
    steps[0].classList.add("done");
    const res = lmk.detect(canvasImg);
    const faces = res.faceLandmarks || [];
    if (faces.length === 0) throw new Error("没有识别到人脸，请换一张清晰的正脸照");
    if (faces.length > 1) throw new Error("照片里有多张脸，请上传单人照");
    await sleep(400); steps[1].classList.add("done");

    const m = measure(faces[0], canvasImg);
    if (m.quality.issues.length) throw new Error(m.quality.issues.join("<br>"));
    await sleep(400); steps[2].classList.add("done");
    if (m.skin && (m.skin.L < 25 || m.skin.L > 93)) m.lightWarn = true;
    await sleep(400); steps[3].classList.add("done");

    const report = build(m);
    await sleep(400); steps[4].classList.add("done");
    window.__report = report; // 方便调试
    render(report);
    show("report");
  } catch (err) {
    console.error(err);
    show("home");
    showErr(err && err.message ? err.message : `出错了（${err && err.type ? "资源加载失败：" + ((err.target && (err.target.src || err.target.href)) || err.type) : String(err)}），请刷新后重试`);
  }
}

function build(m) {
  const c = classify(m, user);
  const style = styleOf(c, user);
  const sc = scores(m);
  const season = SEASON[c.season];
  return { m, c, style, sc, season, feats: features(m, c, user), shape: shapeInfo(c, user), skin: skinInfo(m, c, user), mk: makeup(m, c, user, season), age: ageTips(c, user), head: headline(sc, style, c) };
}

// ---------- 渲染报告 ----------
const li = (arr) => `<ul>${arr.filter(Boolean).map((x) => `<li>${x}</li>`).join("")}</ul>`;
const tags = (arr, cls = "") => `<div class="tags">${arr.map((t) => `<span class="tag ${cls}">${t}</span>`).join("")}</div>`;

function render(R) {
  const { m, c, style, sc, season } = R;
  const F = user.gender === "f";
  const avatar = cropFace(m, 240).toDataURL("image/jpeg", 0.9);
  const vol = ["小", "中", "大"], lin = ["曲", "中", "直"];
  const grid = STYLE_GRID(c);

  $("#report").innerHTML = `
  <div class="r-head">
    <div class="brand">YANJIUSUO · FACE LAB</div>
    <img class="avatar" src="${avatar}" alt="" />
    <div class="score">${sc.total}<small> / 100</small></div>
    <div class="style-name">${style.n}</div>
    <div class="headline">${R.head}</div>
    <div class="note">评分 = 6 项面部比例的实测结果加权，详见下方「测量数据」</div>
  </div>

  ${m.smiling || m.lightWarn || m.quality.slightTurn ? `<div class="sec"><p>⚠️ ${m.smiling ? "照片是张嘴或大笑状态，嘴唇和下庭数据可能有偏差。" : ""}${m.quality.slightTurn ? "脸略微侧向一边，对称度和脸宽数据可能有偏差。" : ""}${m.lightWarn ? "光线偏暗或过曝，肤色判断可能有偏差。" : ""}建议用自然光下的闭嘴正脸照重测一次。</p></div>` : ""}

  <div class="sec">
    <h2><i>优</i>你的三大优势</h2>
    ${sc.top.map((it, i) => `<div class="strength"><b>${i + 1}</b><p>${STRENGTH_TEXT(it.key, m)}</p></div>`).join("")}
  </div>

  <div class="sec">
    <h2><i>测</i>测量数据</h2>
    <canvas id="measureCanvas"></canvas>
    <div class="data">横线 = 三庭分界（发际线以识别上缘估算），竖线 = 五眼分界，中间虚线 = 面部中线</div>
    ${sc.items.map((it) => `
      <div class="bar">
        <div class="bar-top"><span>${it.name}</span><span>${it.score}</span></div>
        <div class="track"><div class="fill" style="width:${it.score}%"></div></div>
        <small>实测：${it.measured}｜理想：${it.ideal}</small>
      </div>`).join("")}
  </div>

  <div class="sec">
    <h2><i>型</i>风格定位</h2>
    ${tags([style.n], "dark")}
    <p>${style.d}</p>
    <h3>你的位置：${vol[c.volume]}量感 × ${lin[c.line]}线条</h3>
    <div class="grid9">${grid}</div>
    <div class="data">量感 = 五官大小与面部的比例（指数 ${c.sizeIndex.toFixed(2)}）；曲直 = 脸型、眼型、眉形的线条倾向（${c.curveIndex > 0 ? "偏曲" : c.curveIndex < 0 ? "偏直" : "居中"}）</div>
    <h3>同风格参考</h3>
    <p>${style.ref.join("、")}<br><small style="color:var(--muted)">（指整体风格同类，不代表长相相似）</small></p>
  </div>

  <div class="sec">
    <h2><i>骨</i>脸型与骨相</h2>
    ${tags([c.shape, c.chin])}
    <p>${R.shape.good}</p>
    <div class="kv" style="margin-top:10px">
      <div><small>长宽比</small><b>${m.face.LW.toFixed(2)}</b></div>
      <div><small>下颌宽 / 脸宽</small><b>${Math.round(m.face.jawRatio * 100)}%</b></div>
      <div><small>额宽 / 脸宽</small><b>${Math.round(m.face.foreRatio * 100)}%</b></div>
      <div><small>下巴宽 / 脸宽</small><b>${Math.round(m.face.chinRatio * 100)}%</b></div>
    </div>
  </div>

  <div class="sec">
    <h2><i>五</i>五官逐项分析</h2>
    ${R.feats.map((f) => `
      <div class="feat">
        <h4>${f.name}</h4>
        ${tags(f.tags)}
        <div class="data">${f.data}</div>
        <h3>亮点</h3>${li(f.good)}
        <h3>建议</h3>${li(f.tips)}
      </div>`).join("")}
  </div>

  ${R.skin ? `
  <div class="sec">
    <h2><i>色</i>肤色与色彩季型</h2>
    <p><span class="skin-dot" style="background:${m.skin.hex}"></span> 你的肤色取样</p>
    <div class="kv" style="margin-top:10px">${R.skin.rows.map(([k, v]) => `<div><small>${k}</small><b>${v}</b></div>`).join("")}</div>
    <div class="data">${R.skin.data}</div>
    <h3>${season.name}</h3>
    <p>${season.desc}</p>
    <div class="swatches">${season.good.map(([n, h]) => `<div class="sw"><span style="background:${h}"></span>${n}</div>`).join("")}</div>
    <p><b>尽量避开：</b>${season.avoid.join("、")}</p>
    <p><b>适合发色：</b>${season.hairColor}</p>
    <h3>护理建议</h3>${li(R.skin.care)}
  </div>` : ""}

  <div class="sec">
    <h2><i>${F ? "妆" : "理"}</i>${F ? "专属妆容方案" : "形象打理方案"}</h2>
    ${R.mk.map((g) => `<h3>${g.t}</h3>${li(g.items)}`).join("")}
  </div>

  <div class="sec">
    <h2><i>发</i>发型与配饰</h2>
    <h3>适合「${c.shape}」的发型</h3>${li(R.shape.hair)}
    ${F && R.shape.ear ? `<h3>耳饰</h3><p>${R.shape.ear}</p>` : ""}
    <h3>领型</h3><p>${R.shape.neck}</p>
    ${!F ? `<h3>眼镜框</h3><p>${R.shape.glasses}</p>` : ""}
  </div>

  <div class="sec">
    <h2><i>龄</i>${R.age.t}</h2>
    ${li(R.age.items)}
  </div>

  <div class="sec">
    <h2><i>进</i>还能更好看的地方</h2>
    ${li(sc.low.map((it) => IMPROVE_TEXT(it.key, m, F)))}
  </div>

  <button class="btn primary" id="posterBtn">生成分享海报</button>
  <button class="btn ghost" id="againBtn">换张照片重测</button>

  <div class="sec cta">
    <h2>${PROMO.title}</h2>
    <p>${PROMO.text}</p>
    <button class="btn primary">${PROMO.button}</button>
  </div>

  <p class="foot">评分基于面部比例的几何测量，只反映"比例与标准值的接近程度"，不代表个人魅力和价值。<br>照片只在本机分析，不会上传或保存。</p>
  `;

  drawMeasure($("#measureCanvas"), m);
  $("#posterBtn").onclick = () => makePoster(R, avatar);
  $("#againBtn").onclick = () => show("home");
}

import * as C from "./content.js";
function STRENGTH_TEXT(key, m) { return C.__strength(key, m); }
function IMPROVE_TEXT(key, m, F) { return C.__improve(key, m, F); }

function STYLE_GRID(c) {
  const names = C.__styleNames(user);
  const lin = ["曲", "中", "直"], vol = ["小", "中", "大"];
  let h = `<div class="ax"></div>${lin.map((l) => `<div class="ax">${l}</div>`).join("")}`;
  for (let v = 0; v < 3; v++) {
    h += `<div class="ax">${vol[v]}</div>`;
    for (let l = 0; l < 3; l++) h += `<div class="${v === c.volume && l === c.line ? "me" : ""}">${names[v][l]}</div>`;
  }
  return h;
}

// ---------- 测量图 ----------
function faceBox(m, pad = 0.35) {
  const p = m.pts;
  const x0 = p[234].x, x1 = p[454].x, y0 = p[10].y, y1 = p[152].y;
  const w = x1 - x0, h = y1 - y0;
  const s = Math.max(w, h) * (1 + pad * 2);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  return { x: cx - s / 2, y: cy - s / 2, s };
}
function cropFace(m, size) {
  const b = faceBox(m, 0.25);
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#fbf5ef"; ctx.fillRect(0, 0, size, size);
  ctx.drawImage(canvasImg, b.x, b.y, b.s, b.s, 0, 0, size, size);
  return c;
}
function drawMeasure(cv, m) {
  const S = 640;
  cv.width = cv.height = S;
  const ctx = cv.getContext("2d");
  const b = faceBox(m, 0.18);
  ctx.fillStyle = "#fbf5ef"; ctx.fillRect(0, 0, S, S);
  ctx.drawImage(canvasImg, b.x, b.y, b.s, b.s, 0, 0, S, S);
  ctx.fillStyle = "rgba(43,34,48,.25)"; ctx.fillRect(0, 0, S, S);
  const T = (pt) => ({ x: ((pt.x - b.x) / b.s) * S, y: ((pt.y - b.y) / b.s) * S });
  const p = Object.fromEntries(Object.entries(m.pts).map(([k, v]) => [k, T(v)]));
  const L = p[234].x - 10, R = p[454].x + 10;
  const browY = (p[105].y + p[334].y + p[52].y + p[282].y) / 4;

  ctx.lineWidth = 2; ctx.font = "bold 18px sans-serif";
  ctx.strokeStyle = "#ffd5db"; ctx.fillStyle = "#fff";
  const ys = [[p[10].y, "上庭"], [browY, "中庭"], [p[2].y, "下庭"], [p[152].y, ""]];
  ys.forEach(([y, t], k) => {
    ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(R, y); ctx.stroke();
    if (t) ctx.fillText(t, Math.min(R + 6, S - 40), (y + ys[k + 1][0]) / 2 + 6);
  });
  ctx.strokeStyle = "#c8566b"; ctx.lineWidth = 2;
  [234, 33, 133, 362, 263, 454].forEach((i) => { ctx.beginPath(); ctx.moveTo(p[i].x, p[10].y - 6); ctx.lineTo(p[i].x, p[2].y); ctx.stroke(); });
  ctx.setLineDash([6, 6]); ctx.strokeStyle = "#fff";
  ctx.beginPath(); ctx.moveTo(p[10].x, p[10].y - 20); ctx.lineTo(p[152].x, p[152].y + 20); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = "#c8566b";
  [64, 294, 61, 291, 172, 397, 13, 14].forEach((i) => { ctx.beginPath(); ctx.arc(p[i].x, p[i].y, 4, 0, 7); ctx.fill(); });
  ctx.strokeStyle = "#c8566b";
  ctx.beginPath(); ctx.moveTo(p[172].x, p[172].y); ctx.lineTo(p[397].x, p[397].y); ctx.stroke();
}

// ---------- 分享海报 ----------
function makePoster(R, avatarSrc) {
  const cv = $("#posterCanvas"), ctx = cv.getContext("2d");
  const W = 750, H = 1334;
  ctx.fillStyle = "#fbf5ef"; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#2b2230"; ctx.fillRect(0, 0, W, 640);
  ctx.textAlign = "center";
  ctx.fillStyle = "#c8566b"; ctx.font = "bold 24px sans-serif"; ctx.fillText("YANJIUSUO · FACE LAB", W / 2, 70);
  const av = new Image();
  av.onload = () => {
    ctx.save(); ctx.beginPath(); ctx.arc(W / 2, 230, 120, 0, 7); ctx.clip();
    ctx.drawImage(av, W / 2 - 120, 110, 240, 240); ctx.restore();
    ctx.strokeStyle = "#c8566b"; ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(W / 2, 230, 124, 0, 7); ctx.stroke();

    ctx.fillStyle = "#fff"; ctx.font = "bold 130px sans-serif"; ctx.fillText(R.sc.total, W / 2, 500);
    ctx.font = "30px sans-serif"; ctx.fillStyle = "#f0c9cf"; ctx.fillText("面部比例美学分", W / 2, 550);
    // 风格标签
    ctx.font = "bold 40px sans-serif";
    const tw = ctx.measureText(R.style.n).width + 60;
    ctx.fillStyle = "#c8566b"; roundRect(ctx, W / 2 - tw / 2, 580, tw, 70, 35); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.fillText(R.style.n, W / 2, 630);

    // 三大优势
    ctx.textAlign = "left"; ctx.fillStyle = "#2b2230"; ctx.font = "bold 36px sans-serif"; ctx.fillText("我的三大优势", 60, 730);
    ctx.font = "30px sans-serif";
    R.sc.top.forEach((it, i) => {
      ctx.fillStyle = "#c8566b"; ctx.beginPath(); ctx.arc(78, 790 + i * 64, 18, 0, 7); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.font = "bold 22px sans-serif"; ctx.fillText(i + 1, 71, 798 + i * 64);
      ctx.fillStyle = "#2b2230"; ctx.font = "30px sans-serif"; ctx.fillText(`${it.name}  ${it.score}分`, 112, 800 + i * 64);
    });
    // 色卡
    ctx.font = "bold 36px sans-serif"; ctx.fillText(`我的色彩：${R.season.name}`, 60, 1020);
    R.season.good.forEach(([n, h], i) => {
      ctx.fillStyle = h; roundRect(ctx, 60 + i * 128, 1045, 108, 80, 16); ctx.fill();
      ctx.strokeStyle = "#eee4dc"; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = "#8a7f88"; ctx.font = "22px sans-serif"; ctx.textAlign = "center"; ctx.fillText(n, 114 + i * 128, 1155); ctx.textAlign = "left";
    });
    // 引流
    ctx.fillStyle = "#2b2230"; ctx.fillRect(0, 1200, W, 134);
    ctx.fillStyle = "#fff"; ctx.font = "bold 34px sans-serif"; ctx.fillText(PROMO.posterLine, 60, 1262);
    ctx.fillStyle = "#f0c9cf"; ctx.font = "24px sans-serif"; ctx.fillText("真实测量三庭五眼 · 照片不上传", 60, 1302);
    ctx.fillStyle = "#fff"; roundRect(ctx, W - 160, 1215, 104, 104, 10); ctx.fill();
    ctx.fillStyle = "#8a7f88"; ctx.font = "20px sans-serif"; ctx.textAlign = "center"; ctx.fillText("二维码", W - 108, 1275);

    const url = cv.toDataURL("image/jpeg", 0.92);
    const wrap = document.createElement("div");
    wrap.className = "poster-wrap";
    wrap.innerHTML = `<img src="${url}" alt="海报" /><p>手机上长按图片保存 · 点空白处关闭</p><a class="btn primary" style="max-width:300px;text-align:center;text-decoration:none" download="颜究所报告.jpg" href="${url}">下载海报</a>`;
    wrap.onclick = (e) => { if (e.target === wrap) wrap.remove(); };
    document.body.appendChild(wrap);
  };
  av.src = avatarSrc;
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// 调试入口：直接用一张图片地址跑完整流程（测试用）
window.__testWith = async (src, gender = "f", age = "25") => {
  user.gender = gender; user.age = age;
  canvasImg = downscale(await loadImage(src), 1280);
  $("#preview").src = canvasImg.toDataURL("image/jpeg", 0.9);
  await run();
  return window.__report ? { score: window.__report.sc.total, style: window.__report.style.n, c: window.__report.c } : null;
};
