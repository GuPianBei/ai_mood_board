import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(__dirname, "public");
const dataDir = path.join(__dirname, "data");
const boardPath = path.join(dataDir, "board.json");
const envPath = path.join(__dirname, ".env");

const PROVIDERS = {
  gemini: {
    label: "Gemini",
    defaultModel: "gemini-2.0-flash",
    defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
    needsKey: true
  },
  dashscope: {
    label: "DashScope / 通义千问",
    defaultModel: "qwen-vl-plus",
    defaultBaseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    needsKey: true
  },
  openai: {
    label: "OpenAI",
    defaultModel: "gpt-4.1-mini",
    defaultBaseUrl: "https://api.openai.com/v1",
    needsKey: true
  },
  custom: {
    label: "Custom compatible",
    defaultModel: "qwen-vl-plus",
    defaultBaseUrl: "",
    needsKey: true
  },
  local: {
    label: "Local mock",
    defaultModel: "local",
    needsKey: false
  }
};

await loadEnvFile(envPath);
await ensureBoardFile();

const port = Number(process.env.PORT || 5173);

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml"
};

function sendJson(res, status, payload) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : {};
}

async function loadEnvFile(filePath) {
  if (!existsSync(filePath)) return;
  const raw = await readFile(filePath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const [key, ...valueParts] = trimmed.split("=");
    process.env[key] = valueParts.join("=").trim().replace(/^["']|["']$/g, "");
  }
}

function normalizeProvider(provider) {
  const key = String(provider || process.env.AI_PROVIDER || "").trim().toLowerCase();
  return PROVIDERS[key] ? key : "gemini";
}

function encodeSetting(value = "") {
  return Buffer.from(String(value), "utf8").toString("base64");
}

function decodeSetting(value = "") {
  if (!value) return "";
  try {
    return Buffer.from(String(value), "base64").toString("utf8");
  } catch {
    return "";
  }
}

function currentSettings() {
  const provider = normalizeProvider();
  const fallbackKey = provider === "openai" ? process.env.OPENAI_API_KEY || "" : "";
  const fallbackModel = provider === "openai" ? process.env.OPENAI_MODEL || "" : "";
  const model = process.env.AI_MODEL || fallbackModel || PROVIDERS[provider].defaultModel;
  const apiKey = process.env.AI_API_KEY || fallbackKey;
  const baseUrl = process.env.AI_BASE_URL || PROVIDERS[provider].defaultBaseUrl || "";
  const prompt = decodeSetting(process.env.AI_PROMPT_B64);

  return {
    provider,
    providerLabel: PROVIDERS[provider].label,
    hasApiKey: Boolean(apiKey),
    model,
    baseUrl,
    prompt,
    needsKey: PROVIDERS[provider].needsKey
  };
}

async function saveSettings({ provider, apiKey, model, baseUrl, prompt, clearApiKey = false }) {
  const normalizedProvider = normalizeProvider(provider);
  const incomingKey = String(apiKey || "").trim();
  const legacyKey = normalizedProvider === "openai" ? process.env.OPENAI_API_KEY || "" : "";
  const normalizedKey = clearApiKey ? "" : incomingKey || process.env.AI_API_KEY || legacyKey;
  const normalizedModel = String(model || "").trim() || PROVIDERS[normalizedProvider].defaultModel;
  const normalizedBaseUrl = String(baseUrl || "").trim() || PROVIDERS[normalizedProvider].defaultBaseUrl || "";
  const normalizedPrompt = String(prompt || "").trim();

  process.env.AI_PROVIDER = normalizedProvider;
  process.env.AI_API_KEY = normalizedKey;
  process.env.AI_MODEL = normalizedModel;
  process.env.AI_BASE_URL = normalizedBaseUrl;
  process.env.AI_PROMPT_B64 = encodeSetting(normalizedPrompt);

  await writeFile(envPath, [
    `AI_PROVIDER=${normalizedProvider}`,
    `AI_API_KEY=${normalizedKey}`,
    `AI_MODEL=${normalizedModel}`,
    `AI_BASE_URL=${normalizedBaseUrl}`,
    `AI_PROMPT_B64=${process.env.AI_PROMPT_B64}`,
    `PORT=${process.env.PORT || 5173}`
  ].join("\n") + "\n", "utf8");
}

async function ensureBoardFile() {
  await mkdir(dataDir, { recursive: true });
  if (!existsSync(boardPath)) {
    await writeFile(boardPath, JSON.stringify({ materials: [], notes: {} }, null, 2), "utf8");
  }
}

async function readBoard() {
  await ensureBoardFile();
  const raw = await readFile(boardPath, "utf8");
  const data = JSON.parse(raw || "{}");
  return {
    materials: Array.isArray(data.materials) ? data.materials : [],
    notes: data.notes && typeof data.notes === "object" ? data.notes : {}
  };
}

async function writeBoard(data) {
  const clean = {
    materials: Array.isArray(data.materials) ? data.materials : [],
    notes: data.notes && typeof data.notes === "object" ? data.notes : {}
  };
  await mkdir(dataDir, { recursive: true });
  await writeFile(boardPath, JSON.stringify(clean, null, 2), "utf8");
  return clean;
}

function fallbackTerms(source = {}) {
  const screenshotTerms = [
    ["撕纸边缘卡片", "material"],
    ["暖白纸张底色", "color"],
    ["不规则纸片轮廓", "component"],
    ["轻微纸纹颗粒", "material"],
    ["柔和投影层级", "hierarchy"],
    ["悬浮关键词胶囊", "interaction"],
    ["截图主体居中裁切", "layout"],
    ["手作拼贴素材墙", "layout"],
    ["低对比灰色辅助字", "typography"],
    ["拖拽缩放卡片窗口", "interaction"]
  ];
  const linkTerms = [
    ["外部素材链接卡片", "component"],
    ["来源域名信息层", "hierarchy"],
    ["封面占位容器", "component"],
    ["悬浮关键词入口", "interaction"],
    ["收藏状态标记", "interaction"],
    ["轻量素材库筛选", "layout"],
    ["低干扰工具栏", "interaction"],
    ["链接预览纸片", "component"]
  ];

  const list = [["AI未完成分析", "status"]];
  return {
    title: source.title || "界面参考",
    summary: "本地占位关键词。配置 Gemini API Key 后会基于图片重新提炼更准确的复刻词。",
    terms: list.map(([label, category]) => ({ label, category, confidence: 0 })),
    provider: "local",
    mock: true
  };
}

function extractJson(text) {
  const match = String(text || "").match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    return JSON.parse(match[0]);
  } catch {
    return null;
  }
}

function parseDataUrl(dataUrl = "") {
  const match = String(dataUrl).match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1], base64: match[2] };
}

function keywordPrompt(payload = {}) {
  const customPrompt = decodeSetting(process.env.AI_PROMPT_B64).trim();
  const basePrompt = customPrompt || [
    "你是资深 UI/视觉设计拆解师。请基于这张截图的具体使用场景和界面语境，从专业 UI/视觉设计角度，提炼 8-12 个最关键的实际关键词。",
    "关键词必须能直接用于复刻类似设计或检索类似参考。",
    "覆盖布局结构、组件形态、字体、颜色、材质、层级关系、交互定义、装饰元素。",
    "避免抽象评价，不要输出高级感、简洁、好看、氛围感、现代、舒适、精致等评价词。",
    "每个关键词要具体到可执行形态，例如：居中窄栏布局、暖白纸张背景、不规则撕纸边缘、低对比灰色小字、柔和外投影、悬浮胶囊标签。"
  ].join("\n");

  const context = payload.imageData
    ? "素材类型：截图或图片素材。请只基于可见画面提炼。"
    : `素材类型：链接素材。\n链接：${payload.url || ""}\n标题：${payload.title || ""}\n备注：${payload.note || ""}`;

  return [
    basePrompt,
    context,
    "输出要求：只返回 JSON，不要 Markdown。格式：",
    "{\"title\":\"...\",\"summary\":\"...\",\"terms\":[{\"label\":\"...\",\"category\":\"layout|component|typography|color|material|hierarchy|interaction|decoration|other\",\"confidence\":0.8}]}"
  ].join("\n\n");
}

function normalizeGeneratedTerms(parsed, provider) {
  if (!parsed?.terms?.length) throw new Error(`${provider} response did not include valid terms`);
  const terms = parsed.terms
    .filter((term) => term?.label)
    .map((term) => ({
      label: String(term.label).trim(),
      category: String(term.category || "other").trim(),
      confidence: Number(term.confidence || 0.8)
    }));

  return {
    title: parsed.title || "界面参考",
    summary: parsed.summary || "",
    terms: terms.slice(0, 12),
    provider,
    mock: false
  };
}

async function generateWithGemini(payload, settings) {
  const image = parseDataUrl(payload.imageData);
  const parts = [{ text: keywordPrompt(payload) }];
  if (image) {
    parts.push({ inline_data: { mime_type: image.mimeType, data: image.base64 } });
  }

  const endpoint = `${settings.baseUrl || "https://generativelanguage.googleapis.com/v1beta"}/models/${encodeURIComponent(settings.model)}:generateContent?key=${encodeURIComponent(process.env.AI_API_KEY || process.env.OPENAI_API_KEY || "")}`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts }],
      generationConfig: {
        temperature: 0.25,
        maxOutputTokens: 900,
        responseMimeType: "application/json"
      }
    })
  });

  const data = await response.json();
  if (!response.ok) throw new Error(data?.error?.message || "Gemini request failed");
  const text = data.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("\n") || "";
  return normalizeGeneratedTerms(extractJson(text), "gemini");
}

async function generateWithOpenAI(payload, settings) {
  const apiKey = process.env.AI_API_KEY || process.env.OPENAI_API_KEY || "";
  const content = [{ type: "input_text", text: keywordPrompt(payload) }];
  if (payload.imageData) {
    content.push({ type: "input_image", image_url: payload.imageData });
  }

  const endpoint = `${settings.baseUrl || "https://api.openai.com/v1"}/responses`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: settings.model,
      input: [{ role: "user", content }],
      temperature: 0.25,
      max_output_tokens: 900
    })
  });

  const data = await response.json();
  if (!response.ok) throw new Error(data?.error?.message || "OpenAI request failed");
  const text = data.output_text ||
    data.output?.flatMap((item) => item.content || [])
      .map((item) => item.text || "")
      .join("\n");
  return normalizeGeneratedTerms(extractJson(text), "openai");
}

function chatCompletionsEndpoint(baseUrl) {
  const clean = String(baseUrl || "").replace(/\/+$/, "");
  return clean.endsWith("/chat/completions") ? clean : `${clean}/chat/completions`;
}

async function generateWithOpenAICompatible(payload, settings) {
  const apiKey = process.env.AI_API_KEY || "";
  const content = [{ type: "text", text: keywordPrompt(payload) }];
  if (payload.imageData) {
    content.push({ type: "image_url", image_url: { url: payload.imageData } });
  }

  const response = await fetch(chatCompletionsEndpoint(settings.baseUrl), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: settings.model,
      messages: [{ role: "user", content }],
      temperature: 0.25,
      max_tokens: 900
    })
  });

  const data = await response.json();
  if (!response.ok) {
    const message = data?.error?.message || data?.message || `${settings.providerLabel || settings.provider} request failed`;
    throw new Error(message);
  }

  const text = data.choices?.[0]?.message?.content || "";
  return normalizeGeneratedTerms(extractJson(text), settings.provider);
}

async function generateTerms(payload) {
  const settings = currentSettings();
  if (settings.provider === "local" || (settings.needsKey && !settings.hasApiKey)) {
    return fallbackTerms(payload);
  }

  try {
    if (settings.provider === "gemini") return await generateWithGemini(payload, settings);
    if (settings.provider === "dashscope") return await generateWithOpenAICompatible(payload, settings);
    if (settings.provider === "openai") return await generateWithOpenAI(payload, settings);
    if (settings.provider === "custom") {
      if (!settings.baseUrl) throw new Error("Custom provider needs AI_BASE_URL");
      return await generateWithOpenAICompatible(payload, settings);
    }
  } catch (error) {
    const fallback = fallbackTerms(payload);
    return {
      ...fallback,
      summary: `${fallback.summary} API 调用失败：${error.message || "unknown error"}`,
      providerError: error.message || "unknown error"
    };
  }

  return fallbackTerms(payload);
}

async function serveStatic(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const requested = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
  const target = path.normalize(path.join(publicDir, requested));

  if (!target.startsWith(publicDir) || !existsSync(target)) {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }

  const ext = path.extname(target).toLowerCase();
  const file = await readFile(target);
  res.writeHead(200, {
    "content-type": mimeTypes[ext] || "application/octet-stream",
    "cache-control": "no-cache, no-store, must-revalidate",
    pragma: "no-cache",
    expires: "0"
  });
  res.end(file);
}

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);

    if (req.method === "GET" && url.pathname === "/api/health") {
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/board") {
      sendJson(res, 200, await readBoard());
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/board") {
      sendJson(res, 200, await writeBoard(await readJson(req)));
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/settings") {
      sendJson(res, 200, currentSettings());
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/settings") {
      await saveSettings(await readJson(req));
      sendJson(res, 200, { ok: true, ...currentSettings() });
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/generate-terms") {
      sendJson(res, 200, await generateTerms(await readJson(req)));
      return;
    }

    if (req.method === "GET") {
      await serveStatic(req, res);
      return;
    }

    sendJson(res, 405, { error: "Method not allowed" });
  } catch (error) {
    sendJson(res, 500, { error: error.message || "Unexpected server error" });
  }
}).listen(port, () => {
  console.log(`AI moodboard running at http://localhost:${port}`);
});
