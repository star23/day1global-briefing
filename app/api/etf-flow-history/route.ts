import { NextRequest, NextResponse } from "next/server";
import { bitview } from "@/lib/btc-sources";
import { etfChart, etfFlow } from "@/lib/etf-flow";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const range = request.nextUrl.searchParams.get("range");
  const days = range === "2y" ? 730 : range === "1y" ? 365 : 180;
  const entry = await etfFlow();
  if (!entry) return NextResponse.json({ error: "ETF 历史数据暂不可用" }, { status: 503 });
  const chain = await bitview();
  const prices = new Map(chain?.data.history.map(row => [row.date, row.price]));
  return NextResponse.json(etfChart(entry.data, prices, days), { headers: {
    "Cache-Control": "s-maxage=300",
    "X-Data-Stale": String(entry.stale),
    "X-Updated-At": new Date(entry.time).toISOString(),
  } });
}
