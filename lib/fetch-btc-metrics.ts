import { accounts, bitview, cachedSource, DAY, funding } from "./btc-sources";
import type { BTCMetrics } from "./types";
export type { BTCMetrics } from "./types";

import { etfFlow } from "./etf-flow";
export interface LatestAhr999 {
  date: string;
  ahr999: number;
  btcPrice: number;
  stale?: boolean;
  updatedAt?: string;
}

/** 计算 RSI (Relative Strength Index) */
function calculateRSI(closes: number[], period: number = 14): number | null {
  if (closes.length < period + 1) return null;

  const changes: number[] = [];
  for (let i = 1; i < closes.length; i++) {
    changes.push(closes[i] - closes[i - 1]);
  }

  let avgGain = 0;
  let avgLoss = 0;

  for (let i = 0; i < period; i++) {
    if (changes[i] > 0) avgGain += changes[i];
    else avgLoss += Math.abs(changes[i]);
  }
  avgGain /= period;
  avgLoss /= period;

  for (let i = period; i < changes.length; i++) {
    const change = changes[i];
    if (change > 0) {
      avgGain = (avgGain * (period - 1) + change) / period;
      avgLoss = (avgLoss * (period - 1)) / period;
    } else {
      avgGain = (avgGain * (period - 1)) / period;
      avgLoss = (avgLoss * (period - 1) + Math.abs(change)) / period;
    }
  }

  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return Math.round((100 - 100 / (1 + rs)) * 10) / 10;
}

function calculateSMA(closes: number[], period: number): number | null {
  if (closes.length < period) return null;
  const values = closes.slice(-period);
  return values.reduce((sum, value) => sum + value, 0) / period;
}

function calculateEMA(closes: number[], period: number): number | null {
  if (closes.length < period) return null;

  const seed = closes
    .slice(0, period)
    .reduce((sum, value) => sum + value, 0) / period;
  const multiplier = 2 / (period + 1);
  let ema = seed;

  for (let i = period; i < closes.length; i++) {
    ema = closes[i] * multiplier + ema * (1 - multiplier);
  }

  return ema;
}

async function fetchBTCCandles(bar: "1Wutc" | "1Dutc"): Promise<string[][]> {
  const candles = new Map<number, string[]>();
  let after: string | null = null;

  const daily = bar === "1Dutc";
  for (let page = 0; page < (daily ? 4 : 3); page++) {
    const endpoint = page === 0 ? "candles" : "history-candles";
    const limit = page === 0 ? 300 : 100;
    const params = new URLSearchParams({
      instId: "BTC-USDT",
      bar,
      limit: String(limit),
    });
    if (after) params.set("after", after);

    const response = await fetch(
      `https://www.okx.com/api/v5/market/${endpoint}?${params.toString()}`,
      { cache: "no-store", signal: AbortSignal.timeout(8000) }
    ).catch((err) => {
      if (!daily || candles.size === 0) throw err;
      return null;
    });
    if (!response?.ok) {
      if (daily && candles.size) break;
      throw new Error(`OKX ${bar} candles 请求失败: ${response?.status}`);
    }

    const json = await response.json();
    if (json.code !== "0" || !Array.isArray(json.data) || json.data.length === 0) {
      break;
    }

    for (const candle of json.data as string[][]) {
      const timestamp = Number(candle[0]);
      if (Number.isFinite(timestamp) && !candles.has(timestamp)) candles.set(timestamp, candle);
    }
    if (daily && candles.size >= 365) break;

    const oldestTimestamp = Math.min(
      ...json.data.map((candle: string[]) => Number(candle[0]))
    );
    if (!Number.isFinite(oldestTimestamp) || String(oldestTimestamp) === after) {
      break;
    }
    after = String(oldestTimestamp);
  }

  return Array.from(candles.entries())
    .sort(([a], [b]) => a - b)
    .map(([, candle]) => candle);
}

function dailyAverages(candles: string[][]) {
  const closes: number[] = [];
  for (let i = candles.length - 1; i >= 0; i--) {
    const close = Number(candles[i][4]);
    if (!Number.isFinite(close) || close <= 0) break;
    if (i + 1 < candles.length && Number(candles[i + 1][0]) - Number(candles[i][0]) !== 86_400_000) break;
    closes.push(close);
  }
  closes.reverse();
  const ma120 = calculateSMA(closes, 120);
  const ma200 = calculateSMA(closes, 200);
  const ma365 = calculateSMA(closes, 365);
  return {
    ma120Price: ma120 === null ? null : Math.round(ma120),
    ma200Price: ma200 === null ? null : Math.round(ma200),
    ma365Price: ma365 === null ? null : Math.round(ma365),
    ma365Ratio: ma365 === null ? null : Number((closes[closes.length - 1] / ma365).toFixed(2)),
  };
}


export function computeAhr999(candles: string[][]): LatestAhr999 | null {
  const days = candles.slice(-200);
  if (days.length !== 200 || days.some((c, i) =>
    !Number.isFinite(Number(c[4])) || Number(c[4]) <= 0 ||
    Number(c[0]) !== Number(days[0][0]) + i * DAY)) return null;
  const time = Number(days[199][0]);
  const age = (time - Date.UTC(2009, 0, 3)) / DAY;
  if (!(age > 0)) return null;
  const cost = Math.exp(days.reduce((sum, c) => sum + Math.log(Number(c[4])), 0) / 200);
  const model = 10 ** (5.84 * Math.log10(age) - 17.01);
  const btcPrice = Number(days[199][4]);
  return { date: new Date(time).toISOString().slice(0, 10), btcPrice,
    ahr999: Number((btcPrice ** 2 / cost / model).toFixed(4)) };
}

function daily() {
  return cachedSource("daily", 3600000, async () => {
    const candles = await fetchBTCCandles("1Dutc");
    const latest = computeAhr999(candles);
    if (!latest || latest.date !== new Date(Date.now()).toISOString().slice(0, 10)) throw new Error("Invalid OKX daily history");
    return { candles, latest };
  });
}

export async function fetchLatestAhr999(): Promise<LatestAhr999 | null> {
  const entry = await daily();
  return entry && { ...entry.data.latest, stale: entry.stale, updatedAt: new Date(entry.time).toISOString() };
}

function weekly() {
  return cachedSource("weekly", 3600000, async () => {
    const candles = await fetchBTCCandles("1Wutc");
    const age = Date.now() - Number(candles.at(-1)?.[0]);
    if (candles.length < 200 || !(age >= 0 && age < 7 * DAY) ||
        candles.some((c, i) => !Number.isFinite(Number(c[4])) || Number(c[4]) <= 0 ||
          (i && Number(c[0]) - Number(candles[i-1][0]) !== 7 * DAY)))
      throw new Error("Invalid OKX weekly history");
    return candles.map(c => Number(c[4]));
  });
}

export async function fetchBTCMetrics(): Promise<BTCMetrics> {
  const defaultMetrics: BTCMetrics = {
    ahr999: null,
    weeklyRsi: null,
    volume24h: null,
    volumeChangePercent: null,
    sthSopr: null,
    lthSopr: null,
    lthSupplyPercent: null,
    wma200Price: null,
    wma200Multiplier: null,
    ma120Price: null,
    ma200Price: null,
    ema300WeekPrice: null,
    nupl: null,
    lthMvrv: null,
    ma365Price: null,
    ma365Ratio: null,
    etfFlowUsd: null,
    etfFlowDays: [],
    fundingRate: null,
    longShortRatio: null,
    longShortHistory: [],
  };

  try {
    const [week, day, chain, rate, ratio, etf] = await Promise.all([
      weekly(), daily(), bitview(), funding(), accounts(),
      etfFlow(),
    ]);
    const stale: Record<string, string> = {};
    const mark = (entry: { stale: boolean; time: number } | null, fields: string[]) => {
      if (entry?.stale) for (const key of fields) stale[key] = new Date(entry.time).toISOString();
    };
    mark(day, ["ahr999", "ma365Ratio", "volumeChangePercent", "ma120Price", "ma200Price", "ma365Price", "volume24h"]);
    mark(week, ["weeklyRsi", "wma200Multiplier", "wma200Price", "ema300WeekPrice"]);
    mark(chain, ["lthSopr", "sthSopr", "nupl", "lthMvrv", "lthSupplyPercent"]);
    mark(etf, ["etfFlowUsd"]);
    mark(rate, ["fundingRate"]);
    mark(ratio, ["longShortRatio"]);
    const dailyCandles = day?.data.candles ?? [];
    const weeklyCloses = week?.data ?? [];
    const wma = calculateSMA(weeklyCloses, 200);
    const weeklyRsi = calculateRSI(weeklyCloses, 14);
    const ema300Week = calculateEMA(weeklyCloses, 300);
    const ema300WeekPrice = ema300Week === null ? null : Math.round(ema300Week);

    if (ema300WeekPrice !== null) {
      console.log(
        `[OKX] 300W EMA = $${ema300WeekPrice.toLocaleString()} (${weeklyCloses.length} weeks)`
      );
    }

    // --- 成交量分析 ---
    let volume24h: number | null = null;
    let volumeChangePercent: number | null = null;
    const volumes = dailyCandles.map(c => Number.parseFloat(c[7]));
    if (volumes.length) {
      volume24h = volumes[volumes.length - 1];
      if (volumes.length >= 30) {
        const last30 = volumes.slice(-30);
        const avg30d = last30.reduce((a, b) => a + b, 0) / last30.length;
        if (avg30d > 0) volumeChangePercent = Math.round(((volume24h - avg30d) / avg30d) * 1000) / 10;
      }
    }

    return {
      ...defaultMetrics, ...chain?.data.metrics, ...rate?.data, ...ratio?.data,
      stale,
      etfFlowDate: etf?.data.at(-1)?.date,
      etfFlowUsd: etf?.data.at(-1)?.flowUsd ?? null,
      etfFlowDays: etf?.data.slice(-6).reverse().map(row => row.flowUsd) ?? [],
      ahr999: day?.data.latest.ahr999 ?? null,
      wma200Price: wma ? Math.round(wma) : null,
      wma200Multiplier: wma ? Number((weeklyCloses[weeklyCloses.length - 1] / wma).toFixed(2)) : null,
      weeklyRsi,
      volume24h,
      volumeChangePercent,
      ...dailyAverages(dailyCandles),
      ema300WeekPrice,
    };
  } catch (err) {
    console.error("获取 BTC metrics 出错:", err);
    return defaultMetrics;
  }
}
