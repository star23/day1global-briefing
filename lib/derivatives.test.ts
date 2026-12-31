import assert from "node:assert/strict";
import { test } from "node:test";
import { accounts, funding, DAY } from "./btc-sources";

test("OKX primary, independent fallback, then stale data from each last good source", async t => {
  let now = Date.UTC(2026, 11, 31, 6);
  t.mock.method(Date, "now", () => now);
  let failRatio = false;
  let offline = false;
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (input: string) => {
    calls.push(input);
    if (offline) throw new Error("offline");
    if (input.includes("funding-rate-history")) return Response.json({code:"0", data:[
      {fundingTime: now + 1000, realizedRate:"0.002"},
      {fundingTime: now - 3600000, realizedRate:"-0.000071", fundingRate:"0.00001"},
    ]});
    const week = Array.from({length: 7}, (_, i) => String(now - i * DAY));
    if (input.includes("long-short-account-ratio-contract"))
      return Response.json({code:"0", data: week.slice(failRatio ? 1 : 0).map(time => [time,"1.5"])});
    if (input.includes("globalLongShortAccountRatio"))
      return Response.json(week.map(timestamp => ({ timestamp, longShortRatio:"3", longAccount:"0.75" })));
    throw new Error("unexpected request");
  });
  const primary = await funding();
  assert.equal(primary?.data.fundingRate, -0.0071);
  assert.equal(primary?.data.fundingSource, "OKX");
  const first = await accounts();
  assert.equal(first?.data.longShortSource, "OKX");
  assert.equal(first?.data.longShortHistory.at(-1)?.longPercent, 60);
  assert.equal(calls.length, 2);
  now += 3600001;
  failRatio = true;
  const backup = await accounts();
  assert.equal(backup?.data.longShortSource, "Binance");
  assert.ok(backup?.data.longShortHistory.every(day => day.ratio === 3));
  assert.equal((await funding())?.data.fundingSource, "OKX");
  offline = true;
  now += 3600001;
  assert.equal((await funding())?.stale, true);
  assert.equal((await accounts())?.stale, true);
});
