import { measure, LIP_OUTER, LIP_INNER } from "./analyze.js?v=14";
import { starMatch, regionScores, percentiles, rarity, pairCompare, RELATIONS, pastLife, ageLook, TRY } from "./fun.js?v=14";
import { tenScale, faceType, skinQuality } from "./extra.js?v=14";
import { classify, styleOf, scores, features, shapeInfo, SEASON, skinInfo, makeup, ageTips, headline } from "./content.js?v=14";

// 引流位：上架前改成你自己的店铺 / 服务信息
const PROMO = {
  title: "想要 1 对 1 形象改造方案？",
  text: "这里放你的业务入口：店铺口令、AI 改造效果图、1 对 1 形象咨询等。",
  button: "了解详情",
  posterLine: "小红书搜索「颜究所」测测你的脸",
};

const $ = (s) => document.querySelector(s);
// 女生粉紫、男生蓝青；画布（雷达、海报）也用同一套颜色
const THEMES = {
  f: { a: "#ff4f86", fill: "rgba(255,79,134,.25)", soft: "#ffe4ee", stops: ["#ff8fb1", "#ff5c8a", "#9b6bff"] },
  m: { a: "#2b7fff", fill: "rgba(43,127,255,.25)", soft: "#e2efff", stops: ["#3ddbc4", "#2fa8ff", "#4f63ff"] },
};
const TH = () => THEMES[user.gender] || THEMES.f;
function applyTheme() { document.body.classList.toggle("male", user.gender === "m"); }
const user = { gender: "f", age: "18" };
// 两档：基础版（1.99）只看分数、你是什么脸、三大优势、雷达和海报；完整版（9.9）全部模块。完整版页面会设置 window.__TIER = "full"
const isFull = () => window.__TIER === "full";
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
    applyTheme();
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
  const url = canvasImg.toDataURL("image/jpeg", 0.9);
  $("#preview").src = url; $("#previewBg").src = url;
  $("#preview").hidden = false; $("#previewBg").hidden = false; $("#changeTip").hidden = false;
  $("#uploadBox").classList.add("has-img");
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
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height; // 图片和画布都能用
  const k = Math.min(1, max / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  return c;
}

// ---------- 模型加载（打开页面就在后台开始，用户选照片时基本已下载完） ----------
const modelState = { pct: 0, ready: false, error: null };

function setModelStatus() {
  const el = $("#modelStatus");
  if (!el) return;
  if (modelState.error) el.textContent = "识别模型加载失败，点「生成我的美学报告」会自动重试";
  else if (modelState.ready) el.innerHTML = "✓ 识别模型已就绪，几秒就能出报告";
  else el.textContent = modelState.pct == null ? "识别模型准备中…（只有第一次需要）" : `识别模型准备中 ${modelState.pct}%（只有第一次需要）`;
  const s = document.querySelector("#steps li");
  if (s) s.textContent = modelState.ready || modelState.pct == null ? "加载面部识别模型" : `加载面部识别模型 ${modelState.pct}%`;
}

// 首选：Google 官方 @mediapipe/face_mesh（整包都在国内 npm 镜像上，6MB 约 1 秒下完）
// 关键点编号与新版完全一致（468 点 + 虹膜 10 点），测量代码无需改动
const FACEMESH = "https://registry.npmmirror.com/@mediapipe/face_mesh/0.4.1633559619/files/";

function loadScript(src) {
  return new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = src; s.crossOrigin = "anonymous";
    s.onload = res; s.onerror = () => rej(new Error("脚本加载失败：" + src.split("/").pop()));
    document.head.appendChild(s);
  });
}
const withTimeout = (p, ms, msg) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(msg)), ms))]);

async function loadFaceMesh() {
  if (!window.FaceMesh) await loadScript(FACEMESH + "face_mesh.js");
  const fm = new window.FaceMesh({ locateFile: (f) => FACEMESH + f });
  fm.setOptions({ maxNumFaces: 2, refineLandmarks: true, minDetectionConfidence: 0.5, minTrackingConfidence: 0.5, selfieMode: false });
  let pending = null;
  fm.onResults((r) => { if (pending) { const p = pending; pending = null; p(r.multiFaceLandmarks || []); } });
  await fm.initialize();
  return {
    source: "face_mesh@npmmirror",
    detect: (img) => new Promise((res, rej) => {
      pending = res;
      fm.reset(); // 每张照片独立识别，不沿用上一张的跟踪结果
      fm.send({ image: img }).catch(rej);
    }),
  };
}

// 备用：新版 tasks-vision，放在隐藏的小页面（backup.html）里运行，避免和 face_mesh 抢全局变量
// 模型文件放在本站，国内首次下载较慢，只在主引擎失败时才用
async function loadTasksVision() {
  const frame = document.createElement("iframe");
  frame.src = new URL("../backup.html?v=14", import.meta.url).href;
  frame.style.display = "none";
  document.body.appendChild(frame);
  const cw = frame.contentWindow;
  for (let i = 0; i < 200 && !(cw.ready && cw.init); i++) await sleep(100);
  if (!cw.init) throw new Error("备用引擎页面加载失败");
  await cw.init((p) => { modelState.pct = p; setModelStatus(); });
  return { source: "tasks-vision", detect: async (img) => cw.detect(img) };
}

async function loadModel() {
  modelState.error = null; modelState.pct = null; setModelStatus();
  let det;
  try {
    det = await withTimeout(loadFaceMesh(), 25000, "国内镜像加载超时");
  } catch (e) {
    console.warn("首选模型加载失败，改用备用模型", e);
    modelState.pct = 0; setModelStatus();
    det = await loadTasksVision();
  }
  // 热身：第一次识别要初始化好几秒，趁用户还在选照片时先空跑一次
  const warm = document.createElement("canvas");
  warm.width = warm.height = 256;
  const wctx = warm.getContext("2d");
  wctx.fillStyle = "#d8b49c"; wctx.fillRect(0, 0, 256, 256);
  try { await withTimeout(det.detect(warm), 15000, "热身超时"); } catch (e) { console.warn("热身失败（不影响使用）", e); }
  modelState.ready = true; modelState.pct = 100; setModelStatus();
  window.__modelReadyMs = Math.round(performance.now()); // 调试用：页面打开到模型就绪的毫秒数
  window.__modelSource = det.source;
  return det;
}

let modelPromise = loadModel().catch((e) => { modelState.error = e; setModelStatus(); throw e; });
modelPromise.catch(() => {}); // 先不报错，等用户点开始时再处理

async function getLandmarker() {
  if (landmarker) return landmarker;
  try {
    landmarker = await modelPromise;
  } catch {
    modelPromise = loadModel(); // 自动重试一次
    try { landmarker = await modelPromise; }
    catch (e) {
      throw new Error(`面部识别模型加载失败（${e && e.message ? e.message : e && e.type ? "资源加载错误：" + ((e.target && (e.target.src || e.target.href)) || e.type) : e}）。<br>请检查网络后刷新重试，或换用最新版 Chrome / Edge 浏览器。`);
    }
  }
  return landmarker;
}

// ---------- 识别不到时自动换方式重试 ----------
// 有些手机浏览器（强制深色模式、老内核）主模型会"看不到脸"，依次尝试：加边 → 缩小 → 备用引擎
function padCanvas(src, k) {
  const c = document.createElement("canvas");
  const px = Math.round(src.width * k), py = Math.round(src.height * k);
  c.width = src.width + px * 2; c.height = src.height + py * 2;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#e9e4df"; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(src, px, py);
  return c;
}
let backupPromise = null;
function getBackup() {
  if (!backupPromise) backupPromise = loadTasksVision().catch((e) => { backupPromise = null; throw e; });
  return backupPromise;
}
window.__tries = [];
async function detectRobust(img, onRetry) {
  const lmk = await getLandmarker();
  const tries = [["原图", lmk, () => img], ["加边", lmk, () => padCanvas(img, 0.3)], ["缩小", lmk, () => downscale(img, 640)]];
  const log = [];
  window.__tries = log;
  // 关键点是按识别用的那张图归一化的，换算回原图坐标，后面的测量和画图都用原图
  const toOrig = (faces, im) => {
    if (im.width === img.width && im.height === img.height) return faces;
    const sx = im.width / img.width, sy = im.height / img.height;
    if (Math.abs(sx - sy) < 0.01 && im.width < img.width) return faces; // 只是等比缩小，归一化坐标不变
    const px = (im.width - img.width) / 2, py = (im.height - img.height) / 2; // 加边
    return faces.map((f) => f.map((p) => ({ x: (p.x * im.width - px) / img.width, y: (p.y * im.height - py) / img.height, z: p.z })));
  };
  const attempt = async (name, det, mk) => {
    const im = mk();
    try {
      let faces = await withTimeout(det.detect(im), 30000, "识别超时");
      if (window.__forceMiss && window.__forceMiss.includes(name)) faces = []; // 测试用：模拟某一步识别不到
      log.push(`${name}:${faces.length}`);
      return faces.length ? { faces: toOrig(faces, im), img } : null;
    } catch (e) { log.push(`${name}:出错`); console.warn(name, e); return null; }
  };
  for (const [name, det, mk] of tries) {
    const r = await attempt(name, det, mk);
    if (r) return r;
    if (name === "原图" && onRetry) onRetry("换个方式再识别一次…");
  }
  if (lmk.source !== "tasks-vision") {
    if (onRetry) onRetry("正在启用备用识别引擎（第一次约需 30–60 秒）…");
    try {
      const bk = await getBackup();
      for (const [name, mk] of [["备用原图", () => img], ["备用加边", () => padCanvas(img, 0.3)]]) {
        const r = await attempt(name, bk, mk);
        if (r) return r;
      }
    } catch (e) { log.push("备用引擎加载失败"); console.warn(e); }
  }
  return { faces: [], img };
}
function techInfo(img) {
  let gl = "无";
  try { const c = document.createElement("canvas"); gl = c.getContext("webgl2") ? "WebGL2" : c.getContext("webgl") ? "WebGL1" : "无"; } catch {}
  return `技术信息：${window.__modelSource || "?"} · ${img.width}×${img.height} · ${gl} · ${window.__tries.join(" ")}`;
}
const NO_FACE = (img, who = "") => `没有在${who}照片里识别到人脸，请换一张清晰的正脸照。<br><small style="opacity:.75">如果照片很清楚还是不行，请换用手机自带浏览器或微信打开再试。<br>${techInfo(img)}</small>`;

// ---------- 主流程 ----------
async function run() {
  if (!canvasImg) return;
  $("#scanImg").src = $("#preview").src;
  const steps = [...document.querySelectorAll("#steps li")];
  steps.forEach((s) => s.classList.remove("done"));
  show("loading");
  try {
    await getLandmarker();
    steps[0].classList.add("done");
    const tDet = performance.now();
    const step2 = steps[1].textContent;
    const got = await detectRobust(canvasImg, (msg) => { steps[1].textContent = msg; });
    steps[1].textContent = step2;
    window.__detectMs = Math.round(performance.now() - tDet);
    const faces = got.faces;
    if (faces.length === 0) throw new Error(NO_FACE(canvasImg));
    canvasImg = got.img; // 如果是加边/缩小后识别成功，后面的测量和画图都用这张
    if (faces.length > 1) throw new Error("照片里有多张脸，请上传单人照");
    await sleep(250); steps[1].classList.add("done");

    const m = measure(faces[0], canvasImg);
    if (m.quality.issues.length) throw new Error(m.quality.issues.join("<br>"));
    await sleep(250); steps[2].classList.add("done");
    if (m.skin && (m.skin.L < 25 || m.skin.L > 93)) m.lightWarn = true;
    await sleep(250); steps[3].classList.add("done");

    const report = build(m);
    await sleep(250); steps[4].classList.add("done");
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
  const pcts = percentiles(sc);
  return { m, c, style, sc, season, pcts, rare: rarity(c, pcts), past: pastLife(c, user), ageL: ageLook(m, c, user), stars: starMatch(c, user, m), regions: regionScores(m, c, user), feats: features(m, c, user), shape: shapeInfo(c, user), skin: skinInfo(m, c, user), mk: makeup(m, c, user, season), age: ageTips(c, user), head: headline(sc, style, c), ten: tenScale(sc.total, user), face: faceType(m, c, user), skinQ: skinQuality(m, user) };
}

// ---------- 渲染报告 ----------
const li = (arr) => `<ul>${arr.filter(Boolean).map((x) => `<li>${x}</li>`).join("")}</ul>`;
const tags = (arr, cls = "") => `<div class="tags">${arr.map((t) => `<span class="tag ${cls}">${t}</span>`).join("")}</div>`;

function render(R) {
  applyTheme();
  const { m, c, style, sc, season } = R;
  const F = user.gender === "f";
  const T = +user.age < 18; // 18 岁以下：不出化妆内容、不出「情侣」
  const full = isFull();
  const avatar = cropFace(m, 240).toDataURL("image/jpeg", 0.9);
  const vol = ["小", "中", "大"], lin = ["曲", "中", "直"];
  const grid = STYLE_GRID(c);

  $("#report").innerHTML = `
  <div class="r-head">
    <div class="brand">YANJIUSUO · FACE LAB · ${full ? "完整版" : "基础版"}</div>
    <div class="who">
      <span>按</span>
      <div class="who-seg" data-k="gender">${[["f", "女生"], ["m", "男生"]].map(([v, t]) => `<button data-v="${v}" class="${user.gender === v ? "on" : ""}">${t}</button>`).join("")}</div>
      <div class="who-seg" data-k="age">${[["12", "18以下"], ["18", "18-24"], ["25", "25-34"], ["35", "35-44"], ["45", "45+"]].map(([v, t]) => `<button data-v="${v}" class="${user.age === v ? "on" : ""}">${t}</button>`).join("")}</div>
      <span>分析 · 选错了点一下就能换</span>
    </div>
    <img class="avatar" src="${avatar}" alt="" />
    <div class="score">${R.ten.ten}<small> / 10</small></div>
    <div class="rank">${R.ten.rank} · 超过约 ${R.ten.beat}% 的人</div>
    <div class="style-name">${style.n}</div>
    <div class="headline">${R.head}</div>
    <div class="note">十分制由 6 项面部比例的实测结果换算（百分制 ${sc.total} 分）${full ? "，详见下方「测量数据」" : ""}</div>
  </div>

  ${m.smiling || m.lightWarn || m.quality.slightTurn ? `<div class="sec"><p>⚠️ ${m.smiling ? "照片是张嘴或大笑状态，嘴唇和下庭数据可能有偏差。" : ""}${m.quality.slightTurn ? "脸略微侧向一边，对称度和脸宽数据可能有偏差。" : ""}${m.lightWarn ? "光线偏暗或过曝，肤色判断可能有偏差。" : ""}建议用自然光下的闭嘴正脸照重测一次。</p></div>` : ""}

  <div class="sec">
    <h2><i>优</i>你的三大优势</h2>
    ${sc.top.map((it, i) => `<div class="strength"><b>${i + 1}</b><p>${STRENGTH_TEXT(it.key, m)}</p></div>`).join("")}
  </div>

  <div class="sec fun">
    <h2><i>脸</i>你是什么脸</h2>
    <div class="ft-card"><span class="ft-no">${R.face.no}号</span><b>${R.face.name}</b><small>约 ${R.face.pct}% 的人是这个脸型</small></div>
    <p>${R.face.desc}。</p>
    ${full ? `
    ${R.face.attract ? `<p class="ft-attract">💗 易吸：${R.face.attract}</p>` : ""}
    <h3>为什么是这个脸型</h3><p>${R.face.why}</p>
    <h3>「5 秒自测」6 道题，你的答案是</h3>
    <div class="quiz-code">${R.face.quiz.code}</div>
    <div class="quiz">${R.face.quiz.items.map((x, i) => `<div><small>${i + 1}. ${x.q}</small><b>${x.ab}</b><span>${x.text}</span></div>`).join("")}</div>
    <div class="data">答案按你的实测比例自动判断，可以直接发到评论区和大家对答案。脸型按「五官量感 × 线条」划分，和下方风格定位对应，娱乐参考</div>
    ` : `<p class="locked">🔒 完整版解锁：为什么是这个脸型${T ? "" : "、易吸什么样的人"}、「5 秒自测」6 道题答案串</p>`}
  </div>

  <div class="sec fun">
    <h2><i>雷</i>五官雷达 · 稀有度</h2>
    <div class="rare rare-${R.rare.tier}">
      <div class="rare-tier">${R.rare.tier}</div>
      <div><b>${R.rare.label}</b><small>这种五官组合约每 ${R.rare.n} 人里有 1 个</small></div>
    </div>
    <p>${R.rare.desc}。${R.rare.rareLine}；${R.rare.topLine}。</p>
    <canvas id="radarCanvas"></canvas>
    <div class="data">雷达图每个角 = 这项比例超过约多少比例的人（越靠外越好）。按人群常见比例粗略估算，不是真实用户排名，娱乐参考</div>
  </div>

  ${full ? `
  <div class="sec fun">
    <h2><i>星</i>你的明星脸</h2>
    ${R.stars.map((s, i) => `
      <div class="star${i === 0 ? " first" : ""}">
        <div class="star-top"><b>${s.name}</b><span class="pct">${s.pct}%</span></div>
        <div class="track"><div class="fill" style="width:${s.pct}%"></div></div>
        <small>像在：${s.why.join(" · ")}<br>${s.desc}</small>
      </div>`).join("")}
    <div class="data">按脸型、眼型、五官量感、线条、唇形、眉形 6 项特征类型匹配，是"五官类型像"，不是"长得一模一样"，仅供娱乐</div>
  </div>

  <div class="sec fun">
    <h2><i>古</i>你的前世身份</h2>
    <div class="past">
      <small>${R.past.era}</small>
      <b>${R.past.who}</b>
      <p class="poem">${R.past.poem[0]}，<br>${R.past.poem[1]}</p>
    </div>
    <p>${R.past.why}</p>
    <div class="data">按风格类型 + 色彩季型匹配，纯属娱乐</div>
  </div>

  <div class="sec fun">
    <h2><i>地</i>放在不同地方的审美里</h2>
    <div class="regions">${R.regions.map((r) => `
      <div class="region${r.best ? " best" : ""}">
        ${r.best ? `<em>最吃香</em>` : ""}
        <small>${r.name}</small>
        <b>${r.score}</b>
        <p>${r.plus.join("<br>")}</p>
      </div>`).join("")}</div>
    <div class="data">${R.regions.map((r) => `${r.name}：${r.desc}`).join("<br>")}<br>分数由你的实测比例对照各地主流审美偏好计算，娱乐参考</div>
  </div>

  <div class="sec fun">
    <h2><i>岁</i>看起来几岁</h2>
    <div class="agebig"><small>你的五官看起来约</small><b>${R.ageL.look}<span>岁</span></b><p>${R.ageL.line}</p></div>
    ${R.ageL.young.length ? `<h3>你的减龄点</h3>${li(R.ageL.young)}` : ""}
    ${R.ageL.mature.length ? `<h3>成熟感来自</h3>${li(R.ageL.mature)}` : ""}
    <div class="data">按五官比例里常见的"显年轻特征"估算，发型、表情、光线都会影响，不是真实年龄判断，娱乐参考</div>
  </div>

  <div class="sec fun">
    <h2><i>试</i>${F && !T ? "妆容 · 色彩试色" : "色彩试衣"}</h2>
    <p>把颜色放在你脸下面，看哪个让脸更亮、更干净。带 × 的是不适合你的颜色，放在一起对比更明显。</p>
    <canvas id="tryCanvas"></canvas>
    <h3>衣服颜色</h3>
    <div class="try-row" data-k="drape">${[...season.good.map(([n, h]) => [n, h, false]), [...TRY[c.season].drapeBad, true]].map(([n, h, bad], i) => `<button data-v="${h}" class="${i === 0 ? "on" : ""}${bad ? " bad" : ""}"><span style="background:${h}"></span>${n}</button>`).join("")}</div>
    ${F && !T ? `<h3>口红 + 腮红</h3>
    <div class="try-row" data-k="lip"><button data-v="" class=""><span class="none"></span>素颜</button>${[...TRY[c.season].lips.map(([n, h]) => [n, h, false]), [...TRY[c.season].lipBad, true]].map(([n, h, bad], i) => `<button data-v="${h}" class="${i === 0 ? "on" : ""}${bad ? " bad" : ""}"><span style="background:${h}"></span>${n}</button>`).join("")}</div>` : ""}
    <div class="data">试色效果受照片光线和美颜影响，仅作对比参考</div>
  </div>

  <div class="sec fun" id="pairSec">
    <h2><i>合</i>${T ? "和闺蜜 / 好朋友比一比" : "和闺蜜 / 对象比一比"}</h2>
    <p>再传一张 TA 的正脸照，看看你们的五官有多像、哪里最互补。</p>
    <div class="seg pair-rel">${Object.entries(RELATIONS).filter(([k]) => !(T && k === "couple")).map(([k, r]) => `<button data-v="${k}" class="${k === (F ? "bestie" : "bro") ? "on" : ""}">${r.label}</button>`).join("")}</div>
    <label class="btn ghost pair-up">上传 TA 的照片<input type="file" accept="image/*" id="file2" hidden /></label>
    <div id="pairErr" class="err" hidden></div>
    <div id="pairOut"></div>
    <div class="data">TA 的照片同样只在本机分析，不上传、不保存</div>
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
  </div>

  <div class="sec">
    <h2><i>骨</i>脸型与骨相</h2>
    ${tags([c.disp.shape, c.disp.chin])}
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

  ${R.skinQ ? `
  <div class="sec">
    <h2><i>肤</i>肤质简析</h2>
    ${R.skinQ.rows.map((r) => `
      <div class="bar">
        <div class="bar-top"><span>${r.name}</span><span>${r.score}</span></div>
        <div class="track"><div class="fill" style="width:${r.score}%"></div></div>
        <small>${r.good}。${r.tip}</small>
      </div>`).join("")}
    <div class="data">按照片里两颊的明暗、纹理和高光粗略估算，光线、美颜和滤镜影响很大，不是皮肤检测，仅供参考</div>
  </div>` : ""}

  <div class="sec">
    <h2><i>${F && !T ? "妆" : "理"}</i>${F && !T ? "专属妆容方案" : "形象打理方案"}</h2>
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
    ${li(sc.low.map((it) => IMPROVE_TEXT(it.key, m, F, T)))}
  </div>
  ` : lockHTML(F, T)}

  <button class="btn primary" id="posterBtn">生成分享海报</button>
  <button class="btn ghost" id="againBtn">换张照片重测</button>

  <div class="sec cta">
    <h2>${PROMO.title}</h2>
    <p>${PROMO.text}</p>
    <button class="btn primary">${PROMO.button}</button>
  </div>

  <p class="foot">评分基于面部比例的几何测量，只反映"比例与标准值的接近程度"，不代表个人魅力和价值。<br>照片只在本机分析，不会上传或保存。<br><span style="opacity:.6">技术信息：模型就绪 ${((window.__modelReadyMs||0)/1000).toFixed(1)} 秒 · 识别 ${((window.__detectMs||0)/1000).toFixed(1)} 秒 · ${window.__modelSource||""}</span></p>
  `;

  drawRadar($("#radarCanvas"), R.pcts);
  if (full) {
    drawMeasure($("#measureCanvas"), m);
    setupTry(R, F && !T);
    setupPair(R, avatar);
  }
  $("#posterBtn").onclick = () => makePoster(R, avatar);
  $("#againBtn").onclick = () => show("home");
  // 报告里一键切换男女 / 年龄：直接用已测好的数据重新生成，不用重新识别
  document.querySelectorAll("#report .who-seg").forEach((seg) => {
    seg.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b || b.classList.contains("on")) return;
      user[seg.dataset.k] = b.dataset.v;
      document.querySelectorAll(`.seg[data-name="${seg.dataset.k}"] button`).forEach((x) => x.classList.toggle("on", x.dataset.v === b.dataset.v));
      const R2 = build(R.m);
      window.__report = R2;
      render(R2);
      window.scrollTo(0, 0);
    });
  });
}

// 基础版：列出完整版才有的内容
function lockHTML(F, T) {
  const items = [
    `「你是什么脸」完整解读${T ? "" : "（含易吸什么样的人）"} + 6 道题答案串`,
    "明星脸匹配", "古风前世身份", "放在不同地方的审美里", "看起来几岁",
    F && !T ? "口红、腮红、衣服颜色试色" : "衣服颜色试色",
    T ? "和闺蜜 / 好朋友合拍对比" : "和闺蜜 / 对象合拍对比",
    "测量图 + 五官逐项分析", "肤色季型 + 肤质简析",
    F && !T ? "专属妆容、发型、配饰方案" : "形象打理、发型、配饰方案",
  ];
  return `
  <div class="sec lock">
    <h2><i>锁</i>完整版还能看到</h2>
    <ul class="lock-list">${items.map((x) => `<li>${x}</li>`).join("")}</ul>
    <p>你现在看的是基础版。想看全部内容，请回到小红书笔记，点开商品选「完整版」。</p>
  </div>`;
}

// ---------- 色彩试衣 / 口红试色 ----------
function setupTry(R, withLip) {
  const state = { drape: R.season.good[0][1], lip: withLip ? TRY[R.c.season].lips[0][1] : "" };
  const redraw = () => drawTry($("#tryCanvas"), R, state);
  document.querySelectorAll("#report .try-row").forEach((row) => {
    row.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      row.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
      state[row.dataset.k] = b.dataset.v;
      redraw();
    });
  });
  redraw();
}
function drawTry(cv, R, st) {
  const { m } = R, S = 560;
  cv.width = cv.height = S;
  const ctx = cv.getContext("2d");
  const b = faceBox(m, 0.32);
  const T = (p) => ({ x: ((p.x - b.x) / b.s) * S, y: ((p.y - b.y) / b.s) * S });
  ctx.fillStyle = "#f3eee9"; ctx.fillRect(0, 0, S, S);
  ctx.drawImage(canvasImg, b.x, b.y, b.s, b.s, 0, 0, S, S);
  const P = Object.fromEntries(Object.entries(m.pts).map(([k, v]) => [k, T(v)]));
  const fw = P[454].x - P[234].x;
  if (st.lip) {
    // 腮红：苹果肌位置的柔和圆晕
    ctx.save(); ctx.globalCompositeOperation = "multiply";
    for (const [a, c2] of [[50, 205], [280, 425]]) {
      const x = (P[a].x + P[c2].x) / 2, y = (P[a].y + P[c2].y) / 2, r = fw * 0.13;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, hexA(TRY[R.c.season].blush, 0.45)); g.addColorStop(1, hexA(TRY[R.c.season].blush, 0));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    }
    ctx.restore();
    // 口红：外轮廓减去内轮廓（张嘴时不涂到牙齿）
    const path = new Path2D();
    [LIP_OUTER, LIP_INNER].forEach((ring) => { ring.forEach((i, k) => (k ? path.lineTo(P[i].x, P[i].y) : path.moveTo(P[i].x, P[i].y))); path.closePath(); });
    ctx.save(); ctx.filter = "blur(1.2px)";
    ctx.globalCompositeOperation = "multiply"; ctx.fillStyle = hexA(st.lip, 0.55); ctx.fill(path, "evenodd");
    ctx.globalCompositeOperation = "color"; ctx.fillStyle = hexA(st.lip, 0.35); ctx.fill(path, "evenodd");
    ctx.restore();
  }
  // 衣服颜色：下巴下方铺一块"布"
  const top = Math.min(S - 60, P[152].y + fw * 0.12);
  ctx.save();
  ctx.beginPath(); ctx.ellipse(S / 2, top + S * 0.55, S * 0.82, S * 0.55, 0, 0, Math.PI * 2);
  ctx.fillStyle = st.drape; ctx.shadowColor = "rgba(0,0,0,.25)"; ctx.shadowBlur = 18; ctx.fill();
  ctx.restore();
}
function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}

// ---------- 雷达图 ----------
function drawRadar(cv, pcts) {
  const S = 600, cx = S / 2, cy = S / 2 + 6, rMax = 190;
  cv.width = cv.height = S;
  const ctx = cv.getContext("2d");
  const n = pcts.length;
  const at = (i, r) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / n; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; };
  ctx.lineWidth = 2;
  [0.25, 0.5, 0.75, 1].forEach((k) => {
    ctx.beginPath();
    for (let i = 0; i < n; i++) { const [x, y] = at(i, rMax * k); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    ctx.closePath(); ctx.strokeStyle = "#eee4dc"; ctx.stroke();
  });
  for (let i = 0; i < n; i++) { const [x, y] = at(i, rMax); ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(x, y); ctx.strokeStyle = "#eee4dc"; ctx.stroke(); }
  ctx.beginPath();
  pcts.forEach((p, i) => { const [x, y] = at(i, rMax * Math.max(0.08, p.pct / 100)); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
  ctx.closePath(); ctx.fillStyle = TH().fill; ctx.fill(); ctx.strokeStyle = TH().a; ctx.lineWidth = 4; ctx.stroke();
  pcts.forEach((p, i) => {
    const [x, y] = at(i, rMax * Math.max(0.08, p.pct / 100));
    ctx.beginPath(); ctx.arc(x, y, 7, 0, 7); ctx.fillStyle = TH().a; ctx.fill();
    const [lx, ly] = at(i, rMax + 58);
    ctx.textAlign = "center"; ctx.fillStyle = "#2b2230"; ctx.font = "bold 28px sans-serif"; ctx.fillText(p.name, lx, ly - 4);
    ctx.fillStyle = TH().a; ctx.font = "bold 24px sans-serif"; ctx.fillText(`超 ${p.pct}%`, lx, ly + 26);
  });
}

// ---------- 闺蜜 / 情侣合拍 ----------
function setupPair(R, avatar) {
  let rel = user.gender === "f" ? "bestie" : "bro";
  let last = null; // 上一次 TA 的测量，切换关系时直接重算
  const seg = $("#pairSec .pair-rel");
  seg.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    seg.querySelectorAll("button").forEach((x) => x.classList.remove("on"));
    b.classList.add("on");
    rel = b.dataset.v;
    if (last) showPair(R, avatar, last, rel);
  });
  const err = (msg) => { const el = $("#pairErr"); el.innerHTML = msg; el.hidden = !msg; };
  $("#file2").addEventListener("change", async (e) => {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    err("");
    $("#pairOut").innerHTML = `<p class="pair-wait">正在分析 TA 的五官…</p>`;
    try {
      let img;
      try { img = await loadImage(URL.createObjectURL(f)); } catch { throw new Error("这张图片打不开，请换一张 JPG 或 PNG 格式的照片"); }
      const cimg0 = downscale(img, 1280);
      const got = await detectRobust(cimg0, (msg) => { $("#pairOut").innerHTML = `<p class="pair-wait">${msg}</p>`; });
      const faces = got.faces, cimg = got.img;
      if (faces.length === 0) throw new Error(NO_FACE(cimg0, " TA 的"));
      if (faces.length > 1) throw new Error("TA 的照片里有多张脸，请上传单人照");
      const m2 = measure(faces[0], cimg);
      if (m2.quality.issues.length) throw new Error(m2.quality.issues.join("<br>"));
      last = { m: m2, img: cimg };
      showPair(R, avatar, last, rel);
      $("#pairSec .pair-up").firstChild.textContent = "换一张 TA 的照片";
    } catch (ex) {
      console.error(ex);
      $("#pairOut").innerHTML = "";
      err(ex && ex.message ? ex.message : "出错了，请换一张照片重试");
    }
  });
}

function showPair(R, avatar, other, rel) {
  const g2 = RELATIONS[rel].gender(user.gender);
  const u2 = { gender: g2, age: user.age };
  const c2 = classify(other.m, u2);
  const style2 = styleOf(c2, u2);
  const P = pairCompare({ m: R.m, c: R.c }, { m: other.m, c: c2 }, rel);
  const av2 = cropFace(other.m, 240, other.img).toDataURL("image/jpeg", 0.9);
  $("#pairOut").innerHTML = `
    <div class="pair-card">
      <div class="pair-faces"><img src="${avatar}" alt="" /><span>${P.pct}%</span><img src="${av2}" alt="" /></div>
      <div class="pair-title">${P.title}</div>
      <div class="pair-styles"><span>你：${R.style.n}</span><span>TA：${style2.n}</span></div>
    </div>
    <h3>最像的地方</h3>${li(P.similar)}
    ${P.diffs.length ? `<h3>最互补的地方</h3>${li(P.diffs)}<p class="pair-note">差异不是坏事，站在一起反而更有层次感</p>` : `<h3>最互补的地方</h3><p>你们五官差异很小，几乎找不到明显的互补点</p>`}
    <button class="btn primary" id="pairPosterBtn">生成合拍海报</button>
    <div class="data">相似度按 12 项五官比例 + 5 项五官类型计算，娱乐参考</div>`;
  $("#pairPosterBtn").onclick = () => makePairPoster(P, avatar, av2, R.style.n, style2.n);
}

import * as C from "./content.js?v=14";
function STRENGTH_TEXT(key, m) { return C.__strength(key, m); }
function IMPROVE_TEXT(key, m, F, T) { return C.__improve(key, m, F, T); }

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
function cropFace(m, size, img = canvasImg) {
  const b = faceBox(m, 0.25);
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#fff5f1"; ctx.fillRect(0, 0, size, size);
  ctx.drawImage(img, b.x, b.y, b.s, b.s, 0, 0, size, size);
  return c;
}
function drawMeasure(cv, m) {
  const S = 640;
  cv.width = cv.height = S;
  const ctx = cv.getContext("2d");
  const b = faceBox(m, 0.18);
  ctx.fillStyle = "#fff5f1"; ctx.fillRect(0, 0, S, S);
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
  ctx.strokeStyle = TH().a; ctx.lineWidth = 2;
  [234, 33, 133, 362, 263, 454].forEach((i) => { ctx.beginPath(); ctx.moveTo(p[i].x, p[10].y - 6); ctx.lineTo(p[i].x, p[2].y); ctx.stroke(); });
  ctx.setLineDash([6, 6]); ctx.strokeStyle = "#fff";
  ctx.beginPath(); ctx.moveTo(p[10].x, p[10].y - 20); ctx.lineTo(p[152].x, p[152].y + 20); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = TH().a;
  [64, 294, 61, 291, 172, 397, 13, 14].forEach((i) => { ctx.beginPath(); ctx.arc(p[i].x, p[i].y, 4, 0, 7); ctx.fill(); });
  ctx.strokeStyle = TH().a;
  ctx.beginPath(); ctx.moveTo(p[172].x, p[172].y); ctx.lineTo(p[397].x, p[397].y); ctx.stroke();
}

// ---------- 分享海报 ----------
function makePoster(R, avatarSrc) {
  const cv = $("#posterCanvas"), ctx = cv.getContext("2d");
  const W = 750, H = 1334;
  ctx.fillStyle = "#fff5f1"; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = popGrad(ctx, W, 640); ctx.fillRect(0, 0, W, 640);
  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(255,255,255,.85)"; ctx.font = "bold 24px sans-serif"; ctx.fillText("YANJIUSUO · FACE LAB", W / 2, 70);
  const av = new Image();
  av.onload = () => {
    ctx.save(); ctx.beginPath(); ctx.arc(W / 2, 230, 120, 0, 7); ctx.clip();
    ctx.drawImage(av, W / 2 - 120, 110, 240, 240); ctx.restore();
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(W / 2, 230, 124, 0, 7); ctx.stroke();

    ctx.fillStyle = "#fff"; ctx.font = "bold 130px sans-serif"; ctx.fillText(R.ten.ten, W / 2, 500);
    ctx.font = "30px sans-serif"; ctx.fillStyle = "rgba(255,255,255,.9)"; ctx.fillText(`${R.ten.rank} · 超过约 ${R.ten.beat}% 的人`, W / 2, 550);
    // 风格标签
    ctx.font = "bold 40px sans-serif";
    const tw = ctx.measureText(R.style.n).width + 60;
    ctx.fillStyle = "#fff"; roundRect(ctx, W / 2 - tw / 2, 580, tw, 70, 35); ctx.fill();
    ctx.fillStyle = TH().a; ctx.fillText(R.style.n, W / 2, 630);

    // 三大优势
    ctx.textAlign = "left"; ctx.fillStyle = "#2b2230"; ctx.font = "bold 36px sans-serif"; ctx.fillText("我的三大优势", 60, 715);
    ctx.font = "30px sans-serif";
    R.sc.top.forEach((it, i) => {
      ctx.fillStyle = TH().a; ctx.beginPath(); ctx.arc(78, 762 + i * 56, 18, 0, 7); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.font = "bold 22px sans-serif"; ctx.fillText(i + 1, 71, 770 + i * 56);
      ctx.fillStyle = "#2b2230"; ctx.font = "30px sans-serif"; ctx.fillText(`${it.name}  ${it.score}分`, 112, 772 + i * 56);
    });
    // 好玩模块一句话
    ctx.fillStyle = TH().soft; roundRect(ctx, 40, 912, W - 80, 64, 32); ctx.fill();
    ctx.fillStyle = TH().a; ctx.font = "bold 28px sans-serif"; ctx.textAlign = "center";
    ctx.fillText(isFull() ? `${R.face.no}号 ${R.face.name}  ·  明星脸：${R.stars[0].name} ${R.stars[0].pct}%` : `我是 ${R.face.no} 号「${R.face.name}」  ·  稀有度：${R.rare.label}`, W / 2, 954);
    ctx.textAlign = "left";
    // 色卡
    ctx.fillStyle = "#2b2230"; ctx.font = "bold 36px sans-serif"; ctx.fillText(`我的色彩：${R.season.name}`, 60, 1036);
    R.season.good.forEach(([n, h], i) => {
      ctx.fillStyle = h; roundRect(ctx, 60 + i * 128, 1056, 108, 76, 16); ctx.fill();
      ctx.strokeStyle = "#eee4dc"; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = "#8a7f88"; ctx.font = "22px sans-serif"; ctx.textAlign = "center"; ctx.fillText(n, 114 + i * 128, 1162); ctx.textAlign = "left";
    });
    // 引流
    ctx.fillStyle = popGrad(ctx, W, 134, 1200); ctx.fillRect(0, 1200, W, 134);
    posterFooter(ctx, W, "真实测量三庭五眼 · 照片不上传");

    // 稀有度徽章（头像右上角）
    const tierColor = { R: "#8a7f88", SR: "#4a7bd0", SSR: "#d79a2b", UR: "#8e3fa8" }[R.rare.tier];
    ctx.fillStyle = tierColor; ctx.beginPath(); ctx.arc(W / 2 + 112, 132, 46, 0, 7); ctx.fill();
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 5; ctx.stroke();
    ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.font = `bold ${R.rare.tier.length > 2 ? 30 : 36}px sans-serif`; ctx.fillText(R.rare.tier, W / 2 + 112, 128);
    ctx.font = "bold 18px sans-serif"; ctx.fillText(R.rare.label, W / 2 + 112, 154);

    showPosterImage(cv.toDataURL("image/jpeg", 0.92), "颜究所报告.jpg");
  };
  av.src = avatarSrc;
}
function showPosterImage(url, name) {
  const wrap = document.createElement("div");
  wrap.className = "poster-wrap";
  wrap.innerHTML = `<img src="${url}" alt="海报" /><p>手机上长按图片保存 · 点空白处关闭</p><a class="btn primary" style="max-width:300px;text-align:center;text-decoration:none" download="${name}" href="${url}">下载海报</a>`;
  wrap.onclick = (e) => { if (e.target === wrap) wrap.remove(); };
  document.body.appendChild(wrap);
}

// ---------- 合拍海报 ----------
async function makePairPoster(P, avA, avB, styleA, styleB) {
  const cv = $("#posterCanvas"), ctx = cv.getContext("2d");
  const W = 750, H = 1334;
  cv.width = W; cv.height = H;
  const [ia, ib] = await Promise.all([loadImage(avA), loadImage(avB)]);
  ctx.fillStyle = "#fff5f1"; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = popGrad(ctx, W, 700); ctx.fillRect(0, 0, W, 700);
  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(255,255,255,.85)"; ctx.font = "bold 24px sans-serif"; ctx.fillText("YANJIUSUO · FACE LAB", W / 2, 70);
  ctx.fillStyle = "rgba(255,255,255,.9)"; ctx.font = "30px sans-serif"; ctx.fillText(`${P.rel}五官相似度`, W / 2, 130);
  const face = (img, x) => {
    ctx.save(); ctx.beginPath(); ctx.arc(x, 300, 115, 0, 7); ctx.clip();
    ctx.drawImage(img, x - 115, 185, 230, 230); ctx.restore();
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(x, 300, 119, 0, 7); ctx.stroke();
  };
  face(ia, 220); face(ib, 530);
  ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(W / 2, 300, 40, 0, 7); ctx.fill();
  ctx.fillStyle = TH().a; ctx.font = "bold 40px sans-serif"; ctx.fillText("♥", W / 2, 314);
  ctx.fillStyle = "rgba(255,255,255,.9)"; ctx.font = "24px sans-serif";
  ctx.fillText(styleA, 220, 458); ctx.fillText(styleB, 530, 458);
  ctx.fillStyle = "#fff"; ctx.font = "bold 130px sans-serif"; ctx.fillText(`${P.pct}%`, W / 2, 600);
  ctx.font = "bold 40px sans-serif";
  const tw = ctx.measureText(P.title).width + 60;
  ctx.fillStyle = "#fff"; roundRect(ctx, W / 2 - tw / 2, 630, tw, 70, 35); ctx.fill();
  ctx.fillStyle = TH().a; ctx.fillText(P.title, W / 2, 680);

  ctx.textAlign = "left";
  ctx.fillStyle = "#2b2230"; ctx.font = "bold 36px sans-serif"; ctx.fillText("最像的地方", 60, 790);
  P.similar.forEach((t, i) => {
    ctx.fillStyle = TH().a; ctx.beginPath(); ctx.arc(78, 838 + i * 56, 10, 0, 7); ctx.fill();
    ctx.fillStyle = "#2b2230"; ctx.font = "30px sans-serif"; ctx.fillText(t, 104, 848 + i * 56);
  });
  if (P.diffs.length) {
    ctx.fillStyle = "#2b2230"; ctx.font = "bold 36px sans-serif"; ctx.fillText("最互补的地方", 60, 1052);
    P.diffs.forEach((t, i) => {
      ctx.fillStyle = "#8a7f88"; ctx.beginPath(); ctx.arc(78, 1098 + i * 52, 10, 0, 7); ctx.fill();
      ctx.fillStyle = "#2b2230"; ctx.font = "28px sans-serif"; ctx.fillText(t, 104, 1108 + i * 52);
    });
  }
  ctx.fillStyle = popGrad(ctx, W, 134, 1200); ctx.fillRect(0, 1200, W, 134);
  posterFooter(ctx, W, "和你的TA测测有多像 · 照片不上传");
  showPosterImage(cv.toDataURL("image/jpeg", 0.92), "颜究所合拍.jpg");
}
// 海报底部：两行文字居中，主标题两侧加细线
function posterFooter(ctx, W, sub) {
  ctx.save();
  ctx.textAlign = "center";
  ctx.fillStyle = "#fff"; ctx.font = "bold 36px sans-serif";
  ctx.fillText(PROMO.posterLine, W / 2, 1258);
  const half = ctx.measureText(PROMO.posterLine).width / 2;
  ctx.strokeStyle = "rgba(255,255,255,.6)"; ctx.lineWidth = 2;
  for (const dir of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(W / 2 + dir * (half + 22), 1246); ctx.lineTo(W / 2 + dir * (half + 72), 1246); ctx.stroke();
  }
  ctx.fillStyle = "rgba(255,255,255,.9)"; ctx.font = "24px sans-serif";
  ctx.fillText(sub, W / 2, 1302);
  ctx.restore();
}
function popGrad(ctx, w, h, y0 = 0) {
  const g = ctx.createLinearGradient(0, y0, w, y0 + h);
  const [c0, c1, c2] = TH().stops;
  g.addColorStop(0, c0); g.addColorStop(0.42, c1); g.addColorStop(1, c2);
  return g;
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
