const SOURCE_URLS = [
  "https://www.thangamayil.com/",
  "https://www.thangamayil.com/landing/index/"
];

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    // Keep edge/browser copies short-lived so the site can follow board changes.
    "Cache-Control": status === 200 ? "public, max-age=30, stale-while-revalidate=60" : "no-store",
    "Netlify-CDN-Cache-Control": status === 200 ? "public, durable, max-age=30, stale-while-revalidate=60" : "no-store"
  }
});

function rateText(html) {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;|&#xA0;/gi, " ")
    .replace(/&#(?:x([\da-f]+)|(\d+));/gi, (_, hex, decimal) => {
      const code = Number.parseInt(hex || decimal, hex ? 16 : 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : " ";
    })
    .replace(/&rupee;/gi, "₹")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function readRate(text, labelPattern, name, required = true) {
  const match = text.match(labelPattern);
  if (!match) {
    if (!required) return 0;
    throw new Error(`Could not read ${name} from Thangamayil's rate board.`);
  }
  const value = Number(match[1].replace(/,/g, ""));
  if (!Number.isFinite(value) || value <= 0) throw new Error(`Thangamayil returned an invalid ${name} rate.`);
  return value;
}

function extractBoard(text, source) {
  const gold = purity => new RegExp(
    `GOLD\\s*RATE\\s*${purity}\\s*K\\s*(?:\\(\\s*1\\s*g(?:m)?\\s*\\)|1\\s*g(?:m)?)\\s*:?\\s*(?:₹\\s*)?([\\d,]+(?:\\.\\d+)?)`,
    "i"
  );
  const silverPattern = /SILVER\s*RATE\s*(?:\(\s*1\s*g(?:m)?\s*\)|1\s*g(?:m)?)\s*:?\s*(?:₹\s*)?([\d,]+(?:\.\d+)?)/i;
  const updatedAt = text.match(/Last\s*updated\s*Time\s*:?\s*([^|]{5,50}?)(?=\s+RATE\s+HISTORY|\s+Links|$)/i)?.[1]?.trim() || "Update time not shown";

  return {
    gold22k: readRate(text, gold(22), "22K gold"),
    gold24k: readRate(text, gold(24), "24K gold", false),
    gold18k: readRate(text, gold(18), "18K gold", false),
    silver: readRate(text, silverPattern, "silver"),
    updatedAt,
    fetchedAt: new Date().toISOString(),
    source,
    live: true
  };
}

export default async request => {
  if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);

  const errors = [];
  for (const source of SOURCE_URLS) {
    try {
      const response = await fetch(source, {
        cache: "no-store",
        headers: {
          Accept: "text/html,application/xhtml+xml",
          "User-Agent": "Mozilla/5.0 (compatible; AyyanarRateReader/1.0)"
        },
        signal: AbortSignal.timeout(4500)
      });
      if (!response.ok) throw new Error(`Thangamayil returned HTTP ${response.status}.`);
      return json(extractBoard(rateText(await response.text()), source));
    } catch (error) {
      errors.push(error instanceof Error ? error.message : "Unable to read this Thangamayil page.");
    }
  }

  return json({ error: errors.join(" ") || "Unable to read Thangamayil rates." }, 502);
};
