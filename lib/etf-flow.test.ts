import assert from "node:assert/strict";
import { test } from "node:test";
import { DAY } from "./btc-sources";
import { etfChart, loadEtf, parseEtf } from "./etf-flow";

const data = Array.from({length: 9}, (_, i) => ({
  date: new Date(Date.now() - (i + 1) * DAY).toISOString().slice(0, 10),
  total_net_inflow: i === 0 ? null : String(i === 1 ? 0 : -i * 100),
}));

test("ETF skips unpublished values, retains zero, aligns prices and sums before slicing", () => {
  const rows = parseEtf({code: 0, data: [...data, data[2]]});
  assert.equal(rows.length, 8);
  assert.equal(rows.at(-1)?.flowUsd, 0);
  const prices = new Map([[data[1].date, 49000]]);
  const chart = etfChart(rows, prices, 2);
  assert.equal(chart.length, 2);
  assert.equal(chart[0].price, null);
  assert.equal(chart[1].price, 49000);
  assert.equal(chart[1].flow7dSum, -2700);
  assert.equal(etfChart(rows, prices, 180)[5].flow7dSum, null);
  assert.throws(() => parseEtf({ code: 1, data }));
  assert.throws(() => parseEtf({ code: 0, data: data.slice(6) }));
  assert.throws(() => parseEtf({ code: 0, data: [...data, {...data[1], total_net_inflow: 1}] }));
});

test("ETF denied quota and Redis failures never issue an upstream request", async t => {
  let hits = 0;
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    hits++;
    assert.equal(new URL(url).searchParams.get("country_code"), "US");
    assert.equal(new Headers(init.headers).get("x-soso-api-key"), "fake");
    return Response.json({ code: 0, data });
  });
  await assert.rejects(loadEtf("fake", async () => false));
  await assert.rejects(loadEtf("fake", async () => { throw new Error("offline"); }));
  assert.equal(hits, 0);
  assert.equal((await loadEtf("fake", async () => true)).length, 8);
  assert.equal(hits, 1);
});
