import { Redis } from "@upstash/redis";
import { accountRatioWeek } from "./binance-account-ratio";

export const DAY = 86_400_000;
const HOUR = DAY / 24;
const { KV_REST_API_URL: url, KV_REST_API_TOKEN: token } = process.env;
export const redis = url && token ? new Redis({ url, token }) : null;
type Entry<T> = { data: T; time: number };
const memory = new Map<string, Entry<unknown>>();
const retryAt = new Map<string, number>();
const pending = new Map<string, Promise<unknown>>();

export function cachedSource<T>(name: string, ttl: number, load: () => Promise<T>, maxAge = DAY) {
  const key = "btc:v1:" + name;
  type Result = (Entry<T> & { stale: boolean }) | null;
  async function read(): Promise<Result> {
    let last = memory.get(key) as Entry<T> | undefined;
    const fresh = (time: number) => Date.now() - time < ttl &&
      Math.floor(time / DAY) === Math.floor(Date.now() / DAY);
    if (redis && (!last || !fresh(last.time))) {
      const shared = await redis.get<Entry<T>>(key).catch(() => null);
      if (shared && (!last || shared.time > last.time)) {
        last = shared;
        memory.set(key, last);
      }
    }
    if (last && fresh(last.time)) return { ...last, stale: false };
    const fallback = last && Date.now() - last.time < maxAge ? { ...last, stale: true } : null;
    if ((retryAt.get(key) ?? 0) > Date.now()) return fallback;
    try {
      const entry = { data: await load(), time: Date.now() };
      memory.set(key, entry);
      if (redis) await redis.set(key, entry, { ex: maxAge / 1000 }).catch(() => console.warn("BTC cache write failed", name));
      return { ...entry, stale: false };
    } catch (err) {
      console.warn("BTC source unavailable", name, err instanceof Error ? err.message : "unknown");
      retryAt.set(key, Date.now() + 300_000);
      return fallback;
    }
  }
  const active = pending.get(key) as Promise<Result> | undefined;
  if (active) return active;
  const request = read().finally(() => pending.delete(key));
  pending.set(key, request);
  return request;
}

async function getJSON(path: string) {
  const res = await fetch(path, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error("HTTP " + res.status);
  return res.json();
}

const columns = "date,lth_sopr_24h,sth_sopr_24h,lth_mvrv,nupl,lth_supply,supply,price_close";
type Row = [string, number, number, number, number, number, number, number];

export function parseBitview(table: { columns: string[]; rows: Row[] }) {
  if (table.columns?.join() !== columns || !Array.isArray(table.rows) || table.rows.length < 737)
    throw new Error("Incomplete Bitview history");
  const rows = table.rows;
  const history = rows.map(([date, , , , , supply, , price], i) => {
    if (!Number.isFinite(Date.parse(date)) || (i && Date.parse(date) - Date.parse(rows[i-1][0]) !== DAY) ||
        !Number.isFinite(supply) || supply <= 0 || !Number.isFinite(price) || price <= 0)
      throw new Error("Invalid Bitview day");
    return { date, supply, price,
      netChange1d: i ? Math.round(supply - rows[i-1][5]) : null,
      netChange7d: i >= 7 ? Math.round(supply - rows[i-7][5]) : null };
  });
  const [date, lthSopr, sthSopr, lthMvrv, nupl, supply, circulating] = rows[rows.length-1];
  if (![lthSopr, sthSopr, lthMvrv, circulating].every(v => Number.isFinite(v) && v > 0) ||
      !Number.isFinite(nupl) || circulating < supply ||
      Date.parse(date) !== Math.floor(Date.now() / DAY) * DAY - DAY)
    throw new Error("Missing completed UTC day");
  return { history, metrics: { lthSopr, sthSopr, lthMvrv, nupl,
    lthSupplyPercent: Number((100 * supply / circulating).toFixed(1)) } };
}

export function bitview() {
  return cachedSource("bitview", DAY, async () => parseBitview(await getJSON(
    "https://bitview.space/api/series/" + columns.slice(5) + "/date/table?start=-739&end=-1"
  )), 7 * DAY);
}

type Exchange = "OKX" | "Binance";

function derivative<T>(name: string, read: (source: Exchange) => Promise<T>) {
  return cachedSource(name + ":okx-first", HOUR, async () => {
    try {
      return await read("OKX");
    } catch (error) {
      console.warn("OKX unavailable, trying Binance", name, error instanceof Error ? error.message : "unknown");
      return read("Binance");
    }
  });
}

async function okxRows(path: string) {
  const body = await getJSON("https://www.okx.com/api/v5/" + path);
  if (body.code !== "0" || !Array.isArray(body.data)) throw new Error("Invalid OKX response");
  return body.data;
}

export function funding() {
  return derivative("funding", async fundingSource => {
    const rows = fundingSource === "OKX"
      ? await okxRows("public/funding-rate-history?instId=BTC-USDT-SWAP&limit=3")
      : await getJSON("https://fapi.binance.com/fapi/v1/fundingRate?symbol=BTCUSDT&limit=1");
    let latest = 0;
    let fundingRate: number | null = null;
    const now = Date.now();
    for (const row of rows) {
      const time = Number(row.fundingTime);
      const raw = fundingSource === "OKX" ? row.realizedRate : row.fundingRate;
      if (!(time > latest && time <= now && now - time < 12 * HOUR)) continue;
      if (typeof raw !== "number" && !(typeof raw === "string" && raw.trim())) continue;
      if (!Number.isFinite(Number(raw))) continue;
      latest = time;
      fundingRate = Number((Number(raw) * 100).toFixed(6));
    }
    if (fundingRate === null) throw new Error("No recent settled funding rate");
    return { fundingRate, fundingSource, fundingTime: latest };
  });
}

export function accounts() {
  return derivative("accounts", async longShortSource => {
    const rows = longShortSource === "OKX"
      ? (await okxRows("rubik/stat/contracts/long-short-account-ratio-contract?instId=BTC-USDT-SWAP&period=1D&limit=8"))
          .map(([time, ratio]: string[]) => ({ time, global_account_long_short_ratio: ratio }))
      : (await getJSON("https://fapi.binance.com/futures/data/globalLongShortAccountRatio?symbol=BTCUSDT&period=1d&limit=8"))
          .map((row: Record<string, string>) => ({
            time: row.timestamp, global_account_long_short_ratio: row.longShortRatio,
            global_account_long_percent: row.longAccount?.trim() ? Number(row.longAccount) * 100 : null,
          }));
    const longShortHistory = accountRatioWeek(rows);
    const latest = longShortHistory.at(-1);
    if (!latest || Date.now() - Date.parse(latest.date) >= 2 * DAY || longShortHistory.some(d => d.ratio === null))
      throw new Error("Incomplete account history");
    return { longShortRatio: latest.ratio, longShortHistory, longShortSource };
  });
}
