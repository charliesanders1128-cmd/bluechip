import { createServer } from "node:http";

const apiKey = process.env.OPENAI_API_KEY?.trim();
const allowedOrigins = (process.env.BLUECHIP_ALLOWED_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
const port = Number(process.env.PORT ?? 8787);
const host = process.env.HOST ?? "0.0.0.0";
const model = process.env.OPENAI_MODEL ?? "gpt-4.1-mini";
const maxBodyBytes = 10_000;
const rateWindowMs = 10 * 60 * 1000;
const rateLimit = 20;
const requestCounts = new Map();
const companies = {
  AAPL: "Apple",
  MSFT: "Microsoft",
  NVDA: "NVIDIA",
  GOOGL: "Alphabet",
  AMZN: "Amazon",
  META: "Meta",
  TSLA: "Tesla",
  "BRK.B": "Berkshire Hathaway",
  JPM: "JPMorgan Chase",
  WMT: "Walmart",
};

function validOrigin(origin) {
  try {
    const url = new URL(origin);
    const localHost = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    return url.origin === origin && (url.protocol === "https:" || (url.protocol === "http:" && localHost));
  } catch {
    return false;
  }
}

if (!apiKey) {
  console.error("Set OPENAI_API_KEY in the backend environment.");
  process.exit(1);
}
if (!allowedOrigins.length || allowedOrigins.some((origin) => !validOrigin(origin))) {
  console.error("Set BLUECHIP_ALLOWED_ORIGINS to a comma-separated list of exact website origins.");
  process.exit(1);
}
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error("PORT must be a valid TCP port.");
  process.exit(1);
}

function respond(response, status, payload, origin) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...(origin ? {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Vary": "Origin",
    } : {}),
  });
  response.end(JSON.stringify(payload));
}

async function readJson(request) {
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBodyBytes) {
      const error = new Error("Request body is too large.");
      error.status = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    const error = new Error("Request body must be valid JSON.");
    error.status = 400;
    throw error;
  }
}

function validateMessages(value) {
  if (!Array.isArray(value) || value.length < 1 || value.length > 8) return null;
  const messages = [];
  let totalLength = 0;
  for (const item of value) {
    if (!item || !["user", "assistant"].includes(item.role) || typeof item.content !== "string") return null;
    const content = item.content.trim();
    if (!content || content.length > 1600) return null;
    totalLength += content.length;
    if (totalLength > 6000) return null;
    messages.push({ role: item.role, content });
  }
  return messages.at(-1)?.role === "user" ? messages : null;
}

function allowRequest(ip) {
  const now = Date.now();
  const record = requestCounts.get(ip);
  if (!record || now - record.startedAt >= rateWindowMs) {
    requestCounts.set(ip, { startedAt: now, count: 1 });
    return true;
  }
  if (record.count >= rateLimit) return false;
  record.count += 1;
  return true;
}

const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [ip, record] of requestCounts) {
    if (now - record.startedAt >= rateWindowMs) requestCounts.delete(ip);
  }
}, rateWindowMs);
cleanupTimer.unref();

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", "http://localhost");
  if (request.method === "GET" && url.pathname === "/health") {
    respond(response, 200, { ok: true });
    return;
  }

  const origin = request.headers.origin;
  if (!origin || !allowedOrigins.includes(origin)) {
    respond(response, 403, { error: "This website origin is not allowed." });
    return;
  }
  if (url.pathname !== "/api/assistant") {
    respond(response, 404, { error: "Endpoint not found." }, origin);
    return;
  }
  if (request.method === "OPTIONS") {
    response.writeHead(204, {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Max-Age": "600",
      "Vary": "Origin",
    });
    response.end();
    return;
  }
  if (request.method !== "POST") {
    respond(response, 405, { error: "Use POST for assistant requests." }, origin);
    return;
  }
  if (!allowRequest(request.socket.remoteAddress ?? "unknown")) {
    respond(response, 429, { error: "Too many requests. Please wait before trying again." }, origin);
    return;
  }

  try {
    const body = await readJson(request);
    const messages = validateMessages(body?.messages);
    const ticker = body?.ticker ?? "";
    if (!messages || typeof ticker !== "string" || (ticker !== "" && !Object.hasOwn(companies, ticker))) {
      respond(response, 400, { error: "Provide a valid question history and optional supported ticker." }, origin);
      return;
    }

    const companyContext = ticker
      ? ` The user selected ${companies[ticker]} (${ticker}) as a discussion topic. This does not imply a recommendation.`
      : "";
    const instructions = [
      "You are BlueChip's educational trading and investing research assistant.",
      "Explain general concepts, identify risks, and suggest neutral questions or reputable primary sources for further research.",
      "Do not give personalized investment advice or tell the user to buy, sell, or hold any specific security.",
      "Do not provide tailored entry or exit prices, trade timing, position sizes, or portfolio allocations.",
      "Do not claim to execute trades or interact with brokerages, wallets, or funds.",
      "You have no live market prices, news, or account information. Never invent current facts, and clearly say when current information must be verified.",
      "BlueChip's displayed prices are illustrative sample data and are not live quotes.",
      "Keep answers concise, balanced, and clear about uncertainty. Do not guarantee returns.",
      companyContext,
    ].join(" ");

    let upstream;
    try {
      upstream = await fetch("https://api.openai.com/v1/responses", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          instructions,
          input: messages,
          max_output_tokens: 500,
          store: false,
        }),
        signal: AbortSignal.timeout(30_000),
      });
    } catch (error) {
      const status = error.name === "TimeoutError" ? 504 : 502;
      respond(response, status, { error: status === 504 ? "The AI service timed out." : "Could not reach the AI service." }, origin);
      return;
    }
    if (!upstream.ok) {
      console.error(`OpenAI request failed with status ${upstream.status}.`);
      respond(response, 502, { error: "The AI service could not complete the request." }, origin);
      return;
    }

    const result = await upstream.json();
    const reply = (result.output ?? [])
      .filter((item) => item.type === "message" && item.role === "assistant")
      .flatMap((item) => item.content ?? [])
      .filter((item) => item.type === "output_text" && typeof item.text === "string")
      .map((item) => item.text)
      .join("\n")
      .trim();
    if (!reply) {
      respond(response, 502, { error: "The AI service returned no response text." }, origin);
      return;
    }
    respond(response, 200, { reply }, origin);
  } catch (error) {
    respond(response, error.status ?? 500, {
      error: error.status ? error.message : "The assistant request could not be processed.",
    }, origin);
  }
});

server.listen(port, host, () => {
  console.log(`BlueChip assistant API listening on ${host}:${port}`);
});
