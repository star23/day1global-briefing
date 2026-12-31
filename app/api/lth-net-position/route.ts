import { NextRequest, NextResponse } from "next/server";
import { bitview } from "@/lib/btc-sources";

export const dynamic = "force-dynamic";

const days = { "180d": 180, "1y": 365, "2y": 730 };

export async function GET(request: NextRequest) {
  const range = request.nextUrl.searchParams.get("range");
  const limit = range === "1y" || range === "2y" ? days[range] : days["180d"];
  const entry = await bitview();
  if (!entry) return NextResponse.json({ error: "Bitview 数据不可用" }, { status: 502 });
  const history = entry.data.history.slice(-limit);
  return NextResponse.json(history, { headers: {
    "Cache-Control": "s-maxage=300",
    "X-Data-Stale": String(entry.stale),
    "X-Updated-At": new Date(entry.time).toISOString(),
  } });
}
