import { cachedSource, DAY, redis } from "./btc-sources";

type Flow = { date: string; flowUsd: number };
const endpoint = "https://openapi.sosovalue.com/openapi/v1/etfs/summary-history?symbol=BTC&country_code=US&limit=30";

export function parseEtf(payload: {code: number; data: unknown}): Flow[] {
  if (payload.code !== 0 || !Array.isArray(payload.data) || !payload.data.length)
    throw new Error("Invalid ETF response");
  const byDate = new Map<string, number>();
  for (const { date, total_net_inflow: raw } of payload.data) {
    // A missing report isn't a zero-flow trading day.
    if (raw == null || raw === "") continue;
    const flowUsd = typeof raw === "string" && raw.trim() ? Number(raw) : raw;
    const time = Date.parse(date);
    if (!Number.isFinite(flowUsd) || !Number.isFinite(time) || time > Date.now() ||
        new Date(time).toISOString().slice(0, 10) !== date ||
        (byDate.has(date) && byDate.get(date) !== flowUsd))
      throw new Error("Invalid ETF row");
    byDate.set(date, flowUsd);
  }
  const rows = Array.from(byDate, ([date, flowUsd]) => ({ date, flowUsd }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const latest = rows.at(-1);
  if (!latest || Date.now() - Date.parse(latest.date) >= 5 * DAY)
    throw new Error("ETF report out of date");
  return rows;
}

type Reserve = () => Promise<boolean>;

export async function loadEtf(key: string, reserve: Reserve) {
  // Never release early on failure: even rejected upstream requests count.
  if (!await reserve()) throw new Error("ETF hourly quota reserved");
  const res = await fetch(endpoint, {
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000),
    headers: { "x-soso-api-key": key, accept: "application/json" },
  });
  if (!res.ok) throw new Error("ETF HTTP " + res.status);
  return parseEtf(await res.json());
}

export async function etfFlow() {
  const key = process.env.SOSO_API_KEY?.trim();
  if (!key || !redis || process.env.SOSO_PUBLIC_DISPLAY === "false") return null;
  const store = redis;
  return cachedSource("soso-us-btc", 3600000, () => loadEtf(key, async () =>
    await store.set("soso:us-btc:hour", "1", { nx: true, ex: 3600 }) === "OK"
  ), 3 * DAY);
}

export function etfChart(rows: Flow[], prices: Map<string, number>, days: number) {
  const last = rows.at(-1);
  if (!last) return [];
  const cutoff = Date.parse(last.date) - (days - 1) * DAY;
  return rows.map(({ date, flowUsd }, i) => ({
    date, flowUsd: Math.round(flowUsd), price: prices.get(date) ?? null,
    flow7dSum: i < 6 ? null : Math.round(rows.slice(i - 6, i + 1).reduce((sum, p) => sum + p.flowUsd, 0)),
  })).filter(row => Date.parse(row.date) >= cutoff);
}
