import { referenceCategories, referenceSites } from "./referenceSites.js";

const DAY_NAMES = ["MON", "TUE", "WED", "THU", "FRI", "WEEKEND"];
const DESIGN_KEYWORD_PROMPT = [
  "你是资深 UI/视觉设计拆解师。请基于我上传的截图，输出可直接用于复刻界面的设计关键词和规格。",
  "",
  "不要评价好不好看，不要写抽象词。只提取能落地复刻的视觉事实。",
  "",
  "请按以下结构输出：",
  "1. 复刻关键词表：8-12 个关键词，每个关键词必须包含：关键词 / 类型 / 可复刻定义 / 检索英文词。",
  "2. 类型只能从这些里面选：布局结构、组件形态、字体层级、颜色、材质纹理、阴影层级、交互状态、装饰元素。",
  "3. 可复刻定义必须具体到形态或参数，例如：居中窄栏布局、暖白背景、圆角胶囊标签、1px 浅灰描边、柔和外阴影、右下角浮动工具条、低对比小字号正文。",
  "4. 最后一行必须输出纯关键词，格式严格为：关键词：词1、词2、词3、词4、词5",
  "",
  "禁止输出：高级感、简洁、现代、舒适、氛围感、清爽、好看、精致。"
].join("\n");

const state = {
  materials: [],
  notes: {},
  selectedId: null,
  weekOffset: 0,
  view: "week",
  filter: "all",
  referenceCategory: "全部",
  referenceSearch: "",
  search: "",
  cropSourceId: null,
  cropRect: null,
  resize: null,
  drag: null,
  summaryOpenTerm: "",
  settings: { provider: "gemini", hasApiKey: false, model: "gemini-2.0-flash", baseUrl: "" },
  saveTimer: null
};

const UI_STATE_KEY = "ai-moodboard-ui-state";
const VALID_VIEWS = new Set(["week", "library", "references"]);

function loadUiState() {
  try {
    const saved = JSON.parse(localStorage.getItem(UI_STATE_KEY) || "{}");
    if (VALID_VIEWS.has(saved.view)) state.view = saved.view;
    if (Number.isFinite(Number(saved.weekOffset))) state.weekOffset = Number(saved.weekOffset);
    if (typeof saved.filter === "string") state.filter = saved.filter;
    if (typeof saved.referenceCategory === "string") state.referenceCategory = saved.referenceCategory;
    if (typeof saved.referenceSearch === "string") state.referenceSearch = saved.referenceSearch;
    if (typeof saved.search === "string") state.search = saved.search;
  } catch {
    localStorage.removeItem(UI_STATE_KEY);
  }
}

function saveUiState() {
  localStorage.setItem(UI_STATE_KEY, JSON.stringify({
    view: state.view,
    weekOffset: state.weekOffset,
    filter: state.filter,
    referenceCategory: state.referenceCategory,
    referenceSearch: state.referenceSearch,
    search: state.search
  }));
}

loadUiState();

const el = {
  weekNumber: document.querySelector("#weekNumber"),
  weekTitle: document.querySelector("#weekTitle"),
  daysGrid: document.querySelector("#daysGrid"),
  weekNote: document.querySelector("#weekNote"),
  weekView: document.querySelector("#weekView"),
  libraryView: document.querySelector("#libraryView"),
  libraryGrid: document.querySelector("#libraryGrid"),
  referencesView: document.querySelector("#referencesView"),
  referenceFilters: document.querySelector("#referenceFilters"),
  referenceSearch: document.querySelector("#referenceSearch"),
  referenceGrid: document.querySelector("#referenceGrid"),
  detailPanel: document.querySelector("#detailPanel"),
  addModal: document.querySelector("#addModal"),
  summaryModal: document.querySelector("#summaryModal"),
  summaryWeek: document.querySelector("#summaryWeek"),
  summaryItems: document.querySelector("#summaryItems"),
  summaryTerms: document.querySelector("#summaryTerms"),
  summaryTermsList: document.querySelector("#summaryTermsList"),
  summaryFocus: document.querySelector("#summaryFocus"),
  settingsModal: document.querySelector("#settingsModal"),
  cropModal: document.querySelector("#cropModal"),
  imageInput: document.querySelector("#imageInput"),
  linkUrl: document.querySelector("#linkUrl"),
  linkTitle: document.querySelector("#linkTitle"),
  linkCover: document.querySelector("#linkCover"),
  linkInteraction: document.querySelector("#linkInteraction"),
  linkNote: document.querySelector("#linkNote"),
  saveLink: document.querySelector("#saveLink"),
  searchInput: document.querySelector("#searchInput"),
  apiStatus: document.querySelector("#apiStatus"),
  promptInput: document.querySelector("#promptInput"),
  copyBasePrompt: document.querySelector("#copyBasePrompt"),
  providerInput: document.querySelector("#providerInput"),
  apiKeyInput: document.querySelector("#apiKeyInput"),
  modelInput: document.querySelector("#modelInput"),
  baseUrlInput: document.querySelector("#baseUrlInput"),
  saveSettings: document.querySelector("#saveSettings"),
  clearApiKey: document.querySelector("#clearApiKey"),
  toast: document.querySelector("#toast"),
  cropStage: document.querySelector("#cropStage"),
  cropImage: document.querySelector("#cropImage"),
  cropBox: document.querySelector("#cropBox"),
  saveCrop: document.querySelector("#saveCrop")
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

function defaultModelForProvider(provider = "gemini") {
  return {
    gemini: "gemini-2.0-flash",
    dashscope: "qwen-vl-plus",
    openai: "gpt-4.1-mini",
    custom: "qwen-vl-plus",
    local: "local"
  }[provider] || "gemini-2.0-flash";
}

function defaultBaseUrlForProvider(provider = "gemini") {
  return {
    gemini: "https://generativelanguage.googleapis.com/v1beta",
    dashscope: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    openai: "https://api.openai.com/v1",
    custom: "",
    local: ""
  }[provider] || "";
}

function formatDate(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function addDays(date, days) {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}

function startOfWeek(date) {
  const copy = new Date(date);
  const day = copy.getDay() || 7;
  copy.setHours(0, 0, 0, 0);
  copy.setDate(copy.getDate() - day + 1);
  return copy;
}

const currentWeekStart = () => addDays(startOfWeek(new Date()), state.weekOffset * 7);
const weekKey = () => formatDate(currentWeekStart());

function weekNumber(date) {
  const start = new Date(date.getFullYear(), 0, 1);
  const days = Math.floor((date - start) / 86400000);
  return Math.ceil((days + start.getDay() + 1) / 7);
}

function todayKey() {
  const day = new Date().getDay();
  return day === 0 || day === 6 ? "weekend" : formatDate(new Date());
}

function weekDays() {
  const start = currentWeekStart();
  const days = [0, 1, 2, 3, 4].map((offset) => {
    const date = addDays(start, offset);
    return { key: formatDate(date), title: String(date.getDate()), subtitle: DAY_NAMES[offset], dates: [formatDate(date)] };
  });
  const saturday = addDays(start, 5);
  const sunday = addDays(start, 6);
  days.push({
    key: "weekend",
    title: `${saturday.getDate()} / ${sunday.getDate()}`,
    subtitle: "SAT / SUN",
    dates: [formatDate(saturday), formatDate(sunday)]
  });
  return days;
}

async function load() {
  try {
    const response = await fetch("/api/board");
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "加载失败");
    state.materials = Array.isArray(data.materials) ? data.materials : [];
    state.notes = data.notes || {};
  } catch (error) {
    showToast(error.message || "服务端数据加载失败");
  }
}

async function saveNow() {
  const response = await fetch("/api/board", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ materials: state.materials, notes: state.notes })
  });
  if (!response.ok) throw new Error("保存失败");
}

function save() {
  clearTimeout(state.saveTimer);
  state.saveTimer = setTimeout(() => saveNow().catch((error) => showToast(error.message)), 180);
}

function showToast(message) {
  el.toast.textContent = message;
  el.toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => el.toast.classList.remove("show"), 1800);
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  }[char]));
}

function safeHost(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

function normalizeUrl(url) {
  if (!url) return "";
  const withProtocol = /^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`;
  try {
    const parsed = new URL(withProtocol);
    return parsed.hostname.includes(".") ? parsed.href : "";
  } catch {
    return "";
  }
}

const isEditableTarget = (target) => Boolean(target?.closest?.("input, textarea, [contenteditable='true']"));
const kindLabel = (kind) => ({ image: "图片", link: "链接", clip: "局部", interaction: "互动效果", "reference-site": "参考网站" }[kind] || "素材");
const selectedItem = () => state.materials.find((material) => material.id === state.selectedId);

function cardSize(item) {
  const legacyScale = Number(item.scale || 1);
  return {
    width: Math.round(clamp(Number(item.width || 148 * legacyScale), 118, 360)),
    height: Math.round(clamp(Number(item.height || 156 * legacyScale), 110, 420))
  };
}

function paperVariant(item) {
  if (item.paper) return item.paper;
  const variants = ["torn-wide", "clip-note", "soft-tape", "folded-strip", "bottom-torn", "plain-sheet"];
  let hash = 0;
  for (const char of String(item.id || item.createdAt)) hash = (hash + char.charCodeAt(0)) % variants.length;
  return variants[hash];
}

function paperTone(item) {
  if (item.tone) return item.tone;
  const tones = ["ivory", "warm", "linen", "chalk", "cream", "mist"];
  let hash = 0;
  for (const char of String(item.id || item.createdAt)) hash = (hash * 7 + char.charCodeAt(0)) % tones.length;
  return tones[hash];
}

function stickerVariant(item) {
  const variants = ["sandwich", "orange", "bowl", "leaf", "dot", "ribbon"];
  let hash = 0;
  for (const char of String(item.id || item.createdAt)) hash = (hash * 11 + char.charCodeAt(0)) % variants.length;
  return variants[hash];
}

function stickerTemplate(item) {
  const variant = stickerVariant(item);
  const svgs = {
    sandwich: `<svg viewBox="0 0 84 50" aria-hidden="true"><path d="M8 27c13-20 47-24 68-10 3 2 2 8-1 11-15 13-48 18-65 7-3-2-4-6-2-8Z"/><path d="M14 28c14 5 36 5 56-2"/><path d="M23 22c7 4 13 4 19 0 7 5 15 5 24 0"/><g>${Array.from({ length: 18 }, (_, i) => `<circle cx="${18 + (i * 7) % 52}" cy="${15 + (i * 11) % 19}" r="1.3"/>`).join("")}</g></svg>`,
    orange: `<svg viewBox="0 0 62 62" aria-hidden="true"><path d="M21 11c7-4 17-3 24 3 10 9 9 26-1 35-8 8-24 8-32-1-9-10-7-28 9-37Z"/><path d="M38 12c4-7 10-9 17-7-3 7-8 10-16 8"/><path d="M18 22c7 2 16 2 25-1"/><g>${Array.from({ length: 12 }, (_, i) => `<circle cx="${19 + (i * 9) % 25}" cy="${26 + (i * 7) % 18}" r="1.2"/>`).join("")}</g></svg>`,
    bowl: `<svg viewBox="0 0 76 58" aria-hidden="true"><path d="M9 26c5 20 19 28 31 27 14-1 25-11 28-27H9Z"/><path d="M10 26c12 5 43 5 58 0"/><path d="M21 21c7-8 14-8 22 0 6-7 12-7 18-1"/><path d="M30 35c9 4 18 4 27-1"/></svg>`,
    leaf: `<svg viewBox="0 0 70 54" aria-hidden="true"><path d="M8 34c15-26 37-31 54-20-6 24-31 34-54 20Z"/><path d="M13 32c18-2 31-7 44-17"/><path d="M27 30c-2-5-2-9 0-14M41 24c-3-4-4-8-3-12"/></svg>`,
    dot: `<svg viewBox="0 0 58 58" aria-hidden="true"><path d="M18 8c11-8 30 0 34 13 6 18-10 33-26 31C9 50 1 31 8 18c2-4 5-7 10-10Z"/><g>${Array.from({ length: 24 }, (_, i) => `<circle cx="${14 + (i * 8) % 31}" cy="${16 + (i * 13) % 28}" r="1.25"/>`).join("")}</g></svg>`,
    ribbon: `<svg viewBox="0 0 78 54" aria-hidden="true"><path d="M12 13c13 10 21 11 27 4 8 9 17 8 28-3-2 10-5 18-13 24 4 2 7 5 9 9-12 0-21-3-26-10-6 7-16 10-28 9 3-5 6-8 10-10-7-6-9-14-7-23Z"/><path d="M20 18c11 7 24 8 39 0"/><path d="M30 31c5 3 11 3 18 0"/></svg>`
  };
  return `<span class="card-sticker sticker-${variant}" aria-hidden="true">${svgs[variant]}</span>`;
}

function materialInDay(item, day) {
  return day.key === "weekend" ? day.dates.includes(item.date) : item.date === day.key;
}

function materialInCurrentWeek(item) {
  const dates = weekDays().flatMap((day) => day.dates);
  return dates.includes(item.date);
}

function materialMatchesFilter(item) {
  if (state.filter === "all") return true;
  if (state.filter === "favorite") return item.favorite;
  return item.kind === state.filter;
}

function materialMatchesSearch(item) {
  if (!state.search.trim()) return true;
  const haystack = [item.title, item.url, item.note, ...(item.terms || []).map((term) => term.label)].join(" ").toLowerCase();
  return haystack.includes(state.search.trim().toLowerCase());
}

function weekPosition(item, index = 0) {
  const days = weekDays();
  const dayIndex = Math.max(0, days.findIndex((day) => materialInDay(item, day)));
  const size = cardSize(item);
  const hasPosition = Number.isFinite(Number(item.x)) && Number.isFinite(Number(item.y));
  return {
    x: Math.round(hasPosition ? Number(item.x) : 28 + dayIndex * 190 + (index % 2) * 22),
    y: Math.round(hasPosition ? Number(item.y) : 74 + Math.floor(index / 2) * 180 + (index % 3) * 12),
    width: size.width,
    height: size.height
  };
}

function dateFromCanvasX(x) {
  const board = el.daysGrid.getBoundingClientRect();
  const days = weekDays();
  const columnWidth = board.width / days.length;
  const index = clamp(Math.floor(x / Math.max(1, columnWidth)), 0, days.length - 1);
  return days[index].dates[0];
}

function tagSummary(item) {
  if (!(item.terms || []).length) return `<span class="tag-chip loading">未生成关键词</span>`;
  const terms = item.terms || [];
  if (!terms.length) return `<span class="tag-chip loading">分析中</span>`;
  return terms.slice(0, 10).map((term) => {
    const label = escapeHtml(term.label);
    return `<button class="tag-chip" type="button" draggable="false" data-copy-tag="${label}" title="点击复制">${label}</button>`;
  }).join("");
}

function cardTemplate(item, options = {}) {
  const size = cardSize(item);
  const position = options.free ? weekPosition(item, options.index || 0) : null;
  const positionStyle = position ? `; left:${position.x}px; top:${position.y}px` : "";
  const thumb = item.imageData
    ? `<img src="${item.imageData}" alt="">`
    : `<div class="link-card"><strong>${escapeHtml(safeHost(item.url) || "外部链接")}</strong><span>${escapeHtml(item.url || "")}</span></div>`;
  return `
    <article class="material-card ${options.free ? "free-card" : ""} tone-${paperTone(item)} ${item.id === state.selectedId ? "selected" : ""}" draggable="${options.free ? "false" : "true"}" data-id="${item.id}" data-url="${escapeHtml(item.url || "")}" style="--card-width:${size.width}px; --card-height:${size.height}px${positionStyle}">
      <button class="card-delete" type="button" data-delete-card title="删除素材" aria-label="删除素材">×</button>
      <div class="thumb">${thumb}</div>
      ${stickerTemplate(item)}
      <div class="floating-tag">${tagSummary(item)}</div>
      <span class="resize-corner" data-resize-handle aria-hidden="true"></span>
    </article>
  `;
}

function renderWeek() {
  const days = weekDays();
  const start = currentWeekStart();
  const end = addDays(start, 6);
  el.weekNumber.textContent = `Week ${weekNumber(start)}`;
  el.weekTitle.textContent = `${start.toLocaleString("en-US", { month: "long" })} ${start.getDate()} - ${end.getDate()}`;
  el.weekNote.value = state.notes[weekKey()] || "";
  const weekItems = state.materials.filter(materialInCurrentWeek);
  el.daysGrid.innerHTML = `
    ${days.map((day) => `
      <section class="day-column ${day.key === todayKey() ? "today" : ""}" data-date="${day.dates[0]}">
        <div class="day-header"><strong>${day.title}</strong><span>${day.subtitle}</span></div>
        <div class="card-list"></div>
      </section>
    `).join("")}
    <div class="free-layer" id="freeLayer">
      ${weekItems.length ? weekItems.map((item, index) => cardTemplate(item, { free: true, index })).join("") : `<div class="empty-state free-empty">Paste here</div>`}
    </div>
  `;
}

function renderLibrary() {
  if (el.searchInput.value !== state.search) el.searchInput.value = state.search;
  const items = state.materials.filter(materialMatchesFilter).filter(materialMatchesSearch).sort((a, b) => b.createdAt - a.createdAt);
  el.libraryGrid.innerHTML = items.length ? items.map(cardTemplate).join("") : `<div class="empty-state">还没有匹配的素材</div>`;
}

function referencePrompt(site) {
  return [
    `请基于我从【${site.name}】收集到的界面截图 / 网页参考，从专业 UI/视觉设计角度提炼 8-12 个可用于复刻界面的关键词。`,
    "请覆盖：",
    "1. 布局结构",
    "2. 组件形态",
    "3. 字体与字号层级",
    "4. 配色",
    "5. 材质与光影",
    "6. 视觉层级",
    "7. 交互方式",
    "8. 可复刻的 Tailwind / CSS 表达",
    "",
    "请避免抽象词，例如“高级感”“好看”“氛围感”。",
    "请输出格式：",
    "- 核心关键词：",
    "- 页面结构：",
    "- 可复刻组件：",
    "- 适合用于 AI 生成的英文 Prompt：",
    "- 适合用于 React + Tailwind 复刻的实现建议：",
    "",
    `参考网站用途：${site.description}`,
    `推荐检索标签：${site.tags.join(", ")}`,
    `重点观察：${site.promptFocus.join("、")}`
  ].join("\n");
}

function filteredReferenceSites() {
  const query = state.referenceSearch.trim().toLowerCase();
  return referenceSites.filter((site) => {
    const categoryMatch = state.referenceCategory === "全部" || site.category === state.referenceCategory;
    if (!categoryMatch) return false;
    if (!query) return true;
    const haystack = [site.name, site.category, site.description, site.url, ...site.tags, ...site.promptFocus].join(" ").toLowerCase();
    return haystack.includes(query);
  });
}

function referencePreviewUrl(site) {
  return `https://s.wordpress.com/mshots/v1/${encodeURIComponent(site.url)}?w=1200`;
}

function referenceCardTemplate(site, index = 0) {
  const actions = [
    `<button type="button" data-reference-action="copy-link" title="复制链接">↗</button>`,
    `<button type="button" data-reference-action="copy-prompt" title="复制分析 Prompt">P</button>`,
    `<button type="button" data-reference-action="add-board" title="加到今日">＋</button>`
  ].join("");
  const focus = (site.promptFocus || []).slice(0, 2).map((item) => `<span>${escapeHtml(item)}</span>`).join("");
  const preview = escapeHtml(referencePreviewUrl(site));
  return `
    <article class="reference-card ${index === 0 ? "featured" : ""}" data-reference-id="${site.id}">
      <div class="reference-preview" aria-hidden="true">
        <img class="reference-preview-img" src="${preview}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.closest('.reference-card')?.classList.add('preview-failed')" onload="this.closest('.reference-card')?.classList.add('preview-loaded')" />
      </div>
      <div class="reference-actions">${actions}</div>
      <div class="reference-actions reference-actions-clean">
        <button type="button" data-reference-action="copy-link" title="复制链接">↗</button>
        <button type="button" data-reference-action="copy-prompt" title="复制分析 Prompt">P</button>
        <button type="button" data-reference-action="add-board" title="加到今日">＋</button>
      </div>
      <div class="reference-actions reference-actions-final">
        <button type="button" data-reference-action="open" title="打开网站">Open</button>
        <button type="button" data-reference-action="copy-prompt" title="复制分析 Prompt">Prompt</button>
        <button type="button" data-reference-action="add-board" title="加入今天">+</button>
      </div>
      <span class="reference-index">${String(index + 1).padStart(2, "0")}</span>
      <div class="reference-card-head">
        <span>${escapeHtml(site.category)}</span>
        <a class="reference-title-link" href="${escapeHtml(site.url)}" target="_blank" rel="noopener">${escapeHtml(site.name)}</a>
      </div>
      <a class="reference-domain" href="${escapeHtml(site.url)}" target="_blank" rel="noopener">${escapeHtml(safeHost(site.url) || site.url)}</a>
      <p>${escapeHtml(site.description)}</p>
      <div class="reference-focus">${focus}</div>
      <div class="reference-tags">${site.tags.slice(0, 4).map((tag) => `<span>${escapeHtml(tag)}</span>`).join("")}</div>
      <div class="reference-actions legacy-actions">
        <button type="button" data-reference-action="open">打开网站</button>
        <button type="button" data-reference-action="copy-link">复制链接</button>
        <button type="button" data-reference-action="copy-prompt">复制分析 Prompt</button>
        <button type="button" data-reference-action="add-board">加到今日</button>
      </div>
    </article>
  `;
}

function referenceCardTemplateClean(site, index = 0) {
  const focus = (site.promptFocus || []).slice(0, 2).map((item) => `<span>${escapeHtml(item)}</span>`).join("");
  const preview = escapeHtml(referencePreviewUrl(site));
  return `
    <article class="reference-card ${index === 0 ? "featured" : ""}" data-reference-id="${site.id}">
      <div class="reference-preview" aria-hidden="true">
        <img class="reference-preview-img" src="${preview}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.closest('.reference-card')?.classList.add('preview-failed')" onload="this.closest('.reference-card')?.classList.add('preview-loaded')" />
      </div>
      <div class="reference-actions reference-actions-final">
        <button type="button" data-reference-action="copy-link" title="复制链接">↗</button>
        <button type="button" data-reference-action="copy-prompt" title="复制分析 Prompt">P</button>
        <button type="button" data-reference-action="add-board" title="加到今日">＋</button>
      </div>
      <span class="reference-index">${String(index + 1).padStart(2, "0")}</span>
      <div class="reference-card-head">
        <span>${escapeHtml(site.category)}</span>
        <a class="reference-title-link" href="${escapeHtml(site.url)}" target="_blank" rel="noopener">${escapeHtml(site.name)}</a>
      </div>
      <a class="reference-domain" href="${escapeHtml(site.url)}" target="_blank" rel="noopener">${escapeHtml(safeHost(site.url) || site.url)}</a>
      <p>${escapeHtml(site.description)}</p>
      <div class="reference-focus">${focus}</div>
      <div class="reference-tags">${site.tags.slice(0, 4).map((tag) => `<span>${escapeHtml(tag)}</span>`).join("")}</div>
    </article>
  `;
}

function renderReferences() {
  if (el.referenceSearch.value !== state.referenceSearch) el.referenceSearch.value = state.referenceSearch;
  el.referenceFilters.innerHTML = referenceCategories.map((category) => `
    <button class="${category === state.referenceCategory ? "active" : ""}" data-reference-category="${escapeHtml(category)}">${escapeHtml(category)}</button>
  `).join("");
  const sites = filteredReferenceSites();
  el.referenceGrid.innerHTML = sites.length
    ? sites.map(referenceCardTemplateClean).join("")
    : `<div class="empty-state">没有匹配的参考网站</div>`;
}

function renderDetail() {
  el.detailPanel.classList.remove("open");
  el.detailPanel.innerHTML = "";
}

function renderSummary() {
  const items = state.materials.filter(materialInCurrentWeek);
  const counts = new Map();
  const sources = new Map();
  let totalTerms = 0;

  for (const item of items) {
    for (const term of item.terms || []) {
      const label = String(term.label || "").trim();
      if (!label) continue;
      totalTerms += 1;
      counts.set(label, (counts.get(label) || 0) + 1);
      if (!sources.has(label)) sources.set(label, []);
      const sourceItems = sources.get(label);
      if (!sourceItems.some((source) => source.id === item.id)) sourceItems.push(item);
    }
  }

  const topTerms = [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-CN"))
    .slice(0, 8);
  if (state.summaryOpenTerm && !counts.has(state.summaryOpenTerm)) state.summaryOpenTerm = "";
  const openSources = state.summaryOpenTerm ? (sources.get(state.summaryOpenTerm) || []) : [];

  el.summaryWeek.textContent = `${el.weekNumber.textContent} Summary`;
  el.summaryItems.textContent = String(items.length);
  el.summaryTerms.textContent = String(totalTerms);
  el.summaryTermsList.innerHTML = topTerms.length
    ? topTerms.map(([label, count], index) => {
      const open = state.summaryOpenTerm === label;
      return `
      <li class="summary-term-row ${open ? "open" : ""}">
        <button class="summary-term-main" type="button" data-summary-term="${escapeHtml(label)}" aria-expanded="${open ? "true" : "false"}">
          <span class="term-rank">${index + 1}</span>
          <strong>${escapeHtml(label)}</strong>
          <span>${count}x</span>
        </button>
      </li>
    `;
    }).join("")
    : `<li class="summary-empty">本周还没有关键词</li>`;
  el.summaryFocus.innerHTML = state.summaryOpenTerm
    ? `
      <div class="summary-focus-head">
        <span>Selected Term</span>
        <button type="button" data-copy-summary-term="${escapeHtml(state.summaryOpenTerm)}">复制</button>
      </div>
      <h4>${escapeHtml(state.summaryOpenTerm)}</h4>
      <div class="summary-board">
        ${openSources.slice(0, 6).map((item, index) => `
          <button class="summary-board-card pos-${index + 1}" type="button" data-summary-source="${item.id}">
            ${item.imageData ? `<img src="${item.imageData}" alt="">` : `<span>${escapeHtml(safeHost(item.url) || "LINK")}</span>`}
          </button>
        `).join("")}
      </div>
    `
    : `<div class="summary-focus-empty">点击左侧关键词查看关联素材</div>`;
  document.querySelector(".summary-card")?.classList.toggle("has-focus", Boolean(state.summaryOpenTerm));
}

function render() {
  saveUiState();
  el.weekView.classList.toggle("hidden", state.view !== "week");
  el.libraryView.classList.toggle("hidden", state.view !== "library");
  el.referencesView.classList.toggle("hidden", state.view !== "references");
  document.querySelectorAll("[data-view]").forEach((button) => button.classList.toggle("active", button.dataset.view === state.view));
  document.querySelectorAll("#filters button").forEach((button) => button.classList.toggle("active", button.dataset.filter === state.filter));
  renderWeek();
  renderLibrary();
  renderReferences();
  renderDetail();
  renderSummary();
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function createImageMaterial(file, source = "上传") {
  if (!file.type.startsWith("image/")) return showToast("只支持图片文件");
  const imageData = await readFileAsDataUrl(file);
  const material = {
    id: uid(),
    kind: "image",
    title: "界面截图",
    imageData,
    date: formatDate(new Date()),
    createdAt: Date.now(),
    terms: [],
    note: source === "粘贴" ? "来自剪贴板" : "",
    favorite: false,
    width: 148,
    height: 156,
    x: 30 + (state.materials.length % 4) * 34,
    y: 88 + (state.materials.length % 3) * 28
  };
  state.materials.unshift(material);
  state.selectedId = material.id;
  save();
  render();
  if (el.addModal.open) el.addModal.close();
  showToast(`已${source}到今天，正在生成关键词`);
  await generateTerms(material.id);
}

async function createLinkMaterialFromValues({ url, title = "", imageData = "", note = "", kind = "link" }) {
  const normalized = normalizeUrl(url);
  if (!normalized) return showToast("链接格式不对");
  const isInteraction = kind === "interaction";
  const material = {
    id: uid(),
    kind: isInteraction ? "interaction" : "link",
    title: title.trim() || safeHost(normalized) || "外部素材链接",
    url: normalized,
    imageData,
    date: formatDate(new Date()),
    createdAt: Date.now(),
    terms: [],
    note,
    favorite: isInteraction,
    width: isInteraction ? 190 : 148,
    height: isInteraction ? 150 : 156,
    x: 30 + (state.materials.length % 4) * 34,
    y: 88 + (state.materials.length % 3) * 28
  };
  state.materials.unshift(material);
  state.selectedId = material.id;
  save();
  render();
  showToast(isInteraction ? "互动效果已收录，正在生成关键词" : "链接已放进今天，正在生成关键词");
  await generateTerms(material.id);
}

function addReferenceSiteToBoard(site) {
  const material = {
    id: uid(),
    kind: "reference-site",
    title: site.name,
    url: site.url,
    date: formatDate(new Date()),
    createdAt: Date.now(),
    terms: site.tags.slice(0, 8).map((label) => ({ label, category: "reference", confidence: 1 })),
    note: `${site.category}\n${site.description}\n重点观察：${site.promptFocus.join("、")}`,
    favorite: true,
    width: 180,
    height: 154,
    x: 42 + (state.materials.length % 4) * 38,
    y: 96 + (state.materials.length % 3) * 32
  };
  state.materials.unshift(material);
  state.selectedId = material.id;
  state.view = "week";
  save();
  render();
  showToast("已加入今日情绪板");
}

async function createLinkMaterial() {
  let imageData = "";
  if (el.linkCover.files?.[0]) imageData = await readFileAsDataUrl(el.linkCover.files[0]);
  const kind = el.linkInteraction.checked ? "interaction" : "link";
  await createLinkMaterialFromValues({ url: el.linkUrl.value, title: el.linkTitle.value, imageData, kind, note: el.linkNote.value.trim() });
  el.linkUrl.value = "";
  el.linkTitle.value = "";
  el.linkCover.value = "";
  el.linkInteraction.checked = false;
  el.linkNote.value = "";
  if (el.addModal.open) el.addModal.close();
}

async function generateTerms(id) {
  const item = state.materials.find((material) => material.id === id);
  if (!item) return;
  try {
    const response = await fetch("/api/generate-terms", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: item.kind, title: item.title, url: item.url, note: item.note, imageData: item.imageData })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "生成失败");
    item.title = data.title || item.title;
    item.terms = Array.isArray(data.terms) ? data.terms.slice(0, 10) : [];
    item.summary = data.summary || "";
    save();
    render();
    showToast(data.mock ? "已生成复刻关键词" : "AI 关键词已生成");
  } catch (error) {
    showToast(error.message || "生成失败");
  }
}

async function loadSettings() {
  try {
    const response = await fetch("/api/settings");
    const data = await response.json();
    state.settings = data;
    el.apiStatus.textContent = data.hasApiKey
      ? `ChatGPT Plus 手动流为主；API 后备已配置 · ${data.model}`
      : "ChatGPT Plus 不能被网页直接调用。应用会先生成复刻关键词，并复制可发给 ChatGPT Plus 的 Prompt。";
    el.modelInput.value = data.model || "gpt-4.1-mini";
    el.promptInput.value = data.prompt || DESIGN_KEYWORD_PROMPT;
    el.apiKeyInput.value = "";
    {
      const provider = data.provider || "gemini";
      const configured = data.needsKey === false || data.hasApiKey;
      el.apiStatus.textContent = configured
        ? `${data.providerLabel || provider} 已配置，上传或粘贴图片后会自动生成关键词。`
        : `${data.providerLabel || provider} 未配置 Key，当前会使用本地占位词；保存 Key 后无需重启。`;
      el.providerInput.value = provider;
      el.modelInput.value = data.model || defaultModelForProvider(provider);
      el.baseUrlInput.value = data.baseUrl || "";
    }
  } catch {
    el.apiStatus.textContent = "读取设置失败";
  }
}

async function saveSettings({ clearApiKey = false } = {}) {
  const provider = el.providerInput.value || "gemini";
  const response = await fetch("/api/settings", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      provider,
      apiKey: el.apiKeyInput.value,
      model: el.modelInput.value || defaultModelForProvider(provider),
      baseUrl: el.baseUrlInput.value,
      prompt: el.promptInput.value || DESIGN_KEYWORD_PROMPT,
      clearApiKey
    })
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "保存失败");
  state.settings = data;
  el.apiKeyInput.value = "";
  await loadSettings();
  showToast("设置已保存");
}

function appendTextToNote(text) {
  const current = state.notes[weekKey()] || "";
  state.notes[weekKey()] = current ? `${current}\n${text}` : text;
  el.weekNote.value = state.notes[weekKey()];
  save();
  showToast("文字已追加到笔记");
}

function promptForMaterial(item = {}) {
  const interactionPrompt = item.kind === "interaction"
    ? [
      "互动效果额外要求：",
      "1. 请拆解滚动行为、sticky/fixed 区域、悬停状态、点击反馈、进入/退出动画、视差或遮罩变化。",
      "2. 每个交互关键词必须包含触发条件、运动方向、持续时间/缓动感觉、涉及的层级或组件。",
      "3. 输出一段可用于复刻的实现提示，例如 CSS position sticky、IntersectionObserver、Framer Motion、scroll snap、hover transform 等。"
    ].join("\n")
    : "";
  return [
    DESIGN_KEYWORD_PROMPT,
    "",
    interactionPrompt,
    interactionPrompt ? "" : "",
    "输出要求：",
    "1. 输出 8-10 个关键词，每个词尽量是可检索、可复刻的设计术语。",
    "2. 每个关键词后补一句短解释，标注它对应布局、组件、字体、颜色、材质、层级或交互。",
    "3. 最后一行输出：关键词：词1、词2、词3...",
    "",
    `素材类型：${kindLabel(item.kind)}`,
    item.url ? `来源链接：${item.url}` : "",
    item.note ? `备注：${item.note}` : "",
    "",
    "如果截图信息不足，请仍然只根据可见界面元素输出，不要猜测产品定位。"
  ].filter(Boolean).join("\n");
}

async function copyText(text, message = "已复制") {
  try {
    await navigator.clipboard.writeText(text);
    showToast(message);
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.left = "-9999px";
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand("copy");
    textarea.remove();
    if (copied) showToast(message);
    else window.prompt("复制失败，请手动复制：", text);
  }
}

async function copyPromptButton() {
  const text = el.promptInput.value || DESIGN_KEYWORD_PROMPT;
  const label = el.copyBasePrompt.querySelector(".copy-label");
  const original = label?.textContent || "复制当前 Prompt";
  el.copyBasePrompt.classList.remove("copied");
  el.copyBasePrompt.disabled = true;
  await copyText(text, "Prompt 已复制");
  if (label) label.textContent = "已复制";
  el.copyBasePrompt.classList.add("copied");
  setTimeout(() => {
    if (label) label.textContent = original;
    el.copyBasePrompt.classList.remove("copied");
    el.copyBasePrompt.disabled = false;
  }, 1200);
}

function copyPromptForMaterial(item) {
  copyText(promptForMaterial(item), "已复制复刻 Prompt");
}

function parseKeywordText(text) {
  const preferred = text.match(/关键词[：:]\s*(.+)$/m);
  const source = preferred ? preferred[1] : text;
  return [...new Set(source
    .replace(/[，、；;]/g, "\n")
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*[-*•\d.）)、]+\s*/, "").trim())
    .filter(Boolean)
    .map((line) => line.split(/[:：\-—]/)[0].trim())
    .filter((line) => line.length >= 2 && line.length <= 24))].slice(0, 10);
}

async function pasteTermsFromClipboard(item) {
  let text = "";
  try {
    text = await navigator.clipboard.readText();
  } catch {
    text = window.prompt("粘贴 ChatGPT 返回的关键词内容");
  }
  if (!text?.trim()) return;
  const labels = parseKeywordText(text);
  if (!labels.length) return showToast("没有识别到关键词");
  item.terms = labels.map((label) => ({ label, category: "other", confidence: 1 }));
  save();
  render();
  showToast(`已回填 ${item.terms.length} 个关键词`);
}

async function handlePaste(event) {
  if (isEditableTarget(event.target)) return;
  const items = Array.from(event.clipboardData?.items || []);
  const imageItem = items.find((item) => item.type.startsWith("image/"));
  if (imageItem) {
    event.preventDefault();
    await createImageMaterial(imageItem.getAsFile(), "粘贴");
    return;
  }
  const text = event.clipboardData?.getData("text/plain")?.trim();
  if (!text) return;
  event.preventDefault();
  const maybeUrl = normalizeUrl(text);
  if (maybeUrl) await createLinkMaterialFromValues({ url: maybeUrl, note: "来自剪贴板" });
  else appendTextToNote(text);
}

async function handleExternalDrop(event) {
  const files = Array.from(event.dataTransfer?.files || []);
  const image = files.find((file) => file.type.startsWith("image/"));
  if (image) {
    event.preventDefault();
    await createImageMaterial(image, "拖入");
    return true;
  }

  const text = event.dataTransfer?.getData("text/uri-list") || event.dataTransfer?.getData("text/plain");
  const maybeUrl = normalizeUrl(text || "");
  if (maybeUrl) {
    event.preventDefault();
    await createLinkMaterialFromValues({ url: maybeUrl, note: "来自拖入" });
    return true;
  }
  return false;
}

function moveMaterial(id, date) {
  const item = state.materials.find((material) => material.id === id);
  if (!item) return;
  item.date = date;
  save();
  render();
}

function moveMaterialLive(item, x, y) {
  const board = el.daysGrid.getBoundingClientRect();
  const size = cardSize(item);
  item.x = Math.round(clamp(x, 0, Math.max(0, board.width - size.width)));
  item.y = Math.round(clamp(y, 50, Math.max(50, board.height - size.height)));
  item.date = dateFromCanvasX(item.x + size.width / 2);
  const card = document.querySelector(`.material-card[data-id="${CSS.escape(item.id)}"]`);
  if (card) {
    card.style.left = `${item.x}px`;
    card.style.top = `${item.y}px`;
  }
}

function selectMaterial(id) {
  state.selectedId = id;
  render();
}

function resizeMaterialLive(item, width, height) {
  item.width = Math.round(clamp(width, 118, 360));
  item.height = Math.round(clamp(height, 110, 420));
  delete item.scale;
  const card = document.querySelector(`.material-card[data-id="${CSS.escape(item.id)}"]`);
  if (card) {
    card.style.setProperty("--card-width", `${item.width}px`);
    card.style.setProperty("--card-height", `${item.height}px`);
  }
}

function deleteMaterial(id) {
  const index = state.materials.findIndex((item) => item.id === id);
  if (index === -1) return;
  state.materials.splice(index, 1);
  if (state.selectedId === id) state.selectedId = null;
  save();
  render();
  showToast("已删除");
}

function removeOrCopyTag(label) {
  const item = selectedItem();
  if (!item) return;
  item.terms = (item.terms || []).filter((term) => term.label !== label);
  save();
  render();
  showToast("已删除关键词");
}

function addManualTag() {
  const input = document.querySelector("#newTag");
  const label = input?.value.trim();
  const item = selectedItem();
  if (!label || !item) return;
  item.terms = [...(item.terms || []), { label, category: "other", confidence: 1 }];
  save();
  render();
  showToast("已添加关键词");
}

function openCrop(id) {
  const item = state.materials.find((material) => material.id === id);
  if (!item?.imageData) return;
  state.cropSourceId = id;
  state.cropRect = null;
  el.cropImage.src = item.imageData;
  el.cropBox.style.display = "none";
  el.cropModal.showModal();
}

function bindCropEvents() {
  let start = null;
  el.cropStage.addEventListener("pointerdown", (event) => {
    const bounds = el.cropStage.getBoundingClientRect();
    start = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
    el.cropBox.style.display = "block";
    updateCropBox(start.x, start.y, 0, 0);
  });
  el.cropStage.addEventListener("pointermove", (event) => {
    if (!start) return;
    const bounds = el.cropStage.getBoundingClientRect();
    const x = event.clientX - bounds.left;
    const y = event.clientY - bounds.top;
    updateCropBox(Math.min(start.x, x), Math.min(start.y, y), Math.abs(x - start.x), Math.abs(y - start.y));
  });
  window.addEventListener("pointerup", () => { start = null; });
  el.saveCrop.addEventListener("click", saveCrop);
}

function updateCropBox(x, y, width, height) {
  state.cropRect = { x, y, width, height };
  Object.assign(el.cropBox.style, { left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px` });
}

async function saveCrop() {
  const rect = state.cropRect;
  const source = state.materials.find((material) => material.id === state.cropSourceId);
  if (!source || !rect || rect.width < 20 || rect.height < 20) return showToast("先框选一个更大的区域");
  const image = new Image();
  image.src = source.imageData;
  await image.decode();
  const rendered = el.cropImage.getBoundingClientRect();
  const scaleX = image.naturalWidth / rendered.width;
  const scaleY = image.naturalHeight / rendered.height;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(rect.width * scaleX);
  canvas.height = Math.round(rect.height * scaleY);
  canvas.getContext("2d").drawImage(image, Math.round(rect.x * scaleX), Math.round(rect.y * scaleY), canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
  const clip = {
    id: uid(),
    kind: "clip",
    title: "局部元素",
    imageData: canvas.toDataURL("image/png"),
    date: formatDate(new Date()),
    createdAt: Date.now(),
    terms: [],
    note: "来自裁剪",
    favorite: true,
    parentId: source.id,
    width: 148,
    height: 156,
    x: Number(source.x || 30) + 26,
    y: Number(source.y || 88) + 26
  };
  state.materials.unshift(clip);
  state.selectedId = clip.id;
  save();
  render();
  el.cropModal.close();
  showToast("局部素材已保存，正在生成关键词");
  await generateTerms(clip.id);
}

function bindEvents() {
  document.querySelector("#openAdd").addEventListener("click", () => el.addModal.showModal());
  document.querySelector("#openSummary").addEventListener("click", () => {
    renderSummary();
    el.summaryModal.showModal();
  });
  document.querySelector(".summary-close").addEventListener("click", () => el.summaryModal.close());
  el.summaryTermsList.addEventListener("click", (event) => {
    const copyButton = event.target.closest("[data-copy-summary-term]");
    if (copyButton) {
      event.stopPropagation();
      copyText(copyButton.dataset.copySummaryTerm);
      return;
    }
    const sourceButton = event.target.closest("[data-summary-source]");
    if (sourceButton) {
      state.selectedId = sourceButton.dataset.summarySource;
      state.view = "week";
      el.summaryModal.close();
      render();
      return;
    }
    const termButton = event.target.closest("[data-summary-term]");
    if (!termButton) return;
    const term = termButton.dataset.summaryTerm;
    state.summaryOpenTerm = state.summaryOpenTerm === term ? "" : term;
    renderSummary();
  });
  document.querySelector("#openSettings").addEventListener("click", async () => {
    await loadSettings();
    el.settingsModal.showModal();
  });
  el.copyBasePrompt.addEventListener("click", () => copyPromptButton().catch((error) => showToast(error.message || "复制失败")));
  document.querySelector("#closeDetail").addEventListener("click", () => { state.selectedId = null; render(); });
  document.querySelector("#prevWeek").addEventListener("click", () => { state.weekOffset -= 1; render(); });
  document.querySelector("#nextWeek").addEventListener("click", () => { state.weekOffset += 1; render(); });
  document.querySelector("#currentWeek").addEventListener("click", () => { state.weekOffset = 0; render(); });
  document.querySelectorAll("[data-view]").forEach((button) => button.addEventListener("click", () => { state.view = button.dataset.view; render(); }));
  document.querySelector("#filters").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-filter]");
    if (!button) return;
    state.filter = button.dataset.filter;
    render();
  });
  el.referenceFilters.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-reference-category]");
    if (!button) return;
    state.referenceCategory = button.dataset.referenceCategory;
    saveUiState();
    renderReferences();
  });
  el.referenceSearch.addEventListener("input", () => {
    state.referenceSearch = el.referenceSearch.value;
    saveUiState();
    renderReferences();
  });
  el.referenceGrid.addEventListener("click", (event) => {
    const action = event.target.closest("[data-reference-action]")?.dataset.referenceAction;
    const card = event.target.closest("[data-reference-id]");
    const site = referenceSites.find((item) => item.id === card?.dataset.referenceId);
    if (!action || !site) return;
    if (action === "open") window.open(site.url, "_blank", "noopener");
    if (action === "copy-link") copyText(site.url, "链接已复制");
    if (action === "copy-prompt") copyText(referencePrompt(site), "分析 Prompt 已复制");
    if (action === "add-board") addReferenceSiteToBoard(site);
  });
  document.querySelector(".add-tabs").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-add-tab]");
    if (!button) return;
    document.querySelectorAll(".add-tabs button").forEach((item) => item.classList.toggle("active", item === button));
    document.querySelector("#imagePane").classList.toggle("hidden", button.dataset.addTab !== "image");
    document.querySelector("#linkPane").classList.toggle("hidden", button.dataset.addTab !== "link");
  });
  el.imageInput.addEventListener("change", (event) => {
    const file = event.target.files?.[0];
    if (file) createImageMaterial(file);
    event.target.value = "";
  });
  document.querySelector(".drop-zone").addEventListener("dragover", (event) => event.preventDefault());
  document.querySelector(".drop-zone").addEventListener("drop", (event) => {
    event.preventDefault();
    const file = event.dataTransfer.files?.[0];
    if (file) createImageMaterial(file);
  });
  el.saveLink.addEventListener("click", createLinkMaterial);
  el.providerInput.addEventListener("change", () => {
    const provider = el.providerInput.value || "gemini";
    if (!el.modelInput.value || Object.values({
      gemini: "gemini-2.0-flash",
      dashscope: "qwen-vl-plus",
      openai: "gpt-4.1-mini",
      custom: "qwen-vl-plus",
      local: "local"
    }).includes(el.modelInput.value)) {
      el.modelInput.value = defaultModelForProvider(provider);
    }
    if (!el.baseUrlInput.value || [
      "https://generativelanguage.googleapis.com/v1beta",
      "https://dashscope.aliyuncs.com/compatible-mode/v1",
      "https://api.openai.com/v1"
    ].includes(el.baseUrlInput.value)) {
      el.baseUrlInput.value = defaultBaseUrlForProvider(provider);
    }
  });
  el.saveSettings.addEventListener("click", () => saveSettings().catch((error) => showToast(error.message)));
  el.clearApiKey.addEventListener("click", () => { el.apiKeyInput.value = ""; saveSettings({ clearApiKey: true }).catch((error) => showToast(error.message)); });
  el.searchInput.addEventListener("input", () => { state.search = el.searchInput.value; saveUiState(); renderLibrary(); });
  el.weekNote.addEventListener("input", () => { state.notes[weekKey()] = el.weekNote.value; save(); });
  document.addEventListener("paste", handlePaste);

  document.body.addEventListener("pointerdown", (event) => {
    const handle = event.target.closest("[data-resize-handle]");
    if (!handle) return;
    const card = handle.closest(".material-card");
    const item = state.materials.find((material) => material.id === card?.dataset.id);
    if (!item) return;
    event.preventDefault();
    event.stopPropagation();
    const size = cardSize(item);
    state.resize = { id: item.id, startX: event.clientX, startY: event.clientY, width: size.width, height: size.height };
    state.selectedId = item.id;
  });
  document.body.addEventListener("pointermove", (event) => {
    if (!state.resize) return;
    const item = state.materials.find((material) => material.id === state.resize.id);
    if (!item) return;
    resizeMaterialLive(item, state.resize.width + event.clientX - state.resize.startX, state.resize.height + event.clientY - state.resize.startY);
  });
  window.addEventListener("pointerup", () => {
    if (!state.resize) return;
    state.resize = null;
    save();
    render();
  });

  document.body.addEventListener("pointerdown", (event) => {
    if (event.target.closest("[data-copy-tag]")) event.stopPropagation();
  });
  document.body.addEventListener("pointerdown", (event) => {
    const card = event.target.closest(".material-card.free-card");
    if (!card || event.target.closest("[data-resize-handle], [data-delete-card], [data-copy-tag], .link-card")) return;
    const item = state.materials.find((material) => material.id === card.dataset.id);
    if (!item) return;
    event.preventDefault();
    event.stopPropagation();
    const position = weekPosition(item);
    state.drag = {
      id: item.id,
      startX: event.clientX,
      startY: event.clientY,
      x: position.x,
      y: position.y
    };
    state.selectedId = item.id;
    card.setPointerCapture?.(event.pointerId);
  });
  document.body.addEventListener("pointermove", (event) => {
    if (!state.drag) return;
    const item = state.materials.find((material) => material.id === state.drag.id);
    if (!item) return;
    moveMaterialLive(item, state.drag.x + event.clientX - state.drag.startX, state.drag.y + event.clientY - state.drag.startY);
  });
  window.addEventListener("pointerup", () => {
    if (!state.drag) return;
    state.drag = null;
    save();
    render();
  });
  document.body.addEventListener("click", (event) => {
    const deleteButton = event.target.closest("[data-delete-card]");
    if (deleteButton) {
      event.preventDefault();
      event.stopPropagation();
      const card = deleteButton.closest(".material-card");
      if (card?.dataset.id) deleteMaterial(card.dataset.id);
      return;
    }
    const copyTag = event.target.closest("[data-copy-tag]");
    if (copyTag) {
      event.preventDefault();
      event.stopPropagation();
      copyText(copyTag.dataset.copyTag, `已复制：${copyTag.dataset.copyTag}`);
      return;
    }
    const linkCard = event.target.closest(".link-card");
    if (linkCard) {
      const card = linkCard.closest(".material-card");
      const url = card?.dataset.url;
      if (url) {
        event.preventDefault();
        event.stopPropagation();
        window.open(url, "_blank", "noopener");
      }
      return;
    }
    const card = event.target.closest(".material-card");
    if (card) {
      event.stopPropagation();
      return;
    }
  });
  document.body.addEventListener("dragstart", (event) => {
    const card = event.target.closest(".material-card");
    if (card?.classList.contains("free-card")) {
      event.preventDefault();
      return;
    }
    if (!card || event.target.closest("[data-resize-handle], [data-delete-card], [data-copy-tag]")) {
      event.preventDefault();
      return;
    }
    event.dataTransfer.setData("text/plain", card.dataset.id);
  });
  document.body.addEventListener("dragover", (event) => {
    const hasFiles = Array.from(event.dataTransfer?.items || []).some((item) => item.kind === "file");
    if (hasFiles || event.target.closest(".day-column")) event.preventDefault();
  });
  document.body.addEventListener("drop", (event) => {
    if (!event.dataTransfer?.getData("text/plain")) {
      handleExternalDrop(event);
      return;
    }

    const day = event.target.closest(".day-column");
    if (!day) {
      handleExternalDrop(event);
      return;
    }
    event.preventDefault();
    const existingId = event.dataTransfer.getData("text/plain");
    if (state.materials.some((item) => item.id === existingId)) {
      moveMaterial(existingId, day.dataset.date);
    } else {
      handleExternalDrop(event);
    }
  });
  el.detailPanel.addEventListener("input", (event) => {
    if (event.target.id !== "materialNote") return;
    const item = selectedItem();
    if (!item) return;
    item.note = event.target.value;
    save();
  });
  el.detailPanel.addEventListener("click", (event) => {
    const action = event.target.closest("[data-action]")?.dataset.action;
    if (!action) return;
    const item = selectedItem();
    if (action === "close-detail") { state.selectedId = null; render(); return; }
    if (!item) return;
    if (action === "open-url" && item.url) window.open(item.url, "_blank", "noopener");
    if (action === "copy-url" && item.url) copyText(item.url);
    if (action === "favorite") { item.favorite = !item.favorite; save(); render(); }
    if (action === "copy-prompt") copyPromptForMaterial(item);
    if (action === "paste-terms") pasteTermsFromClipboard(item);
    if (action === "delete") deleteMaterial(item.id);
    if (action === "crop") openCrop(item.id);
    if (action === "add-tag") addManualTag();
  });
  bindCropEvents();
}

load().then(() => {
  bindEvents();
  loadSettings();
  render();
});
