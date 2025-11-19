// 逆転チュートリアル裁判 - CSVシナリオ＋CSV証拠品＋表情指定対応版

const lifeMax = 5;
let life = lifeMax;

const state = {
  sceneId: "intro",
  lineIndex: 0,
};

let scenes = {};      // scenario.csv から構築
let evidences = [];   // evidence.csv から構築

// --- DOM 取得 ---
const nameBox = document.getElementById("name-box");
const messageText = document.getElementById("message-text");
const choiceBox = document.getElementById("choice-box");
const nextButton = document.getElementById("btn-next");
const restartButton = document.getElementById("btn-restart");
const phaseLabel = document.getElementById("phase-label");
const lifeFill = document.getElementById("life-bar-fill");
const leftImg = document.getElementById("char-left-img");
const rightImg = document.getElementById("char-right-img");

const evidenceButton = document.getElementById("btn-evidence");
const evidenceOverlay = document.getElementById("evidence-overlay");
const evidenceCloseButton = document.getElementById("btn-evidence-close");
const evidenceGrid = document.getElementById("evidence-grid");
const evidenceDetailName = document.getElementById("evidence-detail-name");
const evidenceDetailText = document.getElementById("evidence-detail-text");

const fadeLayer = document.getElementById("screen-fade");

let lastEvidenceId = null;

// =============================
// ユーティリティ
// =============================

// 超シンプル CSV パーサ
// ・1行目をヘッダとして使用
// ・カンマで split するだけ（ダブルクォートやカンマ埋め込みは非対応）
// ・空行は無視
function parseCsv(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (!lines.length) return [];
  const headers = lines[0].split(",").map((h) => h.trim());
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(",");
    if (cols.length === 1 && cols[0].trim() === "") continue;
    const row = {};
    headers.forEach((h, idx) => {
      row[h] = (cols[idx] || "").trim();
    });
    rows.push(row);
  }
  return rows;
}

// "\n" を本物の改行に変換
function unescapeNewlines(str) {
  if (!str) return "";
  return str.replace(/\\n/g, "\n");
}

// =============================
// CSV ロード
// =============================

async function loadEvidenceFromCsv() {
  const res = await fetch("evidence.csv");
  if (!res.ok) {
    console.error("evidence.csv の読み込みに失敗しました");
    evidences = [];
    return;
  }
  const text = await res.text();
  const rows = parseCsv(text);

  evidences = rows
    .map((r) => ({
      id: r.id,
      name: r.name,
      img: r.img,
      description: r.description,
    }))
    .filter((e) => e.id);
}

async function loadScenarioFromCsv() {
  const res = await fetch("scenario.csv");
  if (!res.ok) {
    console.error("scenario.csv の読み込みに失敗しました");
    scenes = {};
    return;
  }
  const text = await res.text();
  const rows = parseCsv(text);

  const byScene = {};

  for (const r of rows) {
    const sceneId = r.scene_id;
    if (!sceneId) continue;
    const order = Number(r.order) || 0;
    const type = r.type || "line";

    if (!byScene[sceneId]) byScene[sceneId] = [];

    if (type === "choice") {
      const options = [];
      if (r.opt1_label) {
        options.push({
          label: r.opt1_label,
          nextScene: r.opt1_next,
          correct: r.opt1_correct === "true",
        });
      }
      if (r.opt2_label) {
        options.push({
          label: r.opt2_label,
          nextScene: r.opt2_next,
          correct: r.opt2_correct === "true",
        });
      }
      if (r.opt3_label) {
        options.push({
          label: r.opt3_label,
          nextScene: r.opt3_next,
          correct: r.opt3_correct === "true",
        });
      }

      byScene[sceneId].push({
        _order: order,
        type: "choice",
        charKey: r.char || "",       // ここは空でOK
        speaker: r.speaker || "",
        phase: r.phase || "",
        text: r.text || "",
        expression: r.expression || "",
        options,
      });
    } else {
      byScene[sceneId].push({
        _order: order,
        type: "line",
        charKey: r.char || "",
        speaker: r.speaker || "",
        phase: r.phase || "",
        text: r.text || "",
        expression: r.expression || "",
        onNextScene: r.onNextScene || "",
      });
    }
  }

  scenes = {};
  Object.entries(byScene).forEach(([sceneId, arr]) => {
    scenes[sceneId] = arr.sort((a, b) => a._order - b._order);
  });
}

// =============================
// 信用度まわり
// =============================

function updateLifeBar() {
  const ratio = life / lifeMax;
  lifeFill.style.width = `${ratio * 100}%`;
}

function setLife(value) {
  life = Math.max(0, Math.min(lifeMax, value));
  updateLifeBar();

  if (life === 0 && state.sceneId !== "gameover") {
    state.sceneId = "gameover";
    state.lineIndex = 0;
    renderCurrentLine();
  }
}

function resetGame() {
  life = lifeMax;
  updateLifeBar();
  state.sceneId = "intro";
  state.lineIndex = 0;
  renderCurrentLine();
}

// =============================
// 現在シーン
// =============================

function getCurrentScene() {
  return scenes[state.sceneId];
}

function getCurrentLine() {
  const scene = getCurrentScene();
  if (!scene) return null;
  return scene[state.lineIndex] || null;
}

// =============================
// 証拠品 UI
// =============================

function buildEvidenceUI() {
  evidenceGrid.innerHTML = "";
  evidences.forEach((ev) => {
    const item = document.createElement("button");
    item.className = "evidence-item";
    item.dataset.id = ev.id;

    const img = document.createElement("img");
    img.src = ev.img;
    img.alt = ev.name;

    const name = document.createElement("div");
    name.className = "evidence-item-name";
    name.textContent = ev.name;

    item.appendChild(img);
    item.appendChild(name);

    item.addEventListener("click", () => {
      selectEvidence(ev.id);
    });

    evidenceGrid.appendChild(item);
  });

  if (evidences.length > 0) {
    selectEvidence(evidences[0].id);
  } else {
    evidenceDetailName.textContent = "証拠品なし";
    evidenceDetailText.textContent = "";
  }
}

function selectEvidence(id) {
  lastEvidenceId = id;
  const ev = evidences.find((e) => e.id === id);
  if (!ev) return;

  document.querySelectorAll(".evidence-item").forEach((el) => {
    el.classList.toggle("active", el.dataset.id === id);
  });

  evidenceDetailName.textContent = ev.name;
  evidenceDetailText.textContent = unescapeNewlines(ev.description);
}

function openEvidenceWindow() {
  evidenceOverlay.classList.remove("hidden");
  nextButton.disabled = true;
  if (!lastEvidenceId && evidences.length > 0) {
    selectEvidence(evidences[0].id);
  }
}

function closeEvidenceWindow() {
  evidenceOverlay.classList.add("hidden");
  nextButton.disabled = false;
}

// =============================
// フェード演出
// =============================

function fadeInFromBlack() {
  if (!fadeLayer) return;
  fadeLayer.classList.remove("fade-hidden");
  requestAnimationFrame(() => {
    fadeLayer.classList.add("fade-hidden");
  });
}

function fadeOutToBlack(onComplete) {
  if (!fadeLayer) {
    if (onComplete) onComplete();
    return;
  }
  fadeLayer.classList.remove("fade-hidden");
  const handler = () => {
    fadeLayer.removeEventListener("transitionend", handler);
    if (onComplete) onComplete();
  };
  fadeLayer.addEventListener("transitionend", handler);
}

// =============================
// キャラクター画像割り当て（char + expression）
// =============================

// charKey: defense / assistant / prosecutor / judge / owner / defendant
// expression: normal / angry / shout ... （フォルダ内ファイル名に対応）
function getCharacterSpec(charKey, expression) {
  if (!charKey) {
    return { side: "none", img: null };
  }
  const expr = expression || "normal";
  const base = "assets/img";

  switch (charKey) {
    case "defense":
      return { side: "left", img: `${base}/defense/${expr}.png` };
    case "assistant":
      return { side: "left", img: `${base}/assistant/${expr}.png` };
    case "prosecutor":
      return { side: "right", img: `${base}/prosecutor/${expr}.png` };
    case "judge":
      return { side: "right", img: `${base}/judge/${expr}.png` };
    case "owner":
      return { side: "right", img: `${base}/owner/${expr}.png` };
    case "defendant":
      return { side: "left", img: `${base}/defendant/${expr}.png` };
    default:
      return { side: "none", img: null };
  }
}

// =============================
// 描画
// =============================

function renderCurrentLine() {
  const line = getCurrentLine();
  choiceBox.innerHTML = "";
  choiceBox.classList.add("hidden");
  nextButton.disabled = false;

  if (!line) {
    const scene = getCurrentScene();
    const last = scene && scene[scene.length - 1];
    if (last && last.onNextScene) {
      // クリア or ゲームオーバー 終端検出
      const isEnding =
        last.phase &&
        (last.phase.includes("クリア") || last.phase.includes("ゲームオーバー"));

      if (last.onNextScene === "intro" && isEnding) {
        fadeOutToBlack(() => {
          resetGame();
          fadeInFromBlack();
        });
        return;
      }

      state.sceneId = last.onNextScene;
      state.lineIndex = 0;
      renderCurrentLine();
      return;
    }
    nextButton.disabled = true;
    return;
  }

  if (line.phase) {
    phaseLabel.textContent = line.phase;
  }

  if (line.type === "line") {
    const spec = getCharacterSpec(line.charKey, line.expression);
    nameBox.textContent = line.speaker || "";

    if (spec.side === "left") {
      if (spec.img) {
        leftImg.src = spec.img;
      }
      leftImg.style.opacity = 1;
      rightImg.style.opacity = 0.4;
    } else if (spec.side === "right") {
      if (spec.img) {
        rightImg.src = spec.img;
      }
      leftImg.style.opacity = 0.4;
      rightImg.style.opacity = 1;
    } else {
      leftImg.style.opacity = 0.4;
      rightImg.style.opacity = 0.4;
    }

    messageText.textContent = unescapeNewlines(line.text);
  } else if (line.type === "choice") {
    nameBox.textContent = line.speaker || "";
    messageText.textContent = unescapeNewlines(line.text);
    choiceBox.classList.remove("hidden");
    choiceBox.innerHTML = "";
    line.options.forEach((opt) => {
      const btn = document.createElement("button");
      btn.className = "choice-button";
      btn.textContent = opt.label;
      btn.addEventListener("click", () => {
        if (!opt.correct) {
          setLife(life - 1);
        }
        if (life === 0) return;

        state.sceneId = opt.nextScene;
        state.lineIndex = 0;
        renderCurrentLine();
      });
      choiceBox.appendChild(btn);
    });
    nextButton.disabled = true;
  }
}

function advance() {
  const scene = getCurrentScene();
  const line = getCurrentLine();
  if (!scene || !line) return;

  if (line.onNextScene) {
    state.sceneId = line.onNextScene;
    state.lineIndex = 0;
  } else {
    state.lineIndex += 1;
  }
  renderCurrentLine();
}

// =============================
// イベント
// =============================

nextButton.addEventListener("click", advance);

restartButton.addEventListener("click", () => {
  fadeOutToBlack(() => {
    resetGame();
    fadeInFromBlack();
  });
});

evidenceButton.addEventListener("click", openEvidenceWindow);
evidenceCloseButton.addEventListener("click", closeEvidenceWindow);
evidenceOverlay.addEventListener("click", (e) => {
  if (e.target === evidenceOverlay) {
    closeEvidenceWindow();
  }
});

// =============================
// 初期化
// =============================

async function initGame() {
  try {
    await Promise.all([loadEvidenceFromCsv(), loadScenarioFromCsv()]);
  } catch (e) {
    console.error("CSVロード中にエラー", e);
  }
  buildEvidenceUI();
  resetGame();
  fadeInFromBlack();
}

initGame();
