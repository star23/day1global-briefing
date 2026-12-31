import assert from "node:assert/strict";
import { test } from "node:test";
import { accounts, cachedSource, DAY, funding, parseBitview } from "./btc-sources";
import { computeAhr999, fetchBTCMetrics, fetchLatestAhr999 } from "./fetch-btc-metrics";
import { freshMetrics } from "./fresh-metrics";
import { calculateMarketRating } from "./market-rating";

const today = Math.floor(Date.now() / DAY) * DAY;
const date = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const columns = "date,lth_sopr_24h,sth_sopr_24h,lth_mvrv,nupl,lth_supply,supply,price_close".split(",");
const rows = Array.from({ length: 738 }, (_, i): [string, number, number, number, number, number, number, number] =>
  [date(today - (738-i)*DAY), 1.01, 0.98, 1.2, -0.04, 14e6 + i, 20e6, 50000]);

test("Bitview: 730 days with a full prior week and no gaps", () => {
  const result = parseBitview({ columns, rows });
  assert.equal(result.metrics.lthSupplyPercent, 70);
  assert.equal(result.metrics.nupl, -0.04);
  assert.equal(result.history.slice(-730)[0].netChange7d, 7);
  assert.equal(result.history.at(-1)?.netChange1d, 1);
  assert.throws(() => parseBitview({ columns, rows: rows.filter((_,i) => i !== 100) }));
  assert.throws(() => parseBitview({ columns, rows: rows.slice(0,-1) }));
});

test("cache coalesces concurrent reads, marks stale, backs off and expires", async t => {
  let now = today;
  t.mock.method(Date, "now", () => now);
  let hits = 0;
  const read = () => cachedSource("test", 3600000, async () => {
    if (++hits > 1) throw new Error("offline");
    return 42;
  });
  await Promise.all([read(), read()]);
  assert.equal((await read())?.stale, false);
  assert.equal(hits, 1);
  now += 3600001;
  assert.deepEqual(await read(), { data: 42, time: today, stale: true });
  await read();
  assert.equal(hits, 2);
  now += DAY;
  assert.equal(await read(), null);
});

test("OKX, Bitview, Binance, widget and partial scoring without an ETF subscription", async t => {
  let hits = 0;
  t.mock.method(globalThis,"fetch",async (input: string) => {
    hits++;
    const url = new URL(input);
    if (url.host === "bitview.space") return Response.json({ columns, rows });
    if (url.pathname.endsWith("fundingRate")) return Response.json([{ fundingRate: "-0.000071", fundingTime: Date.now() }]);
    if (url.pathname.endsWith("globalLongShortAccountRatio"))
      return Response.json(Array.from({ length: 8 }, (_,i) => ({
        timestamp: today - i*DAY, longShortRatio: "3", longAccount: "0.75" })));
    if (url.host !== "www.okx.com") return Response.json({code:"error"});
    const week = url.searchParams.get("bar") === "1Wutc";
    const step = week ? 7 * DAY : DAY;
    const end = Number(url.searchParams.get("after")) || today + step;
    const data = Array.from({ length: Number(url.searchParams.get("limit")) }, (_,i) =>
      [String(end - (i+1)*step),"","","",week ? String(50000 - i) : "50000","","","300"]);
    return Response.json({code:"0",data});
  });
  const metrics = await fetchBTCMetrics();
  assert.equal(metrics.fundingRate, -0.0071);
  assert.equal(metrics.longShortRatio, 3);
  assert.equal(metrics.longShortHistory?.at(-1)?.longPercent, 75);
  assert.equal(metrics.longShortHistory?.length, 7);
  assert.equal(metrics.wma200Price, 49901);
  assert.equal(metrics.lthMvrv, 1.2);
  const age = (today - Date.UTC(2009,0,3))/DAY;
  assert.equal(metrics.ahr999, Number((50000 / 10 ** (5.84 * Math.log10(age) - 17.01)).toFixed(4)));
  assert.equal(computeAhr999([]), null);
  const before = hits;
  assert.equal((await fetchLatestAhr999())?.ahr999, metrics.ahr999);
  await funding();
  await accounts();
  assert.equal(hits, before);

  const partial = calculateMarketRating(metrics, 50);
  assert.equal(partial.coverage, 91);
  assert.notEqual(partial.totalScore, null);
  assert.equal(partial.indicators[1].score, null);
  const stale = { ...metrics, stale: { lthMvrv: date(today), longShortRatio: date(today) } };
  const paused = calculateMarketRating(stale, 50);
  assert.equal(paused.coverage, 76);
  assert.equal(paused.totalScore, null);
  assert.equal(paused.dailyScore, null);
  assert.equal(freshMetrics(stale).lthMvrv, null);
  assert.deepEqual(freshMetrics(stale).longShortHistory, []);
  assert.equal(stale.lthMvrv, 1.2);
});
