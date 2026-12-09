const API_URL = "https://api.oropocket.com/public/prices";
const SOURCE_URL = "https://blog.oropocket.com/free-gold-silver-price-api-india/";

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    // The public quote feed is limited to 10 requests per minute. Cache it at our edge.
    "Cache-Control": status === 200 ? "public, max-age=60, stale-while-revalidate=30" : "no-store",
    "Netlify-CDN-Cache-Control": status === 200 ? "public, max-age=60, stale-while-revalidate=30" : "no-store"
  }
});

const roundRate = value => Math.round((value + Number.EPSILON) * 100) / 100;

export default async request => {
  if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);

  try {
    const response = await fetch(API_URL, {
      cache: "no-store",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8000)
    });
    if (response.status === 429) throw new Error("OroPocket public API rate limit reached; retry after a minute.");
    if (!response.ok) throw new Error(`OroPocket returned HTTP ${response.status}.`);

    const body = await response.json();
    const data = body?.data;
    const gold24k = Number(data?.gold?.buy);
    const silver = Number(data?.silver?.buy);
    const quoteAt = new Date(data?.timestamp);
    if (!Number.isFinite(gold24k) || gold24k <= 0 || !Number.isFinite(silver) || silver <= 0 || Number.isNaN(quoteAt.getTime())) {
      throw new Error("OroPocket returned an incomplete or invalid live quote.");
    }

    const updatedAt = new Intl.DateTimeFormat("en-IN", {
      dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata"
    }).format(quoteAt) + " IST";

    return json({
      gold22k: roundRate(gold24k * 916 / 999),
      gold24k: roundRate(gold24k),
      gold18k: roundRate(gold24k * 750 / 999),
      silver: roundRate(silver),
      updatedAt,
      quoteAt: quoteAt.toISOString(),
      fetchedAt: new Date().toISOString(),
      source: SOURCE_URL,
      sourceName: "OroPocket public live buy quote",
      apiSource: API_URL,
      attribution: "Gold and silver buy quotes in INR per gram, before GST. 22K and 18K are purity conversions from the 24K gold quote. This is not Ayyanar's retail jewellery rate.",
      live: true
    });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Unable to read OroPocket live rates." }, 502);
  }
};
