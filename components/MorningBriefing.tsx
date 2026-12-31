"use client";
// ========== 每日投资情报仪表板 ==========
// 标签页：总览、流动性、市场情绪、BTC底部、持仓、新闻

import { useState, useEffect, useRef, ReactNode } from "react";
import useSWR from "swr";
import { MarketDataResponse, StockData, BTCMetrics, AIAnalysis, NewsItem, MetricsHistoryResponse, MetricsSnapshot, MarketRating } from "@/lib/types";
import { calculateMarketRating } from "@/lib/market-rating";
import DatWeekly from "./DatWeekly";
import AccountRatioTrend from "./AccountRatioTrend";
import { accountRatioLabel } from "@/lib/binance-account-ratio";

// ---- SWR 数据获取函数 ----
const fetcher = (url: string) => fetch(url).then((res) => res.json());

// ---- 颜色系统 ----
const DARK_COLORS = {
  bg: "#0a0e17",
  card: "#111827",
  cardBorder: "#1e293b",
  accent: "#3b82f6",
  green: "#10b981",
  red: "#ef4444",
  yellow: "#f59e0b",
  orange: "#f97316",
  purple: "#8b5cf6",
  gold: "#d4a017",
  text: "#e2e8f0",
  muted: "#94a3b8",
  dimBg: "#1e293b",
};

const LIGHT_COLORS = {
  bg: "#f8fafc",
  card: "#ffffff",
  cardBorder: "#e2e8f0",
  accent: "#3b82f6",
  green: "#059669",
  red: "#dc2626",
  yellow: "#d97706",
  orange: "#ea580c",
  purple: "#7c3aed",
  gold: "#b8860b",
  text: "#1e293b",
  muted: "#64748b",
  dimBg: "#e2e8f0",
};

let COLORS = DARK_COLORS;

// ---- 辅助函数 ----

function formatPrice(price: number, isCrypto = false): string {
  if (!price && price !== 0) return "N/A";
  if (isCrypto) {
    if (price >= 1000) return price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (price >= 1) return price.toFixed(2);
    if (price >= 0.01) return price.toFixed(4);
    return price.toFixed(6);
  }
  return price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatChange(change: number): string {
  if (change === null || change === undefined) return "N/A";
  const sign = change >= 0 ? "+" : "";
  return `${sign}${change.toFixed(2)}%`;
}

function getChangeColor(change: number): string {
  if (change > 0) return COLORS.green;
  if (change < 0) return COLORS.red;
  return COLORS.muted;
}

function getMarketStateLabel(state: StockData["marketState"]): { text: string; color: string } {
  switch (state) {
    case "pre": return { text: "盘前", color: COLORS.yellow };
    case "regular": return { text: "交易中", color: COLORS.green };
    case "post": return { text: "盘后", color: COLORS.purple };
    case "unknown": return { text: "状态未知", color: COLORS.muted };
    default: return { text: "休市", color: "#64748b" };
  }
}

function getFearGreedColor(value: number): string {
  if (value <= 25) return COLORS.red;
  if (value <= 45) return COLORS.yellow;
  if (value <= 55) return COLORS.muted;
  if (value <= 75) return COLORS.green;
  return COLORS.accent;
}

function formatTimestamp(ts: string): string {
  const d = new Date(ts);
  return d.toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

// ---- 标签页定义 ----
const TABS = [
  { id: "overview", label: "总览" },
  { id: "sentiment", label: "市场情绪" },
  { id: "btc-bottom", label: "BTC抄底/逃顶" },
  { id: "mag7-btc-log", label: "Mag7+BTC 对数股价图" },
  { id: "portfolio", label: "持仓" },
  { id: "news", label: "新闻" },
];
const DEFAULT_TAB_ID = "overview";
const TAB_IDS = new Set(TABS.map((tab) => tab.id));

function readTabFromHash(): string {
  if (typeof window === "undefined") return DEFAULT_TAB_ID;
  const tabId = decodeURIComponent(window.location.hash.replace(/^#/, ""));
  return TAB_IDS.has(tabId) ? tabId : DEFAULT_TAB_ID;
}

function writeTabHash(tabId: string) {
  if (typeof window === "undefined") return;
  const nextHash = `#${encodeURIComponent(tabId)}`;
  if (window.location.hash === nextHash) return;
  window.history.pushState(null, "", nextHash);
}

// ---- 股票/加密元数据 ----
const STOCK_META: Record<string, { name: string; note: string }> = {
  VOO: { name: "S&P 500 ETF", note: "标普500指数ETF，核心配置" },
  VTI: { name: "Vanguard 全美股市 ETF", note: "覆盖美国大、中、小盘股票" },
  QQQ: { name: "Nasdaq 100 ETF", note: "纳指100 ETF，流动性最佳" },
  QQQM: { name: "Nasdaq 100 ETF", note: "纳指100 ETF Mini，费率更低适合长持" },
  NVDA: { name: "英伟达", note: "AI算力龙头，关注财报与Blackwell出货" },
  TSLA: { name: "特斯拉", note: "Physical AI/机器人叙事" },
  GOOG: { name: "Alphabet", note: "AI搜索+云增长，估值相对合理" },
  RKLB: { name: "Rocket Lab", note: "Neutron火箭进展是关键催化剂" },
  CRCL: { name: "Circle", note: "稳定币龙头，ARK持续加仓" },
  HOOD: { name: "Robinhood", note: "加密+零售交易平台" },
  COIN: { name: "Coinbase", note: "加密交易所龙头" },
  TEM: { name: "Tempus AI", note: "AI医疗诊断平台，精准医疗赛道" },
  GLD: { name: "SPDR黄金ETF", note: "全球最大黄金ETF，避险核心配置" },
  SMH: { name: "半导体ETF", note: "VanEck半导体ETF，AI芯片赛道核心配置" },
  TSM: { name: "台积电", note: "全球晶圆代工龙头，AI芯片供应链核心" },
  "0700.HK": { name: "腾讯控股", note: "港股，关注微信、游戏与云业务" },
  STRC: { name: "Strategy Stretch", note: "Strategy 浮动股息永续优先股" },
  PL: { name: "Planet Labs", note: "地球观测卫星与遥感数据服务" },
  XBI: { name: "SPDR 生物科技 ETF", note: "跟踪标普生物科技精选行业指数" },
  NET: { name: "Cloudflare", note: "网络安全、内容分发与边缘计算" },
  SHOP: { name: "Shopify", note: "电商软件、支付与商家服务" },
};

const CRYPTO_META: Record<string, { name: string; note: string }> = {
  BTC: { name: "比特币", note: "数字黄金，关注链上指标与ETF资金流" },
  ETH: { name: "以太坊", note: "智能合约平台，RWA生态持续增长" },
  XAUT: { name: "Tether黄金", note: "避险资产，锚定实物黄金" },
  HYPE: { name: "Hyperliquid", note: "去中心化衍生品协议" },
  BNB: { name: "币安币", note: "币安生态核心，BNB Chain生态持续扩展" },
  SOL: { name: "Solana", note: "高性能公链，DeFi/NFT/Meme生态活跃" },
};

// ========== UI 组件 ==========

function Badge({ color, children }: { color: string; children: ReactNode }) {
  return (
    <span
      style={{
        background: color + "22",
        color: color,
        padding: "2px 10px",
        borderRadius: 12,
        fontSize: 12,
        fontWeight: 600,
        whiteSpace: "nowrap",
      }}
    >
      {children}
    </span>
  );
}

function InfoTooltip({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent | TouchEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    document.addEventListener("touchstart", handler);
    return () => {
      document.removeEventListener("mousedown", handler);
      document.removeEventListener("touchstart", handler);
    };
  }, [open]);

  return (
    <span ref={ref} style={{ position: "relative", display: "inline-flex", flexShrink: 0 }}>
      <span
        onClick={(e) => { e.stopPropagation(); setOpen(!open); }}
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          width: 16,
          height: 16,
          borderRadius: "50%",
          background: open ? COLORS.accent + "44" : COLORS.muted + "33",
          color: open ? COLORS.accent : COLORS.muted,
          fontSize: 10,
          fontWeight: 700,
          cursor: "pointer",
          marginLeft: 4,
          verticalAlign: "middle",
        }}
      >
        i
      </span>
      {open && (
        <span
          style={{
            position: "absolute",
            bottom: "calc(100% + 6px)",
            left: "50%",
            transform: "translateX(-50%)",
            background: COLORS.card,
            border: `1px solid ${COLORS.cardBorder}`,
            borderRadius: 8,
            padding: "8px 10px",
            fontSize: 11,
            lineHeight: 1.5,
            color: COLORS.text,
            whiteSpace: "pre-line",
            zIndex: 100,
            minWidth: 200,
            maxWidth: 280,
            boxShadow: `0 4px 12px ${COLORS.bg}aa`,
          }}
        >
          {text}
        </span>
      )}
    </span>
  );
}

function Card({
  title,
  icon,
  children,
  accent = COLORS.accent,
}: {
  title?: ReactNode;
  icon?: string;
  children: ReactNode;
  accent?: string;
}) {
  return (
    <div
      style={{
        background: COLORS.card,
        border: `1px solid ${COLORS.cardBorder}`,
        borderRadius: 12,
        padding: 20,
        marginBottom: 16,
        borderTop: `3px solid ${accent}`,
      }}
    >
      {title && (
        <h3
          style={{
            color: COLORS.text,
            fontSize: 15,
            fontWeight: 700,
            margin: "0 0 14px",
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          {icon && <span style={{ fontSize: 18 }}>{icon}</span>} {title}
        </h3>
      )}
      {children}
    </div>
  );
}

function Gauge({
  value,
  max = 100,
  label,
  color,
  format = "num",
}: {
  value: number;
  max?: number;
  label?: string;
  color: string;
  format?: "num" | "pct";
}) {
  const pct = Math.min((value / max) * 100, 100);
  return (
    <div style={{ marginBottom: 10 }}>
      {label && (
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
          <span style={{ color: COLORS.muted, fontSize: 12 }}>{label}</span>
          <span style={{ color, fontSize: 13, fontWeight: 700 }}>
            {format === "pct" ? `${value}%` : value}
          </span>
        </div>
      )}
      <div style={{ height: 6, background: COLORS.dimBg, borderRadius: 3 }}>
        <div
          style={{
            height: 6,
            width: `${pct}%`,
            background: color,
            borderRadius: 3,
            transition: "width 0.5s",
          }}
        />
      </div>
    </div>
  );
}

function Skeleton({ width, height }: { width?: string; height?: string }) {
  return (
    <div
      style={{
        width: width || "100%",
        height: height || "20px",
        background: `linear-gradient(90deg, ${COLORS.dimBg} 25%, ${COLORS.cardBorder} 50%, ${COLORS.dimBg} 75%)`,
        backgroundSize: "200% 100%",
        animation: "shimmer 1.5s infinite",
        borderRadius: "4px",
      }}
    />
  );
}

function LoadingState() {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 16 }}>
      {[1, 2, 3, 4, 5, 6].map((i) => (
        <Card key={i}>
          <Skeleton height="16px" width="40%" />
          <div style={{ height: 12 }} />
          <Skeleton height="32px" />
          <div style={{ height: 8 }} />
          <Skeleton height="14px" width="60%" />
        </Card>
      ))}
    </div>
  );
}

// ========== 主组件 ==========
export default function MorningBriefing() {
  const [activeTab, setActiveTab] = useState(readTabFromHash);
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    if (typeof window !== "undefined") {
      return (localStorage.getItem("theme") as "dark" | "light") || "dark";
    }
    return "dark";
  });
  const [audioState, setAudioState] = useState<"idle" | "loading" | "playing" | "paused" | "error">("idle");
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // 切换主题
  COLORS = theme === "light" ? LIGHT_COLORS : DARK_COLORS;

  useEffect(() => {
    localStorage.setItem("theme", theme);
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  useEffect(() => {
    const handleHashChange = () => setActiveTab(readTabFromHash());
    handleHashChange();
    window.addEventListener("hashchange", handleHashChange);
    window.addEventListener("popstate", handleHashChange);
    return () => {
      window.removeEventListener("hashchange", handleHashChange);
      window.removeEventListener("popstate", handleHashChange);
    };
  }, []);

  const selectTab = (tabId: string) => {
    setActiveTab(tabId);
    writeTabHash(tabId);
  };

  const { data, error, isLoading } = useSWR<MarketDataResponse>(
    "/api/market-data",
    fetcher,
    { refreshInterval: 10 * 60 * 1000, revalidateOnFocus: false }
  );

  const { data: analysis } = useSWR<AIAnalysis>(
    "/api/analysis",
    fetcher,
    { refreshInterval: 60 * 60 * 1000, revalidateOnFocus: false }
  );

  const { data: metricsHistory } = useSWR<MetricsHistoryResponse>(
    "/api/metrics-history",
    fetcher,
    { refreshInterval: 60 * 60 * 1000, revalidateOnFocus: false }
  );

  // 动态生成头部 Badge
  const headerBadges: { text: string; color: string }[] = [];
  if (data?.sentiment && data.sentiment.cryptoFearGreed <= 10) {
    headerBadges.push({ text: "🚨 加密极度恐慌", color: COLORS.red });
  } else if (data?.sentiment && data.sentiment.cryptoFearGreed <= 25) {
    headerBadges.push({ text: "⚠️ 加密恐慌", color: COLORS.red });
  }
  if (data?.indices?.gold && data.indices.gold.changePercent > 0.5) {
    headerBadges.push({ text: "🥇 黄金走强", color: COLORS.green });
  }
  if (data?.indices?.vix && data.indices.vix.price > 25) {
    headerBadges.push({ text: "📉 VIX偏高", color: COLORS.yellow });
  }

  const dateStr = new Date().toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "long",
  });

  // 音频播放控制
  const toggleAudio = () => {
    if (audioState === "playing") {
      audioRef.current?.pause();
      setAudioState("paused");
      return;
    }
    if (audioState === "paused" && audioRef.current) {
      audioRef.current.play();
      setAudioState("playing");
      return;
    }
    // 首次加载
    setAudioState("loading");
    const audio = new Audio("/api/audio");
    audio.oncanplaythrough = () => {
      audio.play();
      setAudioState("playing");
    };
    audio.onended = () => setAudioState("idle");
    audio.onerror = () => setAudioState("error");
    audioRef.current = audio;
  };

  // 清理音频
  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  return (
    <div
      style={{
        background: COLORS.bg,
        minHeight: "100vh",
        color: COLORS.text,
        fontFamily: "'Inter','Noto Sans SC',system-ui,sans-serif",
      }}
    >
      <style>{`
        @keyframes shimmer {
          0% { background-position: -200% 0; }
          100% { background-position: 200% 0; }
        }
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</style>

      {/* ---- Header ---- */}
      <div
        style={{
          background: theme === "dark"
            ? "linear-gradient(135deg, #0f172a 0%, #1e1b4b 100%)"
            : "linear-gradient(135deg, #eef2ff 0%, #e0e7ff 100%)",
          padding: "24px 20px 16px",
          borderBottom: `1px solid ${COLORS.cardBorder}`,
        }}
      >
        <div
          style={{
            maxWidth: 900,
            margin: "0 auto",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            flexWrap: "wrap",
            gap: 8,
          }}
        >
          <div>
            <div
              style={{
                fontSize: 11,
                color: COLORS.muted,
                letterSpacing: 2,
                textTransform: "uppercase",
                marginBottom: 4,
              }}
            >
              <a href="https://day1global.xyz/" target="_blank" rel="noopener noreferrer" style={{ color: "inherit", textDecoration: "none" }}>Day1Global</a> · Morning Intelligence
            </div>
            <h1
              style={{
                fontSize: 22,
                fontWeight: 800,
                margin: 0,
                display: "flex",
                alignItems: "center",
                gap: 10,
              }}
            >
              <span
                style={{
                  background: "linear-gradient(90deg, #60a5fa, #a78bfa)",
                  WebkitBackgroundClip: "text",
                  WebkitTextFillColor: "transparent",
                }}
              >
                📡 美股&加密市场看板
              </span>
              <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                <a href="https://x.com/starzq" target="_blank" rel="noopener noreferrer" title="X (Twitter)" style={{ color: COLORS.muted, display: "inline-flex" }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>
                </a>
                <a href="https://t.me/day1global" target="_blank" rel="noopener noreferrer" title="Telegram" style={{ color: COLORS.muted, display: "inline-flex" }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.479.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/></svg>
                </a>
                <a href="https://www.youtube.com/@Day1Global" target="_blank" rel="noopener noreferrer" title="YouTube" style={{ color: COLORS.muted, display: "inline-flex" }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/></svg>
                </a>
                <a href="https://github.com/star23/day1global-briefing" target="_blank" rel="noopener noreferrer" title="GitHub" style={{ color: COLORS.muted, display: "inline-flex" }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M12 0c-6.626 0-12 5.373-12 12 0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23.957-.266 1.983-.399 3.003-.404 1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576 4.765-1.589 8.199-6.086 8.199-11.386 0-6.627-5.373-12-12-12z"/></svg>
                </a>
                <a href="https://day1global.xyz/" target="_blank" rel="noopener noreferrer" title="Day1Global" style={{ color: COLORS.muted, display: "inline-flex" }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z"/></svg>
                </a>
              </span>
            </h1>
            <div style={{ fontSize: 12, color: COLORS.muted, marginTop: 4, display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
                日报订阅
                <a href="https://t.me/day1global" target="_blank" rel="noopener noreferrer" title="Telegram 日报订阅" style={{ color: COLORS.muted, display: "inline-flex", alignItems: "center" }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.479.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/></svg>
                </a>
              </span>
              <span style={{ color: "#475569" }}>|</span>
              <button
                onClick={toggleAudio}
                title={audioState === "playing" ? "暂停音频早报" : "收听音频早报"}
                style={{
                  background: audioState === "playing" ? "rgba(99, 102, 241, 0.2)" : (COLORS.bg === "#0a0e17" ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.04)"),
                  border: `1px solid ${audioState === "playing" ? "#6366f1" : COLORS.cardBorder}`,
                  borderRadius: 16,
                  padding: "2px 10px",
                  color: audioState === "playing" ? "#818cf8" : audioState === "error" ? COLORS.red : COLORS.muted,
                  fontSize: 11,
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  transition: "all 0.2s",
                }}
              >
                {audioState === "loading" ? (
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ animation: "spin 1s linear infinite" }}>
                    <path d="M12 2v4m0 12v4m-7.07-3.93l2.83-2.83m8.48-8.48l2.83-2.83M2 12h4m12 0h4m-3.93 7.07l-2.83-2.83M6.34 6.34L3.51 3.51"/>
                  </svg>
                ) : audioState === "playing" ? (
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>
                ) : audioState === "error" ? (
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>
                ) : (
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>
                )}
                {audioState === "loading" ? "加载中" : audioState === "playing" ? "暂停" : audioState === "paused" ? "继续播放" : audioState === "error" ? "音频不可用" : "听早报"}
              </button>
              <a
                href="/api/audio?download=1"
                download
                title="下载音频早报 MP3"
                style={{
                  background: COLORS.bg === "#0a0e17" ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.04)",
                  border: `1px solid ${COLORS.cardBorder}`,
                  borderRadius: 16,
                  padding: "2px 10px",
                  color: COLORS.muted,
                  fontSize: 11,
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  transition: "all 0.2s",
                  textDecoration: "none",
                }}
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                  <polyline points="7 10 12 15 17 10"/>
                  <line x1="12" y1="15" x2="12" y2="3"/>
                </svg>
                下载
              </a>
            </div>
            <div style={{ fontSize: 13, color: COLORS.muted, marginTop: 4 }}>
              {dateStr}
              {data?.timestamp && (
                <span style={{ marginLeft: 12, fontSize: 11, color: "#64748b" }}>
                  更新: {formatTimestamp(data.timestamp)}
                </span>
              )}
            </div>
            {error && (
              <div style={{ fontSize: 12, color: COLORS.red, marginTop: 4 }}>
                数据加载失败，请刷新重试
              </div>
            )}
          </div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 8 }}>
            {/* 主题切换 */}
            <button
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              title={theme === "dark" ? "切换到浅色模式" : "切换到深色模式"}
              style={{
                background: theme === "dark" ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)",
                border: `1px solid ${COLORS.cardBorder}`,
                borderRadius: 20,
                padding: "6px 12px",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: 6,
                fontSize: 12,
                color: COLORS.muted,
                transition: "all 0.2s",
              }}
            >
              {theme === "dark" ? "☀️" : "🌙"}
              <span>{theme === "dark" ? "浅色" : "深色"}</span>
            </button>
            {headerBadges.length > 0 && (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
                {headerBadges.map((b, i) => (
                  <Badge key={i} color={b.color}>{b.text}</Badge>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Tabs */}
        <div style={{ maxWidth: 900, margin: "16px auto 0", display: "flex", gap: 4, overflowX: "auto" }}>
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => selectTab(t.id)}
              title={`分享链接 #${t.id}`}
              style={{
                padding: "7px 16px",
                borderRadius: 8,
                border: "none",
                cursor: "pointer",
                fontSize: 13,
                fontWeight: 600,
                background: activeTab === t.id ? COLORS.accent : "transparent",
                color: activeTab === t.id ? "#fff" : COLORS.muted,
                whiteSpace: "nowrap",
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* ---- Main Content ---- */}
      <div style={{ padding: "16px 16px 40px", maxWidth: 900, margin: "0 auto" }}>
        {isLoading ? (
          <LoadingState />
        ) : (
          <>
            {activeTab === "overview" && <OverviewTab data={data} analysis={analysis} />}
            {activeTab === "sentiment" && <SentimentTab data={data} analysis={analysis} />}
            {activeTab === "btc-bottom" && <BTCBottomTab data={data} analysis={analysis} history={metricsHistory} />}
            {activeTab === "mag7-btc-log" && <Mag7BtcLogPriceTab />}
            {activeTab === "portfolio" && <PortfolioTab data={data} />}
            {activeTab === "news" && <NewsTab analysis={analysis} />}
          </>
        )}
      </div>

      {/* Footer */}
      <footer style={{ textAlign: "center", padding: "24px 16px", color: "#64748b", fontSize: 12 }}>
        <a href="https://day1global.xyz/" target="_blank" rel="noopener noreferrer" style={{ color: "inherit", textDecoration: "none" }}>Day1 Global</a> Briefing — 数据来源: Finnhub, Yahoo Finance, OKX, Binance, Bitview (bitview.space), SoSoValue, Claude AI
      </footer>
    </div>
  );
}

// ========== 总览标签页 ==========
function OverviewTab({ data, analysis }: { data?: MarketDataResponse; analysis?: AIAnalysis | null }) {
  // 构建市场全景数据
  const indices: { name: string; val: string; chg: string; color: string }[] = [];

  if (data?.stocks?.VOO) {
    indices.push({ name: "VOO (S&P500)", val: `$${formatPrice(data.stocks.VOO.price)}`, chg: formatChange(data.stocks.VOO.changePercent), color: getChangeColor(data.stocks.VOO.changePercent) });
  }
  if (data?.stocks?.QQQ) {
    indices.push({ name: "QQQ (Nasdaq)", val: `$${formatPrice(data.stocks.QQQ.price)}`, chg: formatChange(data.stocks.QQQ.changePercent), color: getChangeColor(data.stocks.QQQ.changePercent) });
  }
  if (data?.indices?.sp500) {
    indices.push({ name: "S&P 500", val: formatPrice(data.indices.sp500.price), chg: formatChange(data.indices.sp500.changePercent), color: getChangeColor(data.indices.sp500.changePercent) });
  }
  if (data?.indices?.vix) {
    indices.push({ name: "VIX", val: formatPrice(data.indices.vix.price), chg: formatChange(data.indices.vix.changePercent), color: getChangeColor(data.indices.vix.changePercent) });
  }
  if (data?.indices?.gold) {
    indices.push({ name: "Gold", val: `$${formatPrice(data.indices.gold.price)}`, chg: formatChange(data.indices.gold.changePercent), color: getChangeColor(data.indices.gold.changePercent) });
  }
  if (data?.indices?.crudeOil) {
    indices.push({ name: "Crude Oil", val: `$${formatPrice(data.indices.crudeOil.price)}`, chg: formatChange(data.indices.crudeOil.changePercent), color: getChangeColor(data.indices.crudeOil.changePercent) });
  }
  if (data?.indices?.dxy) {
    indices.push({ name: "DXY", val: formatPrice(data.indices.dxy.price), chg: formatChange(data.indices.dxy.changePercent), color: getChangeColor(data.indices.dxy.changePercent) });
  }
  if (data?.crypto?.BTC) {
    indices.push({ name: "BTC", val: `$${formatPrice(data.crypto.BTC.price, true)}`, chg: formatChange(data.crypto.BTC.change24h), color: getChangeColor(data.crypto.BTC.change24h) });
  }
  if (data?.crypto?.ETH) {
    indices.push({ name: "ETH", val: `$${formatPrice(data.crypto.ETH.price, true)}`, chg: formatChange(data.crypto.ETH.change24h), color: getChangeColor(data.crypto.ETH.change24h) });
  }

  // 恐慌贪婪数值
  const fearGreed = data?.sentiment?.cryptoFearGreed ?? 50;
  const fearGreedLabel = data?.sentiment?.cryptoFearGreedLabel ?? "中性";
  const fearGreedPrev = data?.sentiment?.cryptoFearGreedPrev;
  const fearGreedChange = data?.sentiment?.cryptoFearGreedChange;

  // 流动性评级 (基于VIX)
  const vixPrice = data?.indices?.vix?.price ?? 20;
  const liquidityRating = vixPrice > 30 ? "🔴 紧张" : vixPrice > 20 ? "🟡 偏紧" : "🟢 正常";

  // 情绪评级
  const sentimentRating = fearGreed <= 10 ? "🔴 极度恐慌" : fearGreed <= 25 ? "🟡 恐慌" : fearGreed <= 45 ? "🟡 中性偏恐慌" : fearGreed <= 55 ? "🟢 中性" : "🟢 偏贪婪";

  // BTC 抄底评级
  const btcBottomRating = fearGreed <= 10 ? "🟢 偏强" : fearGreed <= 25 ? "🟡 中等" : "⚪ 未触发";

  return (
    <>
      <Card title="市场全景" icon="🌍" accent={COLORS.accent}>
        {indices.length > 0 ? (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
            {indices.map((i) => (
              <div key={i.name} style={{ background: COLORS.dimBg, borderRadius: 8, padding: 12, textAlign: "center" }}>
                <div style={{ fontSize: 11, color: COLORS.muted }}>{i.name}</div>
                <div style={{ fontSize: 16, fontWeight: 800, color: COLORS.text, marginTop: 2 }}>{i.val}</div>
                <div style={{ fontSize: 12, fontWeight: 700, color: i.color }}>{i.chg}</div>
              </div>
            ))}
          </div>
        ) : (
          <p style={{ color: COLORS.muted }}>数据加载中...</p>
        )}
      </Card>

      {/* 四框架摘要 */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Card title="流动性评级" icon="💧" accent={COLORS.yellow}>
          <div style={{ textAlign: "center" }}>
            <div style={{ fontSize: 28, fontWeight: 900, color: COLORS.yellow }}>{liquidityRating}</div>
            <div style={{ fontSize: 12, color: COLORS.muted, marginTop: 4 }}>基于 VIX 与宏观环境</div>
            <div style={{ fontSize: 11, color: COLORS.muted, marginTop: 8, textAlign: "left" }}>
              关注美联储缩表节奏、ON RRP余额、SOFR利率与MOVE指数变化
            </div>
          </div>
        </Card>
        <Card title="市场情绪" icon="🎯" accent={COLORS.yellow}>
          <div style={{ textAlign: "center" }}>
            <div style={{ fontSize: 28, fontWeight: 900, color: getFearGreedColor(fearGreed) }}>{sentimentRating}</div>
            <div style={{ fontSize: 12, color: COLORS.muted, marginTop: 4 }}>
              加密恐慌贪婪: {fearGreed} ({fearGreedLabel})
              {fearGreedChange !== null && fearGreedChange !== undefined && (
                <span style={{ color: fearGreedChange > 0 ? COLORS.green : fearGreedChange < 0 ? COLORS.red : COLORS.muted, marginLeft: 4 }}>
                  {fearGreedChange > 0 ? "+" : ""}{fearGreedChange}
                </span>
              )}
              {fearGreedPrev !== null && fearGreedPrev !== undefined && (
                <span style={{ color: COLORS.muted, marginLeft: 4 }}>
                  (昨日 {fearGreedPrev})
                </span>
              )}
            </div>
            <div style={{ fontSize: 11, color: COLORS.muted, marginTop: 8, textAlign: "left" }}>
              {fearGreed <= 25
                ? "加密市场处于极度恐慌区域，历史上是中长期反向买入信号"
                : fearGreed <= 45
                ? "市场情绪偏恐慌，密切关注支撑位，谨慎加仓"
                : "市场情绪中性，等待催化剂明确方向"}
            </div>
          </div>
        </Card>
        <Card title="BTC抄底信号" icon="🔍" accent={COLORS.orange}>
          <div style={{ textAlign: "center" }}>
            <div style={{ fontSize: 28, fontWeight: 900, color: COLORS.orange }}>{btcBottomRating}</div>
            <div style={{ fontSize: 12, color: COLORS.muted, marginTop: 4 }}>
              恐慌指数={fearGreed} | BTC: {data?.crypto?.BTC ? `$${formatPrice(data.crypto.BTC.price, true)}` : "加载中"}
            </div>
            <div style={{ fontSize: 11, color: COLORS.muted, marginTop: 8, textAlign: "left" }}>
              {fearGreed <= 10
                ? "恐慌指数触及极端水平✅; 建议分批试探性建仓"
                : fearGreed <= 25
                ? "恐慌指数偏低🟡; 关注链上指标确认底部"
                : "指标未到极端区域，耐心等待机会"}
            </div>
          </div>
        </Card>
        <Card title="关键催化剂" icon="⚡" accent={COLORS.purple}>
          <div style={{ fontSize: 12, color: COLORS.muted, lineHeight: 1.8 }}>
            <div><Badge color={COLORS.accent}>持续</Badge> 关注美联储政策动向与经济数据</div>
            <div style={{ marginTop: 6 }}><Badge color={COLORS.yellow}>本周</Badge> 重要财报与宏观数据发布</div>
            <div style={{ marginTop: 6 }}><Badge color={COLORS.purple}>地缘</Badge> 关注国际局势对市场情绪影响</div>
            <div style={{ marginTop: 6 }}><Badge color={COLORS.red}>加密</Badge> 链上数据与ETF资金流变化</div>
          </div>
        </Card>
      </div>

      {/* 今日核心判断 */}
      <Card title="今日核心判断" icon="🧠" accent={COLORS.purple}>
        {analysis ? (
          <div style={{ fontSize: 13, lineHeight: 1.9, color: COLORS.muted }}>
            {analysis.macroAnalysis && (
              <p style={{ margin: "0 0 10px" }}>
                <strong style={{ color: COLORS.text }}>宏观：</strong>{analysis.macroAnalysis}
              </p>
            )}
            {analysis.cryptoAnalysis && (
              <p style={{ margin: "0 0 10px" }}>
                <strong style={{ color: COLORS.text }}>加密：</strong>{analysis.cryptoAnalysis}
              </p>
            )}
            {analysis.actionSuggestions && (
              <p style={{ margin: 0 }}>
                <strong style={{ color: COLORS.text }}>操作建议：</strong>{analysis.actionSuggestions}
              </p>
            )}
            <div style={{ marginTop: 8 }}>
              <Badge color={COLORS.purple}>AI 生成</Badge>
              {analysis.generatedAt && (
                <span style={{ fontSize: 11, color: "#64748b", marginLeft: 8 }}>
                  {formatTimestamp(analysis.generatedAt)}
                </span>
              )}
            </div>
          </div>
        ) : (
          <div style={{ fontSize: 13, lineHeight: 1.9, color: COLORS.muted }}>
            <p style={{ margin: "0 0 10px" }}>
              <strong style={{ color: COLORS.text }}>宏观：</strong>
              关注美联储政策动向、国债收益率变化和美元指数走势。VIX当前{vixPrice > 20 ? "偏高" : "正常"}，
              市场波动性{vixPrice > 25 ? "较大" : "可控"}。
            </p>
            <p style={{ margin: "0 0 10px" }}>
              <strong style={{ color: COLORS.text }}>加密：</strong>
              加密恐慌贪婪指数={fearGreed}（{fearGreedLabel}）。
              {fearGreed <= 25 ? "市场处于极度恐慌区域，历史上是中长期优秀买点，但短期可能继续磨底。" : "关注BTC关键支撑位与ETF资金流方向。"}
            </p>
            <p style={{ margin: 0 }}>
              <strong style={{ color: COLORS.text }}>操作建议：</strong>
              {fearGreed <= 25
                ? "加密市场恐慌接近底部区域，建议分批试探性建仓。美股维持正常配置等待财报指引。黄金/XAUT作为避险配置继续持有。"
                : "维持当前配置，关注关键数据和财报。分散投资、控制仓位。"}
            </p>
            <div style={{ marginTop: 8, padding: 8, background: COLORS.dimBg, borderRadius: 6, fontSize: 11, color: "#64748b" }}>
              AI 分析尚未生成。等待每日定时任务运行后，此处将显示 AI 智能分析。
            </div>
          </div>
        )}
      </Card>

      {/* 地缘政治专题 */}
      {analysis && (analysis.iranCeasefire || analysis.hormuzStrait) && (
        <Card title="地缘政治专题" icon="🌍" accent={COLORS.red}>
          <div style={{ fontSize: 13, lineHeight: 1.9, color: COLORS.muted }}>
            {analysis.iranCeasefire && (
              <div style={{ marginBottom: 14 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                  <Badge color={COLORS.red}>伊朗停火</Badge>
                  <span style={{ fontSize: 12, fontWeight: 700, color: COLORS.text }}>美国-伊朗战争停火进展</span>
                </div>
                <div style={{ whiteSpace: "pre-wrap" }}>{analysis.iranCeasefire}</div>
              </div>
            )}
            {analysis.hormuzStrait && (
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                  <Badge color={COLORS.orange}>海峡风险</Badge>
                  <span style={{ fontSize: 12, fontWeight: 700, color: COLORS.text }}>霍尔木兹海峡封锁风险</span>
                </div>
                <div style={{ whiteSpace: "pre-wrap" }}>{analysis.hormuzStrait}</div>
              </div>
            )}
            <div style={{ marginTop: 10, fontSize: 11, color: "#64748b" }}>
              <Badge color={COLORS.purple}>AI 生成</Badge>
              <span style={{ marginLeft: 6 }}>数据来源: OpenNews, OpenTwitter, Finnhub</span>
            </div>
          </div>
        </Card>
      )}

      {/* 美股标的动态 */}
      {analysis?.stockTopicsAnalysis && (
        <Card title="股票与基金动态" icon="📊" accent={COLORS.green}>
          <div style={{ fontSize: 13, lineHeight: 1.9, color: COLORS.muted }}>
            <div style={{ whiteSpace: "pre-wrap" }}>{analysis.stockTopicsAnalysis}</div>
            <div style={{ marginTop: 10, fontSize: 11, color: "#64748b" }}>
              <Badge color={COLORS.purple}>AI 生成</Badge>
              <span style={{ marginLeft: 6 }}>数据来源: OpenNews</span>
            </div>
          </div>
        </Card>
      )}

      {/* 加密标的动态 */}
      {analysis?.cryptoTopicsAnalysis && (
        <Card title="加密标的动态" icon="🪙" accent={COLORS.accent}>
          <div style={{ fontSize: 13, lineHeight: 1.9, color: COLORS.muted }}>
            <div style={{ whiteSpace: "pre-wrap" }}>{analysis.cryptoTopicsAnalysis}</div>
            <div style={{ marginTop: 10, fontSize: 11, color: "#64748b" }}>
              <Badge color={COLORS.purple}>AI 生成</Badge>
              <span style={{ marginLeft: 6 }}>数据来源: OpenNews</span>
            </div>
          </div>
        </Card>
      )}
    </>
  );
}

// ========== 市场情绪标签页 ==========
function SentimentTab({ data, analysis }: { data?: MarketDataResponse; analysis?: AIAnalysis | null }) {
  const fearGreed = data?.sentiment?.cryptoFearGreed ?? 50;
  const fearGreedPrev = data?.sentiment?.cryptoFearGreedPrev;
  const fearGreedChange = data?.sentiment?.cryptoFearGreedChange;
  const cnnFG = data?.sentiment?.cnnFearGreed;
  const cnnLabel = data?.sentiment?.cnnFearGreedLabel;
  const vixPrice = data?.indices?.vix?.price ?? 20;
  const vixChange = data?.indices?.vix?.changePercent ?? 0;

  // CNN Fear & Greed 评级逻辑
  const cnnBadge = cnnFG !== null && cnnFG !== undefined
    ? (cnnFG <= 25 ? "🔴 极端恐惧" : cnnFG <= 45 ? "⚠️ 恐惧" : cnnFG <= 55 ? "✅ 中性" : cnnFG <= 75 ? "✅ 贪婪" : "🔴 极端贪婪")
    : "📊 获取中";
  const cnnColor = cnnFG !== null && cnnFG !== undefined
    ? (cnnFG <= 25 ? COLORS.red : cnnFG <= 45 ? COLORS.yellow : cnnFG <= 55 ? COLORS.green : cnnFG <= 75 ? COLORS.green : COLORS.red)
    : COLORS.muted;

  const sentimentIndicators = [
    { name: "CNN恐惧贪婪指数", val: cnnFG !== null && cnnFG !== undefined ? `${cnnFG}/100` : "获取中...", signal: cnnLabel ? `${cnnLabel}` : "美股市场情绪指标", badge: cnnBadge, color: cnnColor },
    { name: "VIX恐慌指数", val: formatPrice(vixPrice), signal: vixPrice > 30 ? "恐慌区间" : vixPrice > 20 ? "偏高但未恐慌" : "正常区间", badge: vixPrice > 30 ? "🔴 恐慌" : vixPrice > 20 ? "⚠️ 关注" : "✅ 正常", color: vixPrice > 30 ? COLORS.red : vixPrice > 20 ? COLORS.yellow : COLORS.green },
    { name: "加密恐惧贪婪", val: `${fearGreed}/100${fearGreedChange !== null && fearGreedChange !== undefined ? ` (${fearGreedChange > 0 ? "+" : ""}${fearGreedChange})` : ""}`, signal: fearGreed <= 10 ? "极度恐惧——历史极端水平！" : fearGreed <= 25 ? "极度恐惧" : fearGreed <= 45 ? "恐惧" : "中性偏上", badge: fearGreed <= 25 ? "🔴 极端" : fearGreed <= 45 ? "⚠️ 恐惧" : "✅ 正常", color: fearGreed <= 25 ? COLORS.red : fearGreed <= 45 ? COLORS.yellow : COLORS.green },
  ];

  return (
    <>
      <Card title="🎯 市场情绪监控报告" icon="" accent={COLORS.yellow}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead>
            <tr style={{ borderBottom: `1px solid ${COLORS.cardBorder}` }}>
              {["指标", "当前状态", "信号", "评级"].map((h) => (
                <th key={h} style={{ textAlign: "left", padding: "8px 6px", color: COLORS.muted, fontSize: 11 }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sentimentIndicators.map((r) => (
              <tr key={r.name} style={{ borderBottom: `1px solid ${COLORS.cardBorder}22` }}>
                <td style={{ padding: "10px 6px", fontWeight: 600, color: COLORS.text, fontSize: 12 }}>{r.name}</td>
                <td style={{ padding: "10px 6px", color: COLORS.muted, fontSize: 12 }}>{r.val}</td>
                <td style={{ padding: "10px 6px", color: COLORS.muted, fontSize: 12 }}>{r.signal}</td>
                <td style={{ padding: "10px 6px" }}><Badge color={r.color}>{r.badge}</Badge></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Card title="情绪对比：美股 vs 加密" icon="⚡" accent={COLORS.orange}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <div style={{ background: COLORS.dimBg, borderRadius: 8, padding: 14 }}>
            <div style={{ fontSize: 11, color: COLORS.muted, marginBottom: 6 }}>美股情绪</div>
            {cnnFG !== null && cnnFG !== undefined && (
              <Gauge value={cnnFG} max={100} label={`CNN Fear & Greed (${cnnFG})`} color={cnnColor} />
            )}
            <Gauge value={vixPrice} max={50} label={`VIX (当前 ${formatPrice(vixPrice)})`} color={vixPrice > 30 ? COLORS.red : vixPrice > 20 ? COLORS.yellow : COLORS.green} />
            <div style={{ fontSize: 11, color: COLORS.muted, marginTop: 6 }}>
              {cnnFG !== null && cnnFG !== undefined ? `CNN指数=${cnnFG} (${cnnLabel})。` : ""}
              VIX {formatChange(vixChange)}。{vixPrice > 25 ? "波动性偏高，注意控制仓位。" : "波动性正常范围。关注关键财报与宏观数据。"}
            </div>
          </div>
          <div style={{ background: COLORS.dimBg, borderRadius: 8, padding: 14 }}>
            <div style={{ fontSize: 11, color: COLORS.muted, marginBottom: 6 }}>加密情绪</div>
            <Gauge value={fearGreed} max={100} label={`Crypto Fear & Greed (${fearGreed})`} color={getFearGreedColor(fearGreed)} />
            {fearGreedPrev !== null && fearGreedPrev !== undefined && (
              <div style={{ fontSize: 11, color: COLORS.muted, marginTop: 4 }}>
                昨日: {fearGreedPrev}
                {fearGreedChange !== null && fearGreedChange !== undefined && (
                  <span style={{ color: fearGreedChange > 0 ? COLORS.green : fearGreedChange < 0 ? COLORS.red : COLORS.muted, marginLeft: 4, fontWeight: 600 }}>
                    {fearGreedChange > 0 ? "+" : ""}{fearGreedChange}
                  </span>
                )}
              </div>
            )}
            <div style={{ fontSize: 11, color: COLORS.muted, marginTop: 6 }}>
              {fearGreed <= 10
                ? "历史性极度恐慌！过去仅2018/2022触及此水平。杠杆多头被清洗。"
                : fearGreed <= 25
                ? "极度恐慌区域，是中长期反向信号。但短期可能继续磨底。"
                : fearGreed <= 45
                ? "市场恐慌情绪偏重，关注支撑位。"
                : "市场情绪中性，等待方向确认。"}
            </div>
          </div>
        </div>
      </Card>

      <Card title="综合评级与仓位建议" icon="💼" accent={COLORS.yellow}>
        <div style={{ textAlign: "center", margin: "8px 0" }}>
          <div style={{ fontSize: 28, fontWeight: 900, color: COLORS.yellow }}>📊 中性偏谨慎</div>
          <div style={{ fontSize: 13, color: COLORS.muted }}>
            加密恐慌贪婪={fearGreed} | VIX={formatPrice(vixPrice)}
          </div>
        </div>

        {analysis?.actionSuggestions ? (
          <div style={{ fontSize: 12, color: COLORS.muted, lineHeight: 1.8, marginTop: 12, padding: 12, background: COLORS.dimBg, borderRadius: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
              <Badge color={COLORS.purple}>AI 建议</Badge>
            </div>
            <div style={{ whiteSpace: "pre-wrap" }}>{analysis.actionSuggestions}</div>
          </div>
        ) : (
          <div style={{ fontSize: 12, color: COLORS.muted, lineHeight: 1.8, marginTop: 12 }}>
            <div>• <strong style={{ color: COLORS.text }}>美股：</strong>维持60-70%仓位，关注关键财报指引</div>
            <div>• <strong style={{ color: COLORS.text }}>加密股（HOOD/COIN/CRCL）：</strong>受双重压力（美股波动+加密联动），短期可能承压</div>
            <div>• <strong style={{ color: COLORS.text }}>加密现货：</strong>
              {fearGreed <= 25
                ? "极度恐慌是中长期反向信号，分批建仓优于一次性抄底"
                : "等待更明确的信号再调整仓位"}
            </div>
          </div>
        )}
      </Card>
    </>
  );
}

// ========== 历史对比卡片 ==========
function HistoryComparisonCard({
  currentMetrics,
  currentFearGreed,
  currentBtcPrice,
  history,
}: {
  currentMetrics?: BTCMetrics;
  currentFearGreed: number;
  currentBtcPrice: number | null;
  history?: MetricsHistoryResponse | null;
}) {
  const has = (v: number | null | undefined): v is number =>
    v !== null && v !== undefined;

  // 计算变化并渲染带颜色的 delta
  function renderDelta(current: number | null | undefined, historical: number | null | undefined, inverted = false) {
    if (!has(current) || !has(historical)) return <span style={{ color: COLORS.muted, fontSize: 11 }}>--</span>;
    const diff = current - historical;
    if (Math.abs(diff) < 0.001) return <span style={{ color: COLORS.muted, fontSize: 11 }}>0</span>;
    const isPositive = diff > 0;
    // inverted: 某些指标数值下降反而是利好（如恐慌指数下降 = 更恐慌 = 更接近底部）
    const color = inverted
      ? (isPositive ? COLORS.red : COLORS.green)
      : (isPositive ? COLORS.green : COLORS.red);
    const sign = isPositive ? "+" : "";
    const formatted = Math.abs(diff) >= 100
      ? `${sign}${Math.round(diff)}`
      : Math.abs(diff) >= 1
        ? `${sign}${diff.toFixed(1)}`
        : `${sign}${diff.toFixed(3)}`;
    return <span style={{ color, fontSize: 11, fontWeight: 600 }}>{formatted}</span>;
  }

  // 渲染快照中某指标的值
  function snapshotVal(snapshot: MetricsSnapshot | null | undefined, key: keyof MetricsSnapshot) {
    if (!snapshot) return null;
    const v = snapshot[key];
    return typeof v === "number" ? v : null;
  }

  const indicators: {
    name: string;
    currentVal: number | null | undefined;
    snapshotKey: keyof MetricsSnapshot;
    format: (v: number) => string;
    inverted?: boolean; // true = 下降是利好
  }[] = [
    { name: "BTC 价格", currentVal: currentBtcPrice, snapshotKey: "btcPrice", format: (v) => `$${v.toLocaleString("en-US", { maximumFractionDigits: 0 })}` },
    { name: "AHR999", currentVal: currentMetrics?.ahr999, snapshotKey: "ahr999", format: (v) => v.toFixed(4), inverted: true },
    { name: "恐慌贪婪", currentVal: currentFearGreed, snapshotKey: "fearGreed", format: (v) => String(Math.round(v)), inverted: true },
    { name: "LTH-MVRV", currentVal: currentMetrics?.lthMvrv, snapshotKey: "lthMvrv", format: (v) => v.toFixed(2) },
    { name: "NUPL", currentVal: currentMetrics?.nupl, snapshotKey: "nupl", format: (v) => v.toFixed(3) },
    { name: "LTH 占比", currentVal: currentMetrics?.lthSupplyPercent, snapshotKey: "lthSupplyPct", format: (v) => `${v.toFixed(1)}%` },
    { name: "LTH-SOPR", currentVal: currentMetrics?.lthSopr, snapshotKey: "lthSopr", format: (v) => v.toFixed(3) },
    { name: "STH-SOPR", currentVal: currentMetrics?.sthSopr, snapshotKey: "sthSopr", format: (v) => v.toFixed(3) },
    { name: "365日均线倍数", currentVal: currentMetrics?.ma365Ratio, snapshotKey: "ma365Ratio", format: (v) => `${v.toFixed(2)}x` },
    { name: "200WMA 倍数", currentVal: currentMetrics?.wma200Multiplier, snapshotKey: "wma200Multiplier", format: (v) => `${v.toFixed(2)}x` },
    { name: "周线 RSI", currentVal: currentMetrics?.weeklyRsi, snapshotKey: "weeklyRsi", format: (v) => v.toFixed(1) },
  ];

  const hasHistory = history && (history.yesterday || history.oneWeek || history.oneMonth);

  return (
    <Card title="历史对比" icon="📊" accent={COLORS.accent}>
      {!hasHistory ? (
        <div style={{ textAlign: "center", padding: 16, color: COLORS.muted, fontSize: 12 }}>
          <div>暂无历史数据</div>
          <div style={{ fontSize: 11, color: "#64748b", marginTop: 4 }}>
            每日定时任务会自动存储指标快照，数据将在运行后逐步积累
          </div>
        </div>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
            <thead>
              <tr style={{ borderBottom: `1px solid ${COLORS.cardBorder}` }}>
                <th style={{ textAlign: "left", padding: "8px 6px", color: COLORS.muted, fontSize: 11 }}>指标</th>
                <th style={{ textAlign: "right", padding: "8px 6px", color: COLORS.text, fontSize: 11 }}>当前</th>
                <th style={{ textAlign: "right", padding: "8px 6px", color: COLORS.muted, fontSize: 11 }}>vs 昨天</th>
                <th style={{ textAlign: "right", padding: "8px 6px", color: COLORS.muted, fontSize: 11 }}>vs 1周前</th>
                <th style={{ textAlign: "right", padding: "8px 6px", color: COLORS.muted, fontSize: 11 }}>vs 1月前</th>
              </tr>
            </thead>
            <tbody>
              {indicators.map((ind) => (
                <tr key={ind.name} style={{ borderBottom: `1px solid ${COLORS.cardBorder}22` }}>
                  <td style={{ padding: "8px 6px", fontWeight: 600, color: COLORS.text, fontSize: 12 }}>{ind.name}</td>
                  <td style={{ padding: "8px 6px", textAlign: "right", color: COLORS.text, fontWeight: 600, fontSize: 12 }}>
                    {has(ind.currentVal) ? ind.format(ind.currentVal) : "--"}
                  </td>
                  <td style={{ padding: "8px 6px", textAlign: "right" }}>
                    {renderDelta(ind.currentVal, snapshotVal(history?.yesterday, ind.snapshotKey), ind.inverted)}
                  </td>
                  <td style={{ padding: "8px 6px", textAlign: "right" }}>
                    {renderDelta(ind.currentVal, snapshotVal(history?.oneWeek, ind.snapshotKey), ind.inverted)}
                  </td>
                  <td style={{ padding: "8px 6px", textAlign: "right" }}>
                    {renderDelta(ind.currentVal, snapshotVal(history?.oneMonth, ind.snapshotKey), ind.inverted)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ fontSize: 10, color: "#64748b", marginTop: 8, display: "flex", gap: 12, flexWrap: "wrap" }}>
            {history?.yesterday?.date && <span>昨天: {history.yesterday.date}</span>}
            {history?.oneWeek?.date && <span>1周前: {history.oneWeek.date}</span>}
            {history?.oneMonth?.date && <span>1月前: {history.oneMonth.date}</span>}
          </div>
        </div>
      )}
    </Card>
  );
}

// ========== LTH 净持仓变化图表 ==========
interface LTHNetPositionPoint {
  date: string;
  price: number;
  supply: number;
  netChange1d: number | null;
  netChange7d: number | null;
}

type FlowHistoryRange = "180d" | "1y" | "2y";

const FLOW_HISTORY_RANGES: { key: FlowHistoryRange; label: string }[] = [
  { key: "180d", label: "180D" },
  { key: "1y", label: "1Y" },
  { key: "2y", label: "2Y" },
];

function FlowHistoryRangeSelector({
  range,
  onChange,
}: {
  range: FlowHistoryRange;
  onChange: (range: FlowHistoryRange) => void;
}) {
  return (
    <div style={{ display: "flex", gap: 8, borderTop: `1px solid ${COLORS.cardBorder}`, paddingTop: 8 }}>
      {FLOW_HISTORY_RANGES.map((item) => (
        <button
          key={item.key}
          type="button"
          onClick={() => onChange(item.key)}
          style={{
            border: "none",
            background: "transparent",
            color: range === item.key ? COLORS.text : COLORS.muted,
            borderBottom: `2px solid ${range === item.key ? COLORS.accent : "transparent"}`,
            padding: "4px 8px",
            fontSize: 11,
            fontWeight: 800,
            cursor: "pointer",
          }}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

function LTHNetPositionChart() {
  const [range, setRange] = useState<FlowHistoryRange>("180d");
  const { data: snapshot } = useSWR(
    `/api/lth-net-position?range=${range}`,
    async (url: string) => {
      const res = await fetch(url);
      const rows: LTHNetPositionPoint[] | { error?: string } = await res.json();
      return { rows, stale: res.headers.get("X-Data-Stale") === "true", time: res.headers.get("X-Updated-At") };
    },
    { refreshInterval: 30 * 60 * 1000, revalidateOnFocus: false }
  );
  const data = snapshot?.rows;
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  if (!data) {
    return (
      <Card title="长期持有者净持仓变化" icon="📊" accent={COLORS.accent}>
        <div style={{ textAlign: "center", padding: 20, color: COLORS.muted, fontSize: 12 }}>数据加载中...</div>
      </Card>
    );
  }

  if (!Array.isArray(data) || data.length === 0) {
    return (
      <Card title="长期持有者净持仓变化" icon="📊" accent={COLORS.accent}>
        <div style={{ textAlign: "center", padding: 20, color: COLORS.muted, fontSize: 12 }}>LTH 历史数据暂不可用</div>
      </Card>
    );
  }

  const chartData = data
    .map((d) => ({ ...d, price: d.price || 0 }))
    .filter(
      (d) =>
        d.netChange1d != null && !isNaN(d.netChange1d) &&
        d.netChange7d != null && !isNaN(d.netChange7d)
    );
  if (chartData.length === 0) {
    return (
      <Card title="长期持有者净持仓变化" icon="📊" accent={COLORS.accent}>
        <div style={{ textAlign: "center", padding: 20, color: COLORS.muted, fontSize: 12 }}>数据不足</div>
      </Card>
    );
  }

  // 图表尺寸
  const W = 820, H = 280;
  const padL = 55, padR = 92, padT = 20, padB = 30;
  const chartW = W - padL - padR;
  const chartH = H - padT - padB;

  // 数据范围
  const prices = chartData.map((d) => d.price);
  const supplies = chartData.map((d) => d.supply);
  const dailyNets = chartData.map((d) => d.netChange1d!);
  const weeklyNets = chartData.map((d) => d.netChange7d!);
  const pMin = Math.min(...prices), pMax = Math.max(...prices);
  const sMin = Math.min(...supplies), sMax = Math.max(...supplies);
  // 柱状图和折线共享同一个 Y 轴范围
  const allNets = [...dailyNets, ...weeklyNets];
  const nMax = Math.max(...allNets.map(Math.abs), 1);

  const gap = chartW / chartData.length;
  const barW = Math.max(1, gap * 0.65);

  // 辅助：净持仓 Y 坐标（0 在中间）
  const netY = (val: number) => padT + chartH / 2 - (val / nMax) * (chartH / 2);

  // BTC 价格折线坐标
  const priceLine = chartData.map((d, i) => {
    const x = padL + i * gap + gap / 2;
    const y = padT + chartH - ((d.price - pMin) / (pMax - pMin || 1)) * chartH;
    return `${x},${y}`;
  }).join(" ");

  // LTH Supply 折线坐标（独立刻度）
  const supplyY = (val: number) => padT + chartH - ((val - sMin) / (sMax - sMin || 1)) * chartH;
  const supplyLine = chartData.map((d, i) => {
    const x = padL + i * gap + gap / 2;
    return `${x},${supplyY(d.supply)}`;
  }).join(" ");

  // 7日净持仓折线坐标
  const net7dLine = chartData.map((d, i) => {
    const x = padL + i * gap + gap / 2;
    return `${x},${netY(d.netChange7d!)}`;
  }).join(" ");

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * W;
    const idx = Math.floor((x - padL) / gap);
    if (idx >= 0 && idx < chartData.length) setHoverIdx(idx);
    else setHoverIdx(null);
  };

  const hovered = hoverIdx !== null && hoverIdx < chartData.length ? chartData[hoverIdx] : null;
  const rangeLabel = FLOW_HISTORY_RANGES.find((item) => item.key === range)?.label ?? "180D";
  const fmtDate = (d: string) => {
    const [y, m, day] = d.split("-");
    return `${y}.${parseInt(m)}.${parseInt(day)}`;
  };

  return (
    <Card title={<span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>长期持有者净持仓变化<InfoTooltip text="柱状图 = 每日净持仓变化（今日 Supply - 昨日 Supply）\n蓝色折线 = 7日净持仓变化（今日 Supply - 7天前 Supply）\n灰色折线 = BTC 价格\n金色折线 = LTH Supply\n\n正值(绿色) = 长期持有者在增持\n负值(红色) = 长期持有者在减持" /></span>} icon="📊" accent={COLORS.accent}>
      <div style={{ fontSize: 11, color: COLORS.muted }}>
        来源：<a href="https://bitview.space/">Bitview (bitview.space)</a> · BTC 为链上估算价格 · UTC 已完成日
        {snapshot?.stale && snapshot.time && " · 缓存更新于 " + new Date(snapshot.time).toLocaleString("zh-CN")}
      </div>
      {/* Tooltip */}
      <div style={{ minHeight: 36, marginBottom: 4 }}>
        {hovered ? (
          <div style={{ fontSize: 11, color: COLORS.muted, lineHeight: 1.8 }}>
            <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "center" }}>
              <span style={{ fontWeight: 700, color: COLORS.text }}>{fmtDate(hovered.date)}</span>
              <span>BTC: <span style={{ color: COLORS.text, fontWeight: 700 }}>${(hovered.price ?? 0).toLocaleString()}</span></span>
              <span>LTH Supply: <span style={{ color: COLORS.text, fontWeight: 700 }}>{((hovered.supply ?? 0) / 1e6).toFixed(4)}M</span></span>
            </div>
            <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
              <span>每日净持仓: <span style={{ color: (hovered.netChange1d ?? 0) >= 0 ? COLORS.green : COLORS.red, fontWeight: 700 }}>{(hovered.netChange1d ?? 0) >= 0 ? "+" : ""}{(hovered.netChange1d ?? 0).toLocaleString()} BTC</span></span>
              <span>7日净持仓: <span style={{ color: (hovered.netChange7d ?? 0) >= 0 ? COLORS.green : COLORS.red, fontWeight: 700 }}>{(hovered.netChange7d ?? 0) >= 0 ? "+" : ""}{(hovered.netChange7d ?? 0).toLocaleString()} BTC</span></span>
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "4px 12px" }}>
            <div style={{ fontSize: 11, color: COLORS.muted, flex: "1 1 180px" }}>{rangeLabel} · {chartData.length} 天 · 鼠标悬停查看详情</div>
            <div style={{ display: "flex", gap: 10, fontSize: 10, color: COLORS.muted, flex: "1 1 280px", justifyContent: "flex-end", flexWrap: "wrap" }}>
              <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
                <span style={{ width: 12, height: 2, background: COLORS.muted, display: "inline-block", borderRadius: 1 }} /> BTC价格
              </span>
              <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
                <span style={{ width: 8, height: 8, background: COLORS.green + "88", display: "inline-block", borderRadius: 1 }} /><span style={{ width: 8, height: 8, background: COLORS.red + "88", display: "inline-block", borderRadius: 1 }} /> 每日
              </span>
              <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
                <span style={{ width: 12, height: 2, background: COLORS.accent, display: "inline-block", borderRadius: 1 }} /> 7日
              </span>
              <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
                <span style={{ width: 12, height: 2, background: COLORS.gold, display: "inline-block", borderRadius: 1 }} /> LTH Supply
              </span>
            </div>
          </div>
        )}
      </div>

      {/* SVG 图表 */}
      <div style={{ width: "100%", overflowX: "auto" }}>
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          style={{ width: "100%", height: "auto", display: "block", cursor: "crosshair" }}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverIdx(null)}
        >
          {/* 柱状图：每日净持仓变化 */}
          {chartData.map((d, i) => {
            const net = d.netChange1d!;
            const barH = (Math.abs(net) / nMax) * (chartH / 2);
            const x = padL + i * gap + (gap - barW) / 2;
            const midY = padT + chartH / 2;
            const isPositive = net >= 0;
            const y = isPositive ? midY - barH : midY;
            const opacity = hoverIdx !== null && hoverIdx !== i ? 0.3 : 0.65;

            return (
              <rect
                key={i}
                x={x}
                y={y}
                width={barW}
                height={Math.max(barH, 0.5)}
                fill={isPositive ? COLORS.green : COLORS.red}
                opacity={opacity}
                rx={1}
              />
            );
          })}

          {/* 零线 */}
          <line
            x1={padL} y1={padT + chartH / 2}
            x2={padL + chartW} y2={padT + chartH / 2}
            stroke={COLORS.muted} strokeWidth={0.5} strokeDasharray="4,3" opacity={0.4}
          />

          {/* 7日净持仓折线 */}
          <polyline
            points={net7dLine}
            fill="none"
            stroke={COLORS.accent}
            strokeWidth={1.8}
            opacity={0.85}
          />

          {/* BTC 价格折线 */}
          <polyline
            points={priceLine}
            fill="none"
            stroke={COLORS.muted}
            strokeWidth={1.5}
            opacity={0.5}
          />

          {/* LTH Supply 折线 */}
          <polyline
            points={supplyLine}
            fill="none"
            stroke={COLORS.gold}
            strokeWidth={1.7}
            opacity={0.85}
          />

          {/* 悬停竖线 + 圆点 */}
          {hoverIdx !== null && hoverIdx < chartData.length && (() => {
            const cx = padL + hoverIdx * gap + gap / 2;
            const d = chartData[hoverIdx];
            const priceY = padT + chartH - ((d.price - pMin) / (pMax - pMin || 1)) * chartH;
            const net7Y = netY(d.netChange7d!);
            const lthSupplyY = supplyY(d.supply);
            return (
              <>
                <line x1={cx} y1={padT} x2={cx} y2={padT + chartH} stroke={COLORS.accent} strokeWidth={0.8} strokeDasharray="3,3" opacity={0.5} />
                <circle cx={cx} cy={priceY} r={3} fill={COLORS.muted} stroke={COLORS.card} strokeWidth={1.5} />
                <circle cx={cx} cy={net7Y} r={3} fill={COLORS.accent} stroke={COLORS.card} strokeWidth={1.5} />
                <circle cx={cx} cy={lthSupplyY} r={3} fill={COLORS.gold} stroke={COLORS.card} strokeWidth={1.5} />
              </>
            );
          })()}

          {/* Y轴标签 - 左侧价格 */}
          <text x={padL - 4} y={padT + 4} textAnchor="end" fontSize={9} fill={COLORS.muted}>${(pMax / 1000).toFixed(0)}K</text>
          <text x={padL - 4} y={padT + chartH} textAnchor="end" fontSize={9} fill={COLORS.muted}>${(pMin / 1000).toFixed(0)}K</text>

          {/* Y轴标签 - 右侧净持仓 */}
          <text x={W - padR + 4} y={padT + 4} textAnchor="start" fontSize={9} fill={COLORS.green}>+{(nMax / 1000).toFixed(0)}K</text>
          <text x={W - padR + 4} y={padT + chartH / 2 + 3} textAnchor="start" fontSize={9} fill={COLORS.muted}>0</text>
          <text x={W - padR + 4} y={padT + chartH} textAnchor="start" fontSize={9} fill={COLORS.red}>-{(nMax / 1000).toFixed(0)}K</text>

          {/* Y轴标签 - 最右侧 LTH Supply */}
          <text x={W - 4} y={padT + 4} textAnchor="end" fontSize={9} fill={COLORS.gold}>{(sMax / 1e6).toFixed(2)}M</text>
          <text x={W - 4} y={padT + chartH} textAnchor="end" fontSize={9} fill={COLORS.gold}>{(sMin / 1e6).toFixed(2)}M</text>

          {/* X 轴日期标签 */}
          {chartData.map((d, i) => {
            const step = Math.max(1, Math.floor(chartData.length / 8));
            if (i % step !== 0 && i !== chartData.length - 1) return null;
            return (
              <text
                key={i}
                x={padL + i * gap + gap / 2}
                y={H - 6}
                textAnchor="middle"
                fontSize={9}
                fill={COLORS.muted}
              >
                {d.date.slice(5).replace("-", "/")}
              </text>
            );
          })}
        </svg>
      </div>

      <FlowHistoryRangeSelector
        range={range}
        onChange={(nextRange) => {
          setRange(nextRange);
          setHoverIdx(null);
        }}
      />
    </Card>
  );
}

// ========== ETF 净流入图表 ==========
interface ETFFlowPoint {
  date: string;
  price: number | null;
  flowUsd: number;
  flow7dSum: number | null;
}

function ETFFlowChart() {
  const [range, setRange] = useState<FlowHistoryRange>("180d");
  const { data: snapshot } = useSWR(
    `/api/etf-flow-history?range=${range}`,
    async (url: string) => {
      const res = await fetch(url);
      const rows: ETFFlowPoint[] | { error?: string } = await res.json();
      return { rows, stale: res.headers.get("X-Data-Stale") === "true", time: res.headers.get("X-Updated-At") };
    },
    { refreshInterval: 30 * 60 * 1000, revalidateOnFocus: false }
  );
  const data = snapshot?.rows;
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  if (!data) {
    return (
      <Card title="BTC ETF 净流入" icon="🏦" accent={COLORS.green}>
        <div style={{ textAlign: "center", padding: 20, color: COLORS.muted, fontSize: 12 }}>数据加载中...</div>
      </Card>
    );
  }

  if (!Array.isArray(data) || data.length === 0) {
    return (
      <Card title="BTC ETF 净流入" icon="🏦" accent={COLORS.green}>
        <div style={{ textAlign: "center", padding: 20, color: COLORS.muted, fontSize: 12 }}>ETF 历史数据暂不可用</div>
      </Card>
    );
  }

  const chartData = data;
  const W = 820, H = 280;
  const padL = 55, padR = 50, padT = 20, padB = 30;
  const chartW = W - padL - padR;
  const chartH = H - padT - padB;

  const validPrices = chartData
    .map((d) => d.price)
    .filter((price): price is number => typeof price === "number" && Number.isFinite(price) && price > 0);
  const prices = validPrices;
  const flows = chartData.map((d) => d.flowUsd);
  const flow7ds = chartData.flatMap(d => d.flow7dSum == null ? [] : [d.flow7dSum]);
  const pMin = prices.length > 0 ? Math.min(...prices) : 0, pMax = prices.length > 0 ? Math.max(...prices) : 0;
  const allFlows = [...flows, ...flow7ds];
  const fMax = Math.max(...allFlows.map(Math.abs), 1);

  const gap = chartW / chartData.length;
  const barW = Math.max(1, gap * 0.65);

  const flowY = (val: number) => padT + chartH / 2 - (val / fMax) * (chartH / 2);

  const pricePoints = chartData
    .map((d, i) => {
      if (d.price == null || prices.length === 0) return null;
      const x = padL + i * gap + gap / 2;
      const y = padT + chartH - ((d.price - pMin) / (pMax - pMin || 1)) * chartH;
      return `${x},${y}`;
    })
    .filter((point): point is string => point != null);
  const priceLine = pricePoints.join(" ");

  const flow7dLine = chartData.map((d, i) => {
    if (d.flow7dSum == null) return "";
    const x = padL + i * gap + gap / 2;
    return `${x},${flowY(d.flow7dSum!)}`;
  }).join(" ");

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * W;
    const idx = Math.floor((x - padL) / gap);
    if (idx >= 0 && idx < chartData.length) setHoverIdx(idx);
    else setHoverIdx(null);
  };

  const hovered = hoverIdx !== null && hoverIdx < chartData.length ? chartData[hoverIdx] : null;
  const rangeLabel = FLOW_HISTORY_RANGES.find((item) => item.key === range)?.label ?? "180D";
  const fmtDate = (d: string) => {
    const [y, m, day] = d.split("-");
    return `${y}.${parseInt(m)}.${parseInt(day)}`;
  };
  const fmtFlow = (v: number) => {
    const sign = v >= 0 ? "+" : "";
    if (Math.abs(v) >= 1e9) return `${sign}${(v / 1e9).toFixed(2)}B`;
    return `${sign}${(v / 1e6).toFixed(1)}M`;
  };

  return (
    <Card title={<span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>BTC ETF 净流入<InfoTooltip text="柱状图 = 每日 ETF 净流入（美元）\n蓝色折线 = 7 个交易日累计净流入\n灰色折线 = BTC 价格\n\n连续净流入 = 机构看多信号\n连续净流出 = 机构卖出信号" /></span>} icon="🏦" accent={COLORS.green}>
      <div style={{ fontSize: 11, color: COLORS.muted }}>
        ETF：<a href="https://sosovalue.com/developer">SoSoValue</a> · BTC：Bitview (bitview.space) · {data[0].date} 至 {data[data.length - 1].date}
        {snapshot?.stale && snapshot.time && " · 缓存更新于 " + new Date(snapshot.time).toLocaleString("zh-CN")}
      </div>
      <div style={{ minHeight: 36, marginBottom: 4 }}>
        {hovered ? (
          <div style={{ fontSize: 11, color: COLORS.muted, lineHeight: 1.8 }}>
            <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "center" }}>
              <span style={{ fontWeight: 700, color: COLORS.text }}>{fmtDate(hovered.date)}</span>
              <span>BTC: <span style={{ color: COLORS.text, fontWeight: 700 }}>{hovered.price ? `$${hovered.price.toLocaleString()}` : "N/A"}</span></span>
            </div>
            <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
              <span>当日净流入: <span style={{ color: (hovered.flowUsd ?? 0) >= 0 ? COLORS.green : COLORS.red, fontWeight: 700 }}>${fmtFlow(hovered.flowUsd ?? 0)}</span></span>
              <span>7日累计: <span style={{ color: (hovered.flow7dSum ?? 0) >= 0 ? COLORS.green : COLORS.red, fontWeight: 700 }}>{hovered.flow7dSum == null ? "暂无" : "$" + fmtFlow(hovered.flow7dSum)}</span></span>
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ fontSize: 11, color: COLORS.muted }}>{rangeLabel} · {chartData.length} 条数据 · 鼠标悬停查看详情</div>
            <div style={{ display: "flex", gap: 12, fontSize: 10, color: COLORS.muted, flexShrink: 0 }}>
              <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
                <span style={{ width: 12, height: 2, background: COLORS.muted, display: "inline-block", borderRadius: 1 }} /> BTC价格
              </span>
              <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
                <span style={{ width: 8, height: 8, background: COLORS.green + "88", display: "inline-block", borderRadius: 1 }} /><span style={{ width: 8, height: 8, background: COLORS.red + "88", display: "inline-block", borderRadius: 1 }} /> 每日
              </span>
              <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
                <span style={{ width: 12, height: 2, background: COLORS.accent, display: "inline-block", borderRadius: 1 }} /> 7日累计
              </span>
            </div>
          </div>
        )}
      </div>

      <div style={{ width: "100%", overflowX: "auto" }}>
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          style={{ width: "100%", height: "auto", display: "block", cursor: "crosshair" }}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverIdx(null)}
        >
          {/* 柱状图：每日 ETF 净流入 */}
          {chartData.map((d, i) => {
            const barH = (Math.abs(d.flowUsd) / fMax) * (chartH / 2);
            const x = padL + i * gap + (gap - barW) / 2;
            const midY = padT + chartH / 2;
            const isPositive = d.flowUsd >= 0;
            const y = isPositive ? midY - barH : midY;
            const opacity = hoverIdx !== null && hoverIdx !== i ? 0.3 : 0.65;

            return (
              <rect
                key={i}
                x={x} y={y}
                width={barW}
                height={Math.max(barH, 0.5)}
                fill={isPositive ? COLORS.green : COLORS.red}
                opacity={opacity}
                rx={1}
              />
            );
          })}

          {/* 零线 */}
          <line
            x1={padL} y1={padT + chartH / 2}
            x2={padL + chartW} y2={padT + chartH / 2}
            stroke={COLORS.muted} strokeWidth={0.5} strokeDasharray="4,3" opacity={0.4}
          />

          {/* 7日累计净流入折线 */}
          <polyline points={flow7dLine} fill="none" stroke={COLORS.accent} strokeWidth={1.8} opacity={0.85} />

          {/* BTC 价格折线 */}
          {pricePoints.length > 1 && (
            <polyline points={priceLine} fill="none" stroke={COLORS.muted} strokeWidth={1.5} opacity={0.5} />
          )}

          {/* 悬停竖线 + 圆点 */}
          {hoverIdx !== null && hoverIdx < chartData.length && (() => {
            const cx = padL + hoverIdx * gap + gap / 2;
            const d = chartData[hoverIdx];
            const priceY = d.price != null && prices.length > 0 ? padT + chartH - ((d.price - pMin) / (pMax - pMin || 1)) * chartH : null;
            const f7Y = d.flow7dSum == null ? null : flowY(d.flow7dSum);
            return (
              <>
                <line x1={cx} y1={padT} x2={cx} y2={padT + chartH} stroke={COLORS.accent} strokeWidth={0.8} strokeDasharray="3,3" opacity={0.5} />
                {priceY != null && <circle cx={cx} cy={priceY} r={3} fill={COLORS.muted} stroke={COLORS.card} strokeWidth={1.5} />}
                {f7Y != null && <circle cx={cx} cy={f7Y} r={3} fill={COLORS.accent} stroke={COLORS.card} strokeWidth={1.5} />}
              </>
            );
          })()}

          {/* Y轴 - 左侧价格 */}
          {prices.length > 0 && (
            <>
              <text x={padL - 4} y={padT + 4} textAnchor="end" fontSize={9} fill={COLORS.muted}>${(pMax / 1000).toFixed(0)}K</text>
              <text x={padL - 4} y={padT + chartH} textAnchor="end" fontSize={9} fill={COLORS.muted}>${(pMin / 1000).toFixed(0)}K</text>
            </>
          )}

          {/* Y轴 - 右侧流入 */}
          <text x={W - padR + 4} y={padT + 4} textAnchor="start" fontSize={9} fill={COLORS.green}>+${(fMax / 1e6).toFixed(0)}M</text>
          <text x={W - padR + 4} y={padT + chartH / 2 + 3} textAnchor="start" fontSize={9} fill={COLORS.muted}>0</text>
          <text x={W - padR + 4} y={padT + chartH} textAnchor="start" fontSize={9} fill={COLORS.red}>-${(fMax / 1e6).toFixed(0)}M</text>

          {/* X 轴日期 */}
          {chartData.map((d, i) => {
            const step = Math.max(1, Math.floor(chartData.length / 8));
            if (i % step !== 0 && i !== chartData.length - 1) return null;
            return (
              <text key={i} x={padL + i * gap + gap / 2} y={H - 6} textAnchor="middle" fontSize={9} fill={COLORS.muted}>
                {d.date.slice(5).replace("-", "/")}
              </text>
            );
          })}
        </svg>
      </div>

      <FlowHistoryRangeSelector
        range={range}
        onChange={(nextRange) => {
          setRange(nextRange);
          setHoverIdx(null);
        }}
      />
    </Card>
  );
}

// ========== Bitcoin / Gold Ratio 图表 ==========
type BitcoinGoldRange = "1m" | "3m" | "1y" | "2y" | "4y";

interface BitcoinGoldRatioPoint {
  date: string;
  ratioPct: number;
  btcMarketCap: number;
  goldMarketCap: number;
  btcPrice: number;
  goldPrice: number;
}

const BITCOIN_GOLD_RANGES: { key: BitcoinGoldRange; label: string }[] = [
  { key: "1m", label: "1M" },
  { key: "3m", label: "3M" },
  { key: "1y", label: "1Y" },
  { key: "2y", label: "2Y" },
  { key: "4y", label: "4Y" },
];

function BitcoinGoldRatioChart() {
  const [range, setRange] = useState<BitcoinGoldRange>("1y");
  const { data } = useSWR<BitcoinGoldRatioPoint[] | { error?: string }>(
    `/api/bitcoin-gold-ratio?range=${range}`,
    fetcher,
    { refreshInterval: 60 * 60 * 1000, revalidateOnFocus: false }
  );
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  if (!data) {
    return (
      <Card title="Bitcoin / Gold Ratio" icon="⚖️" accent={COLORS.gold}>
        <div style={{ textAlign: "center", padding: 20, color: COLORS.muted, fontSize: 12 }}>数据加载中...</div>
      </Card>
    );
  }

  if (!Array.isArray(data) || data.length === 0) {
    return (
      <Card title="Bitcoin / Gold Ratio" icon="⚖️" accent={COLORS.gold}>
        <div style={{ textAlign: "center", padding: 20, color: COLORS.muted, fontSize: 12 }}>Bitcoin / Gold Ratio 暂不可用</div>
      </Card>
    );
  }

  const chartData = data.filter((d) =>
    Number.isFinite(d.ratioPct) &&
    d.ratioPct > 0 &&
    Number.isFinite(d.btcMarketCap) &&
    Number.isFinite(d.goldMarketCap) &&
    Number.isFinite(d.btcPrice) &&
    Number.isFinite(d.goldPrice)
  );

  if (chartData.length === 0) {
    return (
      <Card title="Bitcoin / Gold Ratio" icon="⚖️" accent={COLORS.gold}>
        <div style={{ textAlign: "center", padding: 20, color: COLORS.muted, fontSize: 12 }}>数据不足</div>
      </Card>
    );
  }

  const W = 820, H = 280;
  const padL = 55, padR = 24, padT = 20, padB = 36;
  const chartW = W - padL - padR;
  const chartH = H - padT - padB;
  const ratios = chartData.map((d) => d.ratioPct);
  const rawMin = Math.min(...ratios);
  const rawMax = Math.max(...ratios);
  const span = Math.max(rawMax - rawMin, 0.1);
  const yMin = Math.max(0, rawMin - span * 0.15);
  const yMax = rawMax + span * 0.15;
  const denom = yMax - yMin || 1;
  const gap = chartData.length > 1 ? chartW / (chartData.length - 1) : chartW;
  const ratioY = (val: number) => padT + chartH - ((val - yMin) / denom) * chartH;

  const linePoints = chartData.map((d, i) => {
    const x = padL + i * gap;
    return `${x},${ratioY(d.ratioPct)}`;
  }).join(" ");
  const areaPoints = `${padL},${padT + chartH} ${linePoints} ${padL + chartW},${padT + chartH}`;
  const latest = chartData[chartData.length - 1];
  const hovered = hoverIdx !== null ? chartData[hoverIdx] : null;

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * W;
    const idx = chartData.length > 1 ? Math.round((x - padL) / gap) : 0;
    if (idx >= 0 && idx < chartData.length) setHoverIdx(idx);
    else setHoverIdx(null);
  };

  const fmtDate = (d: string) => {
    const [y, m, day] = d.split("-");
    return `${y}.${parseInt(m)}.${parseInt(day)}`;
  };
  const fmtRatio = (v: number) => `${v.toFixed(2)}%`;
  const fmtUsdCompact = (v: number) => {
    if (v >= 1e12) return `$${(v / 1e12).toFixed(2)}T`;
    if (v >= 1e9) return `$${(v / 1e9).toFixed(1)}B`;
    if (v >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
    return `$${v.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
  };
  const fmtPriceUsd = (v: number) => `$${v.toLocaleString("en-US", { maximumFractionDigits: v >= 1000 ? 0 : 2 })}`;

  return (
    <Card title={<span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>Bitcoin / Gold Ratio<InfoTooltip text="BTC 市值 / 黄金总市值。\n\n上升 = BTC 相对黄金跑赢\n下降 = 黄金相对 BTC 更强\n黄金市值使用 XAUT 价格和全球已开采黄金估算。" /></span>} icon="⚖️" accent={COLORS.gold}>
      <div style={{ minHeight: 52, marginBottom: 4 }}>
        {hovered ? (
          <div style={{ fontSize: 11, color: COLORS.muted, lineHeight: 1.8 }}>
            <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "center" }}>
              <span style={{ fontWeight: 700, color: COLORS.text }}>{fmtDate(hovered.date)}</span>
              <span>Ratio: <span style={{ color: COLORS.accent, fontWeight: 800 }}>{fmtRatio(hovered.ratioPct)}</span></span>
              <span>BTC: <span style={{ color: COLORS.text, fontWeight: 700 }}>{fmtPriceUsd(hovered.btcPrice)}</span></span>
              <span>黄金: <span style={{ color: COLORS.text, fontWeight: 700 }}>{fmtPriceUsd(hovered.goldPrice)}</span></span>
            </div>
            <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
              <span>BTC 市值: <span style={{ color: COLORS.text, fontWeight: 700 }}>{fmtUsdCompact(hovered.btcMarketCap)}</span></span>
              <span>黄金市值: <span style={{ color: COLORS.text, fontWeight: 700 }}>{fmtUsdCompact(hovered.goldMarketCap)}</span></span>
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
            <div>
              <div style={{ fontSize: 22, fontWeight: 900, color: COLORS.accent, lineHeight: 1.1 }}>{fmtRatio(latest.ratioPct)}</div>
              <div style={{ fontSize: 11, color: COLORS.muted, marginTop: 4 }}>最近 {chartData.length} 天 · BTC 市值 / 黄金市值</div>
            </div>
            <div style={{ display: "flex", gap: 12, fontSize: 10, color: COLORS.muted, flexShrink: 0, alignItems: "center" }}>
              <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <span style={{ width: 12, height: 2, background: COLORS.accent, display: "inline-block", borderRadius: 1 }} /> Ratio
              </span>
            </div>
          </div>
        )}
      </div>

      <div style={{ width: "100%", overflowX: "auto" }}>
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          style={{ width: "100%", height: "auto", display: "block", cursor: "crosshair" }}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id="bitcoinGoldRatioFill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={COLORS.accent} stopOpacity="0.38" />
              <stop offset="100%" stopColor={COLORS.accent} stopOpacity="0.06" />
            </linearGradient>
          </defs>

          {[0, 0.5, 1].map((t) => {
            const y = padT + chartH * t;
            const val = yMax - denom * t;
            return (
              <g key={t}>
                <line x1={padL} y1={y} x2={padL + chartW} y2={y} stroke={COLORS.muted} strokeWidth={0.5} opacity={0.18} />
                <text x={padL - 8} y={y + 3} textAnchor="end" fontSize={9} fill={COLORS.muted}>{fmtRatio(val)}</text>
              </g>
            );
          })}

          <polygon points={areaPoints} fill="url(#bitcoinGoldRatioFill)" />
          <polyline points={linePoints} fill="none" stroke={COLORS.accent} strokeWidth={2} opacity={0.95} />

          {hoverIdx !== null && (() => {
            const cx = padL + hoverIdx * gap;
            const cy = ratioY(chartData[hoverIdx].ratioPct);
            return (
              <>
                <line x1={cx} y1={padT} x2={cx} y2={padT + chartH} stroke={COLORS.accent} strokeWidth={0.8} strokeDasharray="3,3" opacity={0.5} />
                <circle cx={cx} cy={cy} r={4} fill={COLORS.accent} stroke={COLORS.card} strokeWidth={2} />
              </>
            );
          })()}

          {chartData.map((d, i) => {
            const step = Math.max(1, Math.floor(chartData.length / 6));
            if (i % step !== 0 && i !== chartData.length - 1) return null;
            return (
              <text key={i} x={padL + i * gap} y={H - 10} textAnchor="middle" fontSize={9} fill={COLORS.muted}>
                {d.date.slice(5).replace("-", "/")}
              </text>
            );
          })}
        </svg>
      </div>

      <div style={{ display: "flex", gap: 8, borderTop: `1px solid ${COLORS.cardBorder}`, paddingTop: 8 }}>
        {BITCOIN_GOLD_RANGES.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setRange(item.key)}
            style={{
              border: "none",
              background: "transparent",
              color: range === item.key ? COLORS.text : COLORS.muted,
              borderBottom: `2px solid ${range === item.key ? COLORS.accent : "transparent"}`,
              padding: "4px 8px",
              fontSize: 11,
              fontWeight: 800,
              cursor: "pointer",
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
    </Card>
  );
}

// ========== Mag7 + BTC 对数股价图 ==========
type Mag7BtcRange = "6m" | "1y" | "2y" | "5y" | "max";

interface Mag7BtcPricePoint {
  date: string;
  price: number;
}

interface Mag7BtcPriceSeries {
  symbol: string;
  name: string;
  color: string;
  points: Mag7BtcPricePoint[];
  firstPrice: number;
  latestPrice: number;
  returnPct: number;
}

interface Mag7BtcPriceResponse {
  range: Mag7BtcRange;
  updatedAt: string;
  series: Mag7BtcPriceSeries[];
}

function Mag7BtcLogPriceTab() {
  const { data } = useSWR<Mag7BtcPriceResponse | { error?: string }>(
    "/api/mag7-btc-log-prices",
    fetcher,
    { refreshInterval: 60 * 60 * 1000, revalidateOnFocus: false }
  );

  if (!data) {
    return (
      <Card title="Mag7+BTC 对数股价图" icon="📈" accent={COLORS.purple}>
        <div style={{ textAlign: "center", padding: 20, color: COLORS.muted, fontSize: 12 }}>数据加载中...</div>
      </Card>
    );
  }

  if (!("series" in data) || data.series.length === 0) {
    return (
      <Card title="Mag7+BTC 对数股价图" icon="📈" accent={COLORS.purple}>
        <div style={{ textAlign: "center", padding: 20, color: COLORS.muted, fontSize: 12 }}>Mag7+BTC 历史价格暂不可用</div>
      </Card>
    );
  }

  const validSeries = data.series
    .map((series) => ({
      ...series,
      points: series.points.filter((point) => Number.isFinite(point.price) && point.price > 0),
    }))
    .filter((series) => series.points.length > 1);

  if (validSeries.length === 0) {
    return (
      <Card title="Mag7+BTC 对数股价图" icon="📈" accent={COLORS.purple}>
        <div style={{ textAlign: "center", padding: 20, color: COLORS.muted, fontSize: 12 }}>数据不足</div>
      </Card>
    );
  }

  return <Mag7LogPerformanceChart series={validSeries} />;
}

interface NormalizedPricePoint extends Mag7BtcPricePoint {
  multiple: number;
}

interface NormalizedMag7Series extends Mag7BtcPriceSeries {
  normalizedPoints: NormalizedPricePoint[];
  latestMultiple: number;
}

interface DrawdownPeriod {
  peakDate: string;
  troughDate: string;
  endDate: string;
  peakPrice: number;
  troughPrice: number;
  maxDrawdownPct: number;
  recovered: boolean;
}

const MAG7_COMMON_START_DATE = "2012-05-18";
const MAJOR_DRAWDOWN_THRESHOLD = -50;

function formatChartDate(date: string): string {
  const [y, m, d] = date.split("-");
  return `${y}.${parseInt(m)}.${parseInt(d)}`;
}

function formatUsd(value: number): string {
  return `$${value.toLocaleString("en-US", {
    minimumFractionDigits: value >= 1000 ? 0 : 2,
    maximumFractionDigits: value >= 1000 ? 0 : 2,
  })}`;
}

function formatMultiple(value: number): string {
  if (value >= 100) return `${value.toFixed(0)}×`;
  if (value >= 10) return `${value.toFixed(1)}×`;
  return `${value.toFixed(2)}×`;
}

function getReturnColor(value: number): string {
  if (value > 1) return COLORS.green;
  if (value < 1) return COLORS.red;
  return COLORS.muted;
}

function pickLogTicks(min: number, max: number, preferredTicks: number[]): number[] {
  const ticks = preferredTicks.filter((tick) => tick >= min && tick <= max);
  if (ticks.length >= 4) return ticks;

  const logMin = Math.log10(min);
  const logMax = Math.log10(max);
  return Array.from({ length: 5 }, (_, index) => 10 ** (logMin + ((logMax - logMin) * index) / 4));
}

function findMajorDrawdowns(points: Mag7BtcPricePoint[]): DrawdownPeriod[] {
  const chartPoints = points
    .filter((point) => point.date >= MAG7_COMMON_START_DATE && Number.isFinite(point.price) && point.price > 0)
    .sort((a, b) => a.date.localeCompare(b.date));

  if (chartPoints.length < 2) return [];

  const periods: DrawdownPeriod[] = [];
  let peak = chartPoints[0];
  let trough = chartPoints[0];
  let activePeriod: DrawdownPeriod | null = null;

  for (let i = 1; i < chartPoints.length; i++) {
    const point = chartPoints[i];

    if (!activePeriod) {
      if (point.price >= peak.price) {
        peak = point;
        trough = point;
        continue;
      }

      const drawdownPct = ((point.price - peak.price) / peak.price) * 100;
      if (drawdownPct <= MAJOR_DRAWDOWN_THRESHOLD) {
        trough = point;
        activePeriod = {
          peakDate: peak.date,
          troughDate: trough.date,
          endDate: point.date,
          peakPrice: peak.price,
          troughPrice: trough.price,
          maxDrawdownPct: drawdownPct,
          recovered: false,
        };
      }
      continue;
    }

    if (point.price < trough.price) {
      trough = point;
      activePeriod.troughDate = point.date;
      activePeriod.troughPrice = point.price;
      activePeriod.maxDrawdownPct = ((point.price - activePeriod.peakPrice) / activePeriod.peakPrice) * 100;
    }

    activePeriod.endDate = point.date;

    if (point.price >= activePeriod.peakPrice) {
      activePeriod.recovered = true;
      periods.push(activePeriod);
      activePeriod = null;
      peak = point;
      trough = point;
    }
  }

  if (activePeriod) periods.push(activePeriod);
  return periods;
}

function Mag7LogPerformanceChart({ series }: { series: Mag7BtcPriceSeries[] }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [hiddenSymbols, setHiddenSymbols] = useState<string[]>([]);
  const svgRef = useRef<SVGSVGElement>(null);

  const visibleSeries = series.filter((item) => !hiddenSymbols.includes(item.symbol));
  const selectedSeries = visibleSeries.length > 0 ? visibleSeries : series;
  const allDates = Array.from(new Set(
    selectedSeries.flatMap((item) => item.points
      .filter((point) => point.date >= MAG7_COMMON_START_DATE)
      .map((point) => point.date))
  )).sort();

  if (allDates.length < 2) {
    return (
      <Card title="Mag7+BTC：共同起点以来的价格表现" icon="📈" accent={COLORS.purple}>
        <div style={{ textAlign: "center", padding: 20, color: COLORS.muted, fontSize: 12 }}>数据不足</div>
      </Card>
    );
  }

  const normalizeSeries = (points: Mag7BtcPricePoint[]): NormalizedPricePoint[] => {
    const filteredPoints = points.filter((point) => point.date >= MAG7_COMMON_START_DATE);
    const aligned: NormalizedPricePoint[] = [];
    let pointIndex = 0;
    let lastPoint: Mag7BtcPricePoint | null = null;
    let basePrice: number | null = null;

    for (const date of allDates) {
      while (pointIndex < filteredPoints.length && filteredPoints[pointIndex].date <= date) {
        lastPoint = filteredPoints[pointIndex];
        if (basePrice === null) basePrice = lastPoint.price;
        pointIndex++;
      }
      if (lastPoint && basePrice) aligned.push({ date, price: lastPoint.price, multiple: lastPoint.price / basePrice });
    }

    return aligned;
  };

  const chartSeries: NormalizedMag7Series[] = selectedSeries
    .map((item) => {
      const normalizedPoints = normalizeSeries(item.points);
      const latestMultiple = normalizedPoints[normalizedPoints.length - 1]?.multiple ?? 1;
      return { ...item, normalizedPoints, latestMultiple };
    })
    .filter((item) => item.normalizedPoints.length > 1);

  const W = 820, H = 320;
  const padL = 60, padR = 24, padT = 22, padB = 38;
  const chartW = W - padL - padR;
  const chartH = H - padT - padB;
  const dateIndexByDate = new Map(allDates.map((date, index) => [date, index]));
  const gap = allDates.length > 1 ? chartW / (allDates.length - 1) : chartW;
  const multiples = chartSeries.flatMap((item) => item.normalizedPoints.map((point) => point.multiple));
  const rawMin = Math.min(1, ...multiples);
  const rawMax = Math.max(1, ...multiples);
  const rawLogMin = Math.log10(rawMin);
  const rawLogMax = Math.log10(rawMax);
  const logSpan = Math.max(rawLogMax - rawLogMin, 0.1);
  const logMin = rawLogMin - logSpan * 0.06;
  const logMax = rawLogMax + logSpan * 0.06;
  const logDenom = logMax - logMin || 1;
  const xForDate = (date: string) => padL + (dateIndexByDate.get(date) ?? 0) * gap;
  const yForMultiple = (multiple: number) => padT + chartH - ((Math.log10(multiple) - logMin) / logDenom) * chartH;
  const hoveredDate = hoverIdx !== null ? allDates[hoverIdx] : null;
  const pointAt = (points: NormalizedPricePoint[], date: string) => points.find((point) => point.date === date) ?? null;
  const buildLinePoints = (points: NormalizedPricePoint[]) =>
    points.map((point) => `${xForDate(point.date)},${yForMultiple(point.multiple)}`).join(" ");
  const performanceRows = chartSeries.map((series) => {
    const latest = series.normalizedPoints[series.normalizedPoints.length - 1];
    return {
      symbol: series.symbol,
      name: series.name,
      color: series.color,
      latestPrice: latest.price,
      latestMultiple: latest.multiple,
    };
  });
  const bestRow = performanceRows.reduce((best, item) => item.latestMultiple > best.latestMultiple ? item : best, performanceRows[0]);
  const hoverRows = hoveredDate
    ? chartSeries
      .map((series) => {
        const point = pointAt(series.normalizedPoints, hoveredDate);
        if (!point) return null;
        return {
          symbol: series.symbol,
          name: series.name,
          color: series.color,
          price: point.price,
          multiple: point.multiple,
        };
      })
      .filter((item): item is { symbol: string; name: string; color: string; price: number; multiple: number } => item !== null)
    : [];
  const yTicks = pickLogTicks(10 ** logMin, 10 ** logMax, [0.25, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000]).reverse();
  const drawdownRows = series.flatMap((item) =>
    findMajorDrawdowns(item.points).map((period) => ({
      symbol: item.symbol,
      name: item.name,
      color: item.color,
      ...period,
    }))
  );

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * W;
    const idx = allDates.length > 1 ? Math.round((x - padL) / gap) : 0;
    if (idx >= 0 && idx < allDates.length) setHoverIdx(idx);
    else setHoverIdx(null);
  };

  const toggleSeries = (symbol: string) => {
    setHiddenSymbols((current) => {
      if (current.includes(symbol)) return current.filter((item) => item !== symbol);
      const visibleCount = series.filter((item) => !current.includes(item.symbol)).length;
      if (visibleCount <= 1) return current;
      return [...current, symbol];
    });
  };

  return (
    <Card title={<span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>Mag7+BTC：共同起点以来的价格表现<InfoTooltip text="以 META 上市日 2012-05-18 为共同起点，并把各标的当天可用价格设为 1×。\n\n纵轴为对数刻度，比较股票拆股调整价格与 BTC 美元价格的倍数表现。" /></span>} icon="📈" accent={COLORS.purple}>
      <div style={{ minHeight: 66, marginBottom: 6 }}>
        {hoveredDate && hoverRows.length > 0 ? (
          <div style={{ fontSize: 11, color: COLORS.muted, lineHeight: 1.8 }}>
            <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "center", marginBottom: 2 }}>
              <span style={{ fontWeight: 700, color: COLORS.text }}>{formatChartDate(hoveredDate)}</span>
              <span>起点: <span style={{ color: COLORS.text, fontWeight: 700 }}>2012.5.18 = 1×</span></span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(132px, 1fr))", gap: "2px 12px" }}>
              {hoverRows.map((row) => (
                <span key={row.symbol} style={{ whiteSpace: "nowrap" }}>
                  <span style={{ color: row.color, fontWeight: 800 }}>{row.symbol}</span>
                  <span style={{ color: getReturnColor(row.multiple), fontWeight: 700 }}> {formatMultiple(row.multiple)}</span>
                  <span style={{ color: COLORS.text, fontWeight: 700 }}> {formatUsd(row.price)}</span>
                </span>
              ))}
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
            <div>
              <div style={{ fontSize: 20, fontWeight: 900, color: bestRow.color, lineHeight: 1.15 }}>
                {bestRow.symbol} {formatMultiple(bestRow.latestMultiple)}
              </div>
              <div style={{ fontSize: 11, color: COLORS.muted, marginTop: 4 }}>
                2012.5.18 = 1× · 至 {formatChartDate(allDates[allDates.length - 1])} · 对数刻度
              </div>
            </div>
            <div style={{ display: "flex", gap: 10, fontSize: 10, color: COLORS.muted, flexWrap: "wrap", justifyContent: "flex-end" }}>
              <span>最新: {formatChartDate(allDates[allDates.length - 1])}</span>
              <span>标的: {series.length}</span>
            </div>
          </div>
        )}
      </div>

      <div style={{ width: "100%", overflowX: "auto" }}>
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          style={{ width: "100%", height: "auto", display: "block", cursor: "crosshair" }}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverIdx(null)}
        >
          {yTicks.map((tick) => {
            const y = yForMultiple(tick);
            return (
              <g key={tick}>
                <line x1={padL} y1={y} x2={padL + chartW} y2={y} stroke={COLORS.muted} strokeWidth={0.5} opacity={0.18} />
                <text x={padL - 8} y={y + 3} textAnchor="end" fontSize={9} fill={COLORS.muted}>{formatMultiple(tick)}</text>
              </g>
            );
          })}

          {chartSeries.map((series) => (
            <polyline
              key={series.symbol}
              points={buildLinePoints(series.normalizedPoints)}
              fill="none"
              stroke={series.color}
              strokeWidth={1.8}
              opacity={0.85}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ))}

          {hoverIdx !== null && hoveredDate && (() => {
            const cx = padL + hoverIdx * gap;
            return (
              <>
                <line x1={cx} y1={padT} x2={cx} y2={padT + chartH} stroke={COLORS.accent} strokeWidth={0.8} strokeDasharray="3,3" opacity={0.5} />
                {chartSeries.map((series) => {
                  const point = pointAt(series.normalizedPoints, hoveredDate);
                  if (!point) return null;
                  return (
                    <circle
                      key={series.symbol}
                      cx={cx}
                      cy={yForMultiple(point.multiple)}
                      r={2.8}
                      fill={series.color}
                      stroke={COLORS.card}
                      strokeWidth={1.4}
                    />
                  );
                })}
              </>
            );
          })()}

          {allDates.map((date, index) => {
            const step = Math.max(1, Math.floor(allDates.length / 6));
            if (index % step !== 0 && index !== allDates.length - 1) return null;
            return (
              <text key={date} x={padL + index * gap} y={H - 10} textAnchor="middle" fontSize={9} fill={COLORS.muted}>
                {date.slice(0, 4)}
              </text>
            );
          })}
        </svg>
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 2, marginBottom: 8 }}>
        {series.map((series) => {
          const isHidden = hiddenSymbols.includes(series.symbol);
          return (
            <button
              key={series.symbol}
              type="button"
              onClick={() => toggleSeries(series.symbol)}
              style={{
                border: `1px solid ${isHidden ? COLORS.cardBorder : series.color}`,
                background: isHidden ? "transparent" : `${series.color}18`,
                color: isHidden ? COLORS.muted : COLORS.text,
                borderRadius: 8,
                padding: "5px 8px",
                fontSize: 11,
                fontWeight: 800,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                opacity: isHidden ? 0.5 : 1,
              }}
            >
              <span style={{ width: 7, height: 7, borderRadius: 7, background: series.color, display: "inline-block" }} />
              {series.symbol}
              <span style={{ color: getReturnColor((performanceRows.find((row) => row.symbol === series.symbol)?.latestMultiple ?? 1)) }}>
                {formatMultiple(performanceRows.find((row) => row.symbol === series.symbol)?.latestMultiple ?? 1)}
              </span>
            </button>
          );
        })}
      </div>

      <div style={{ borderTop: `1px solid ${COLORS.cardBorder}`, paddingTop: 8, fontSize: 11, color: COLORS.muted }}>
        全历史数据 · 价格倍数对数轴
      </div>

      <div style={{ borderTop: `1px solid ${COLORS.cardBorder}`, marginTop: 12, paddingTop: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "baseline", marginBottom: 8 }}>
          <div style={{ fontSize: 13, fontWeight: 800, color: COLORS.text }}>超过 50% 回撤区间</div>
          <div style={{ fontSize: 10, color: COLORS.muted }}>从历史高点跌破 -50% 到重新收复该高点</div>
        </div>

        {drawdownRows.length === 0 ? (
          <div style={{ fontSize: 12, color: COLORS.muted, padding: "8px 0" }}>没有超过 50% 的回撤区间</div>
        ) : (
          <div style={{ width: "100%", overflowX: "auto" }}>
            <table style={{ width: "100%", minWidth: 720, borderCollapse: "collapse", fontSize: 11 }}>
              <thead>
                <tr style={{ borderBottom: `1px solid ${COLORS.cardBorder}` }}>
                  {["标的", "时间段", "最高价格", "最低价格", "最大回撤", "状态"].map((header) => (
                    <th key={header} style={{ textAlign: "left", padding: "7px 6px", color: COLORS.muted, fontWeight: 700 }}>{header}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {drawdownRows.map((row, index) => (
                  <tr key={`${row.symbol}-${row.peakDate}-${row.troughDate}-${index}`} style={{ borderBottom: `1px solid ${COLORS.cardBorder}44` }}>
                    <td style={{ padding: "7px 6px", color: row.color, fontWeight: 900 }}>{row.symbol}</td>
                    <td style={{ padding: "7px 6px", color: COLORS.text, whiteSpace: "nowrap" }}>
                      {formatChartDate(row.peakDate)} - {row.recovered ? formatChartDate(row.endDate) : "至今"}
                    </td>
                    <td style={{ padding: "7px 6px", color: COLORS.text, whiteSpace: "nowrap" }}>
                      {formatUsd(row.peakPrice)}
                      <span style={{ color: COLORS.muted }}> · {formatChartDate(row.peakDate)}</span>
                    </td>
                    <td style={{ padding: "7px 6px", color: COLORS.text, whiteSpace: "nowrap" }}>
                      {formatUsd(row.troughPrice)}
                      <span style={{ color: COLORS.muted }}> · {formatChartDate(row.troughDate)}</span>
                    </td>
                    <td style={{ padding: "7px 6px", color: COLORS.red, fontWeight: 800 }}>{row.maxDrawdownPct.toFixed(1)}%</td>
                    <td style={{ padding: "7px 6px", color: row.recovered ? COLORS.green : COLORS.yellow, fontWeight: 700 }}>
                      {row.recovered ? "已收复" : "进行中"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Card>
  );
}

// ========== BTC 底部分析标签页 ==========
function BTCBottomTab({ data, analysis, history }: { data?: MarketDataResponse; analysis?: AIAnalysis | null; history?: MetricsHistoryResponse | null }) {
  const btc = data?.crypto?.BTC;
  const fearGreed = data?.sentiment?.cryptoFearGreed ?? 50;
  const metrics = data?.btcMetrics;

  // --- 辅助：判断值是否有效 ---
  const has = (v: number | null | undefined): v is number => v !== null && v !== undefined;

  // AHR999（BTC 定投估值指标）
  const ahr999 = metrics?.ahr999;
  const ahr999Val = has(ahr999) ? ahr999.toFixed(4) : "数据暂不可用";
  const ahr999Signal = has(ahr999)
    ? (ahr999 < 0.45 ? "历史抄底区——估值极低"
      : ahr999 < 1.2 ? "定投区——适合分批积累"
      : ahr999 < 5 ? "谨慎区——估值已不便宜"
      : "泡沫区——警惕周期顶部")
    : "暂无最新数据";
  const ahr999Badge = has(ahr999)
    ? (ahr999 < 0.45 ? "🟢🟢 抄底"
      : ahr999 < 1.2 ? "🟢 定投"
      : ahr999 < 5 ? "🟡 谨慎"
      : "🔴 泡沫")
    : "⚪ 待数据";
  const ahr999Color = has(ahr999)
    ? (ahr999 < 1.2 ? COLORS.green : ahr999 < 5 ? COLORS.yellow : COLORS.red)
    : COLORS.muted;

  // 周线 RSI
  const rsi = metrics?.weeklyRsi;
  const rsiVal = has(rsi) ? `${rsi}` : "计算中...";
  const rsiSignal = has(rsi)
    ? (rsi < 30 ? "RSI<30 已进入超跌区域！" : rsi < 40 ? "RSI偏低，接近超跌" : "RSI在正常范围")
    : "等待数据";
  const rsiBadge = has(rsi)
    ? (rsi < 30 ? "✅ 触发" : rsi < 40 ? "🟡 接近" : "⚪ 正常")
    : "⚪ 待确认";
  const rsiColor = has(rsi)
    ? (rsi < 30 ? COLORS.green : rsi < 40 ? COLORS.yellow : COLORS.muted)
    : COLORS.muted;

  // 成交量变化
  const volChange = metrics?.volumeChangePercent;
  const vol24h = metrics?.volume24h;
  const volVal = has(vol24h)
    ? `$${(vol24h / 1e9).toFixed(1)}B (${has(volChange) ? `${volChange > 0 ? "+" : ""}${volChange.toFixed(0)}%` : "N/A"} vs 30d均值)`
    : "获取中...";
  const volSignal = has(volChange)
    ? (volChange < -50 ? "成交量极度萎缩=卖盘枯竭" : volChange < -20 ? "成交量萎缩，接近底部特征" : "成交量正常")
    : "等待数据";
  const volBadge = has(volChange)
    ? (volChange < -50 ? "✅ 触发" : volChange < -20 ? "🟡 接近" : "⚪ 正常")
    : "⚪ 待确认";
  const volColor = has(volChange)
    ? (volChange < -50 ? COLORS.green : volChange < -20 ? COLORS.yellow : COLORS.muted)
    : COLORS.muted;

  // STH-SOPR（短期持有者已实现利润率）
  const sthSopr = metrics?.sthSopr;
  const sthSoprVal = has(sthSopr) ? sthSopr.toFixed(3) : "数据暂不可用";
  const sthSoprSignal = has(sthSopr)
    ? (sthSopr < 0.90 ? "极度恐慌抛售" : sthSopr < 0.95 ? "短期持有者亏损卖出" : sthSopr < 1.00 ? "接近盈亏平衡" : sthSopr < 1.05 ? "正常获利" : "短期过热")
    : "暂无最新数据";
  const sthSoprBadge = has(sthSopr)
    ? (sthSopr < 0.90 ? "🟢🟢 强底" : sthSopr < 0.95 ? "🟢 抄底" : sthSopr < 1.00 ? "🟡 关注" : sthSopr < 1.05 ? "⚪ 中性" : "🔴 谨慎")
    : "⚪ 待数据";
  const sthSoprColor = has(sthSopr)
    ? (sthSopr < 0.95 ? COLORS.green : sthSopr < 1.00 ? COLORS.yellow : sthSopr >= 1.05 ? COLORS.red : COLORS.muted)
    : COLORS.muted;

  // LTH-SOPR（长期持有者已实现利润率）
  const lthSopr = metrics?.lthSopr;
  const lthSoprVal = has(lthSopr) ? lthSopr.toFixed(3) : "数据暂不可用";
  const lthSoprSignal = has(lthSopr)
    ? (lthSopr < 0.95 ? "长期持有者投降——历史级底部！" : lthSopr < 1.00 ? "长期持有者承压——底部区域" : lthSopr < 2.00 ? "正常分配" : lthSopr < 3.00 ? "大规模获利了结——接近顶部" : "极端获利了结——强烈见顶")
    : "暂无最新数据";
  const lthSoprBadge = has(lthSopr)
    ? (lthSopr < 0.95 ? "🟢🟢 历史底" : lthSopr < 1.00 ? "🟢 底部" : lthSopr < 2.00 ? "⚪ 中性" : lthSopr < 3.00 ? "🟡 见顶" : "🔴 顶部")
    : "⚪ 待数据";
  const lthSoprColor = has(lthSopr)
    ? (lthSopr < 1.00 ? COLORS.green : lthSopr < 2.00 ? COLORS.muted : lthSopr < 3.00 ? COLORS.yellow : COLORS.red)
    : COLORS.muted;

  // LTH Supply
  const lth = metrics?.lthSupplyPercent;
  const lthVal = has(lth) ? `${lth.toFixed(1)}%` : "数据暂不可用";
  const lthSignal = has(lth)
    ? (lth > 70 ? "LTH持仓高——信心强" : "LTH持仓正常")
    : "暂无最新数据";
  const lthBadge = has(lth)
    ? (lth > 70 ? "✅ 触发" : "🟡 关注")
    : "⚪ 待数据";
  const lthColor = has(lth)
    ? (lth > 70 ? COLORS.green : COLORS.yellow)
    : COLORS.muted;

  // 200 WMA
  const wma200 = metrics?.wma200Multiplier;
  const wma200Price = metrics?.wma200Price;
  const ma120Price = metrics?.ma120Price;
  const ma200Price = metrics?.ma200Price;
  const ema300WeekPrice = metrics?.ema300WeekPrice;
  const wma200Val = has(wma200) ? `${wma200.toFixed(2)}x` : "数据暂不可用";
  const wma200Signal = has(wma200)
    ? (wma200 < 1.0 ? "低于200周均线——历史级底部！" : wma200 < 1.2 ? "接近200周均线支撑" : wma200 < 2.0 ? "正常上涨趋势" : wma200 < 3.5 ? "显著偏离均线——过热" : "极端偏离——周期顶部")
    : "暂无最新数据";
  const wma200Badge = has(wma200)
    ? (wma200 < 1.0 ? "🟢🟢 历史底" : wma200 < 1.2 ? "🟢 抄底" : wma200 < 2.0 ? "⚪ 正常" : wma200 < 3.5 ? "🟡 过热" : "🔴 顶部")
    : "⚪ 待数据";
  const wma200Color = has(wma200)
    ? (wma200 < 1.2 ? COLORS.green : wma200 < 2.0 ? COLORS.muted : wma200 < 3.5 ? COLORS.yellow : COLORS.red)
    : COLORS.muted;

  // NUPL（全网未实现净盈亏比率）
  const nuplVal = metrics?.nupl;
  const nuplDisplay = has(nuplVal) ? nuplVal.toFixed(3) : "数据暂不可用";
  const nuplSignal = has(nuplVal)
    ? (nuplVal < 0 ? "全网亏损——投降/底部区域" : nuplVal < 0.25 ? "希望/恐惧——早期复苏" : nuplVal < 0.5 ? "乐观——牛市中段" : nuplVal < 0.75 ? "贪婪——注意风险" : "极度贪婪——周期顶部信号")
    : "暂无最新数据";
  const nuplBadge = has(nuplVal)
    ? (nuplVal < 0 ? "🟢🟢 底部" : nuplVal < 0.25 ? "🟢 关注" : nuplVal < 0.5 ? "⚪ 中性" : nuplVal < 0.75 ? "🟡 贪婪" : "🔴 顶部")
    : "⚪ 待数据";
  const nuplColor = has(nuplVal)
    ? (nuplVal < 0 ? COLORS.green : nuplVal < 0.25 ? COLORS.green : nuplVal < 0.5 ? COLORS.muted : nuplVal < 0.75 ? COLORS.yellow : COLORS.red)
    : COLORS.muted;

  // LTH-MVRV（长期持有者市场价值/已实现价值）
  const lthMvrv = metrics?.lthMvrv;
  const lthMvrvDisplay = has(lthMvrv) ? lthMvrv.toFixed(2) : "数据暂不可用";
  const lthMvrvSignal = has(lthMvrv)
    ? (lthMvrv < 1.0 ? "LTH整体浮亏——历史级底部！" : lthMvrv < 1.5 ? "LTH微利——底部区域" : lthMvrv < 3.5 ? "LTH正常盈利" : lthMvrv < 5.0 ? "LTH大幅盈利——接近顶部" : "LTH极端盈利——强烈见顶")
    : "暂无最新数据";
  const lthMvrvBadge = has(lthMvrv)
    ? (lthMvrv < 1.0 ? "🟢🟢 历史底" : lthMvrv < 1.5 ? "🟢 底部" : lthMvrv < 3.5 ? "⚪ 中性" : lthMvrv < 5.0 ? "🟡 见顶" : "🔴 顶部")
    : "⚪ 待数据";
  const lthMvrvColor = has(lthMvrv)
    ? (lthMvrv < 1.5 ? COLORS.green : lthMvrv < 3.5 ? COLORS.muted : lthMvrv < 5.0 ? COLORS.yellow : COLORS.red)
    : COLORS.muted;

  // BTC 365日均线
  const ma365 = metrics?.ma365Ratio;
  const ma365Price = metrics?.ma365Price;
  const ma365Display = has(ma365) ? `${ma365.toFixed(2)}x` : "数据暂不可用";
  const ma365Signal = has(ma365)
    ? (ma365 < 1.0 ? "低于365日均线——偏空/底部区域" : ma365 < 1.1 ? "接近365日均线支撑" : ma365 < 1.5 ? "正常上涨趋势" : "大幅偏离均线——过热")
    : "暂无最新数据";
  const ma365Badge = has(ma365)
    ? (ma365 < 1.0 ? "🟢 抄底" : ma365 < 1.1 ? "🟢 关注" : ma365 < 1.5 ? "⚪ 正常" : "🟡 过热")
    : "⚪ 待数据";
  const ma365Color = has(ma365)
    ? (ma365 < 1.1 ? COLORS.green : ma365 < 1.5 ? COLORS.muted : COLORS.yellow)
    : COLORS.muted;

  // ETF 每日净流入 + 连续天数评估
  const etfFlow = metrics?.etfFlowUsd;
  const etfFlowDays = metrics?.etfFlowDays ?? [];
  const etfFlowVal = has(etfFlow) ? `$${(etfFlow / 1e6).toFixed(1)}M` : "数据暂不可用";

  // 计算连续流入/流出天数（从最新一天开始）
  let consecutiveInflow = 0;
  let consecutiveOutflow = 0;
  for (const v of etfFlowDays) {
    if (v > 0) consecutiveInflow++;
    else break;
  }
  if (consecutiveInflow === 0) {
    for (const v of etfFlowDays) {
      if (v < 0) consecutiveOutflow++;
      else break;
    }
  }

  const etfFlowSignal = has(etfFlow)
    ? (consecutiveOutflow >= 5 ? `连续${consecutiveOutflow}日净流出——强卖出信号`
      : consecutiveOutflow >= 3 ? `连续${consecutiveOutflow}日净流出——偏空`
      : consecutiveInflow >= 3 ? `连续${consecutiveInflow}日净流入——强买入信号`
      : etfFlow > 500e6 ? "大量流入——机构看涨"
      : etfFlow > 100e6 ? "净流入——偏多"
      : etfFlow > -100e6 ? "流入流出平衡"
      : "净流出——偏空")
    : "暂无最新数据";
  const etfFlowBadge = has(etfFlow)
    ? (consecutiveOutflow >= 5 ? "🟢🟢 强卖出"
      : consecutiveInflow >= 3 ? "🔴 强买入"
      : etfFlow > 500e6 ? "🔴 过热" : etfFlow > 100e6 ? "🟡 偏热" : etfFlow > -100e6 ? "⚪ 中性" : etfFlow > -500e6 ? "🟢 偏冷" : "🟢🟢 恐慌")
    : "⚪ 待数据";
  const etfFlowColor = has(etfFlow)
    ? (consecutiveOutflow >= 5 ? COLORS.green
      : consecutiveInflow >= 3 ? COLORS.red
      : etfFlow > 500e6 ? COLORS.red : etfFlow > 100e6 ? COLORS.yellow : etfFlow < -500e6 ? COLORS.green : etfFlow < -100e6 ? COLORS.green : COLORS.muted)
    : COLORS.muted;

  // Funding Rate
  const fundingRate = metrics?.fundingRate;
  // fundingRate 的值已经是百分比数字，如 0.01 表示 0.01%
  const fundingRateVal = has(fundingRate) ? `${fundingRate}%` : "数据暂不可用";
  const fundingRateSignal = has(fundingRate)
    ? (fundingRate > 0.1 ? "资金费率极高——多头拥挤" : fundingRate > 0.03 ? "偏多" : fundingRate > -0.03 ? "中性" : fundingRate > -0.1 ? "偏空" : "资金费率极低——空头拥挤")
    : "暂无最新数据";
  const fundingRateBadge = has(fundingRate)
    ? (fundingRate > 0.1 ? "🔴 过热" : fundingRate > 0.03 ? "🟡 偏热" : fundingRate > -0.03 ? "⚪ 中性" : fundingRate > -0.1 ? "🟢 偏冷" : "🟢🟢 恐慌")
    : "⚪ 待数据";
  const fundingRateColor = has(fundingRate)
    ? (fundingRate > 0.1 ? COLORS.red : fundingRate > 0.03 ? COLORS.yellow : fundingRate < -0.1 ? COLORS.green : fundingRate < -0.03 ? COLORS.green : COLORS.muted)
    : COLORS.muted;

  // 多空比
  const longShort = metrics?.longShortRatio;
  const ratioDays = metrics?.longShortHistory ?? [];
  const lastDay = ratioDays.at(-1);
  const previousRatio = ratioDays.at(-2)?.ratio;
  const longShortVal = has(longShort) ? longShort.toFixed(2) : "数据暂不可用";
  const longShortBadge = !has(longShort) ? "待数据" : longShort > 1 ? "账户偏多" : longShort < 1 ? "账户偏空" : "账户均衡";
  const longPercent = lastDay?.longPercent ?? (has(longShort) ? 100 * longShort / (1 + longShort) : null);
  const longShortSignal = has(longPercent) ? `净多账户占比 ${longPercent.toFixed(1)}%` : "暂无最新数据";

  // 指标解释 tooltips
  const INDICATOR_TOOLTIPS: Record<string, string> = {
    "AHR999": "BTC定投估值指标：AHR999=(收盘价/200日均价)×(收盘价/币龄拟合价格)。<0.45为历史抄底区，0.45–1.2为定投区，1.2–5需谨慎，≥5为泡沫区。基于 OKX UTC 日线的 200 日几何均价及币龄拟合价格计算。",
    "ETF 净流入": "BTC现货ETF每日净流入/流出（美元），反映机构资金动向。大量流入=看涨情绪浓厚，大量流出=机构撤退。",
    "Funding Rate": "BTC USDT 永续合约最近一次已结算资金费率：>0多头付费给空头，<0空头付费给多头。极端正值=多头拥挤（警惕回调），负值=空头拥挤（反弹机会）。",
    [accountRatioLabel]: "BTC USDT 永续合约。比值 = 净多账户数 / 净空账户数，不按仓位金额加权。昨日和近 7 天按最新样本的 UTC 日期对齐，不代表买卖资金流或价格反转。",
    "周线RSI": "相对强弱指数(RSI)：衡量BTC周线级别超买/超卖程度。<30为超跌区域（历史底部信号），>70为超买。",
    "成交量变化": "24小时成交量与30日平均成交量的偏离度。成交量极度萎缩（<-50%）通常意味着卖盘枯竭，是底部特征。",
    "STH-SOPR": "短期持有者已实现利润率(Short-Term Holder SOPR)：短期持有者（<155天）花费的币的盈亏比。<1表示短期持有者在亏损卖出。",
    "LTH-SOPR": "长期持有者已实现利润率(Long-Term Holder SOPR)：长期持有者（>155天）当天实际花费的币的盈亏比。<1表示长期持有者在亏损卖出，是极强底部信号。",
    "恐惧贪婪指数": "加密市场恐惧贪婪指数(0-100)：综合波动率、交易量、社交媒体、调查等维度。≤25为极度恐惧，历史上是较好的中长期买入点。",
    "LTH持有者": "长期持有者供应占比：持币超过155天的地址持有的BTC占流通量的比例。>70%说明长期持有者信心强，筹码集中。",
    "NUPL": "全网未实现净盈亏比率(Net Unrealized Profit/Loss)：=(市值-已实现市值)/市值。<0为全网亏损（底部），>0.75为极度贪婪（顶部）。",
    "LTH-MVRV": "长期持有者市场价值/已实现价值(LTH Market Value to Realized Value)：衡量长期持有者整体浮盈水平。<1为浮亏（底部），>3.5为大幅浮盈（接近顶部）。",
    "365日均线": "BTC 365日移动平均线：长期趋势指标。价格/均线比值<1.0表示低于年线（偏空），>1.5表示大幅偏离（过热）。",
    "200周均线": "200周移动平均线：BTC最可靠的长期估值锚。倍数<1.0为历史级底部，>3.5为极端过热。历史上每次触及都是周期大底。",
  };

  // 每日关注指标
  const dailyIndicators = [
    { name: "AHR999", val: ahr999Val, signal: ahr999Signal, badge: ahr999Badge, color: ahr999Color, weight: 10 },
    { name: "ETF 净流入", val: etfFlowVal, signal: etfFlowSignal, badge: etfFlowBadge, color: etfFlowColor, weight: 9 },
    { name: "Funding Rate", val: fundingRateVal, signal: fundingRateSignal, badge: fundingRateBadge, color: fundingRateColor, weight: 5 },
    { name: accountRatioLabel, val: longShortVal, signal: longShortSignal, badge: longShortBadge, color: has(longShort) && longShort !== 1 ? COLORS.accent : COLORS.muted, weight: 3 },
    { name: "恐惧贪婪指数", val: `${fearGreed} / 100`, signal: fearGreed <= 10 ? "极度恐惧——历史极端水平！" : fearGreed <= 25 ? "极度恐惧" : "未到极端", badge: fearGreed <= 25 ? "✅ 触发" : "⚪ 未触发", color: fearGreed <= 25 ? COLORS.green : COLORS.muted, weight: 5 },
  ];

  // 每周关注指标
  const weeklyIndicators = [
    { name: "LTH-MVRV", val: lthMvrvDisplay, signal: lthMvrvSignal, badge: lthMvrvBadge, color: lthMvrvColor, weight: 12 },
    { name: "NUPL", val: nuplDisplay, signal: nuplSignal, badge: nuplBadge, color: nuplColor, weight: 11 },
    { name: "LTH-SOPR", val: lthSoprVal, signal: lthSoprSignal, badge: lthSoprBadge, color: lthSoprColor, weight: 9 },
    { name: "STH-SOPR", val: sthSoprVal, signal: sthSoprSignal, badge: sthSoprBadge, color: sthSoprColor, weight: 8 },
    { name: "LTH持有者", val: lthVal, signal: lthSignal, badge: lthBadge, color: lthColor, weight: 7 },
    { name: "365日均线", val: ma365Display, signal: ma365Signal, badge: ma365Badge, color: ma365Color, weight: 6 },
    { name: "200周均线", val: wma200Val, signal: wma200Signal, badge: wma200Badge, color: wma200Color, weight: 6 },
    { name: "周线RSI", val: rsiVal, signal: rsiSignal, badge: rsiBadge, color: rsiColor, weight: 5 },
    { name: "成交量变化", val: volVal, signal: volSignal, badge: volBadge, color: volColor, weight: 4 },
  ];

  const btcIndicators = [...dailyIndicators, ...weeklyIndicators];
  const staleKeys: Record<string, string> = {
    AHR999: "ahr999", "ETF 净流入": "etfFlowUsd", "Funding Rate": "fundingRate", [accountRatioLabel]: "longShortRatio",
    "LTH-MVRV": "lthMvrv", NUPL: "nupl", "LTH-SOPR": "lthSopr", "STH-SOPR": "sthSopr",
    "LTH持有者": "lthSupplyPercent", "365日均线": "ma365Ratio", "200周均线": "wma200Multiplier",
    "周线RSI": "weeklyRsi", "成交量变化": "volumeChangePercent",
  };
  for (const row of btcIndicators) {
    if (row.name === "恐惧贪婪指数" && data?.sentiment?.cryptoFearGreedLabel === "暂无数据") {
      row.val = "暂无数据";
      row.badge = "待数据";
      row.signal = "暂无最新数据";
    }
    const time = metrics?.stale?.[staleKeys[row.name]];
    if (time) {
      row.signal = "上次更新 " + new Date(time).toLocaleString("zh-CN");
      row.badge = "缓存";
      row.color = COLORS.muted;
    }
  }

  const triggeredCount = btcIndicators.filter(i => i.badge.includes("触发") || i.badge.includes("强底") || i.badge.includes("历史底") || i.badge.includes("抄底") || i.badge.includes("定投") || i.badge.includes("底部") || i.badge.includes("恐慌")).length;
  const topCount = btcIndicators.filter(i => i.badge.includes("谨慎") || i.badge.includes("见顶") || i.badge.includes("顶部") || i.badge.includes("过热") || i.badge.includes("泡沫")).length;

  // --- 综合抄底/逃顶评级（加权评分系统）---
  const resultRating: MarketRating | null = metrics
    ? calculateMarketRating(metrics, data?.sentiment?.cryptoFearGreedLabel === "暂无数据" ? null : data?.sentiment?.cryptoFearGreed ?? null)
    : null;
  const rating = resultRating?.totalScore != null ? resultRating : null;
  // 原始分数：0=极度恐慌(抄底), 100=极度贪婪(逃顶)
  const totalScore = rating?.totalScore ?? 0;
  const scoreLabel = rating?.level ?? "数据不足";
  // 颜色：低分(恐慌)=绿色, 高分(贪婪)=红色
  const scoreColor = rating
    ? (totalScore <= 30 ? COLORS.green : totalScore <= 45 ? COLORS.green : totalScore <= 55 ? COLORS.yellow : totalScore <= 70 ? COLORS.orange : COLORS.red)
    : COLORS.muted;

  return (
    <>
      <Card title={<span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>🔍 比特币抄底/逃顶分析<InfoTooltip text={`权重分配（满分100）：\n每日(32)：AHR999:10 | ETF净流入:9 | Funding Rate:5 | 多空比:3 | 恐惧贪婪:5\n每周(68)：LTH-MVRV:12 | NUPL:11 | LTH-SOPR:9 | STH-SOPR:8 | LTH持有者:7 | 365日均线:6 | 200周均线:6 | 周线RSI:5 | 成交量:4`} /></span>} icon="" accent={COLORS.orange}>
        <div style={{ textAlign: "center", marginBottom: 12 }}>
          <span style={{ fontSize: 11, color: COLORS.muted }}>BTC 当前价格</span>
          {btc ? (
            <>
              <div style={{ fontSize: 32, fontWeight: 900, color: btc.change24h < 0 ? COLORS.red : COLORS.green }}>
                ${formatPrice(btc.price, true)}
              </div>
              <div style={{ fontSize: 12, color: getChangeColor(btc.change24h) }}>
                24h {formatChange(btc.change24h)}
              </div>
            </>
          ) : (
            <div style={{ fontSize: 24, color: COLORS.muted }}>数据加载中...</div>
          )}
        </div>

        {resultRating && resultRating.coverage < 100 && (
          <div style={{ fontSize: 12, color: COLORS.muted }}>
            有效权重 {resultRating.coverage}% · {rating ? "缺失和过期指标不计分，组内按有效权重折算" : "数据不足，暂停评分"}
          </div>
        )}
        {/* 每日关注 */}
        <div style={{ fontSize: 13, fontWeight: 700, color: COLORS.accent, margin: "12px 0 4px 0" }}>每日关注（BTC估值 / 机构资金流 / 衍生品 / 情绪）{rating && <span style={{ fontWeight: 400, color: COLORS.muted }}> 得分 {rating.dailyScore?.toFixed(1)}</span>}</div>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, tableLayout: "fixed" }}>
          <colgroup>
            <col style={{ width: "22%" }} />
            <col style={{ width: "22%" }} />
            <col style={{ width: "38%" }} />
            <col style={{ width: "18%" }} />
          </colgroup>
          <thead>
            <tr style={{ borderBottom: `1px solid ${COLORS.cardBorder}` }}>
              {["指标", "当前", "信号", "状态"].map((h) => (
                <th key={h} style={{ textAlign: "left", padding: "6px 4px", color: COLORS.muted, fontSize: 11 }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {dailyIndicators.map((r) => (
              <tr key={r.name} style={{ borderBottom: `1px solid ${COLORS.cardBorder}22` }}>
                <td style={{ padding: "6px 4px", fontWeight: 600, color: COLORS.text, fontSize: 12 }}>
                  <span style={{ display: "inline-flex", alignItems: "center" }}>
                    {r.name}
                    {INDICATOR_TOOLTIPS[r.name] && <InfoTooltip text={INDICATOR_TOOLTIPS[r.name]} />}
                  </span>
                </td>
                <td style={{ padding: "6px 4px", color: COLORS.muted }}>
                  {r.val}
                  {r.name === "Funding Rate" && metrics?.fundingSource && <div style={{ fontSize: 10 }}>
                    {metrics.fundingSource} {metrics.fundingTime && new Date(metrics.fundingTime).toISOString().slice(5, 16).replace("T", " ") + " UTC"}
                  </div>}
                  {r.name === "ETF 净流入" && metrics?.etfFlowDate && <div style={{ fontSize: 10 }}>{metrics.etfFlowDate} · <a href="https://sosovalue.com/developer">SoSoValue</a></div>}
                  {r.name === accountRatioLabel && lastDay && <div style={{ fontSize: 10 }}>
                    {metrics?.longShortSource} <time dateTime={lastDay.date}>{lastDay.date.slice(5)} UTC</time>
                    <div>昨日比值 {previousRatio?.toFixed(2) ?? "暂无"}</div>
                  </div>}
                </td>
                <td style={{ padding: "6px 4px", color: COLORS.muted, fontSize: 11 }}>
                  {r.signal}
                  {r.name === accountRatioLabel && <AccountRatioTrend days={ratioDays} color={COLORS.accent} />}
                </td>
                <td style={{ padding: "6px 4px" }}>{r.name === accountRatioLabel
                  ? <span style={{ color: r.color, fontSize: 11, fontWeight: 600 }}>{r.badge}</span>
                  : <Badge color={r.color}>{r.badge}</Badge>}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* 每周关注 */}
        <div style={{ fontSize: 13, fontWeight: 700, color: COLORS.purple, margin: "16px 0 4px 0" }}>每周关注（链上基本面 / 技术动能）{rating && <span style={{ fontWeight: 400, color: COLORS.muted }}> 得分 {rating.weeklyScore?.toFixed(1)}</span>}</div>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, tableLayout: "fixed" }}>
          <colgroup>
            <col style={{ width: "22%" }} />
            <col style={{ width: "22%" }} />
            <col style={{ width: "38%" }} />
            <col style={{ width: "18%" }} />
          </colgroup>
          <thead>
            <tr style={{ borderBottom: `1px solid ${COLORS.cardBorder}` }}>
              {["指标", "当前", "信号", "状态"].map((h) => (
                <th key={h} style={{ textAlign: "left", padding: "6px 4px", color: COLORS.muted, fontSize: 11 }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeklyIndicators.map((r) => (
              <tr key={r.name} style={{ borderBottom: `1px solid ${COLORS.cardBorder}22` }}>
                <td style={{ padding: "6px 4px", fontWeight: 600, color: COLORS.text, fontSize: 12 }}>
                  <span style={{ display: "inline-flex", alignItems: "center" }}>
                    {r.name}
                    {INDICATOR_TOOLTIPS[r.name] && <InfoTooltip text={INDICATOR_TOOLTIPS[r.name]} />}
                  </span>
                </td>
                <td style={{ padding: "6px 4px", color: COLORS.muted }}>{r.val}</td>
                <td style={{ padding: "6px 4px", color: COLORS.muted, fontSize: 11 }}>{r.signal}</td>
                <td style={{ padding: "6px 4px" }}><Badge color={r.color}>{r.badge}</Badge></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {/* LTH 净持仓变化图表 */}
      <LTHNetPositionChart />

      {/* ETF 净流入图表 */}
      <ETFFlowChart />

      <Card title="BTC DAT 每周买盘" accent={COLORS.purple}>
        <DatWeekly colors={COLORS} />
      </Card>

      {/* Bitcoin / Gold Ratio 图表 */}
      <BitcoinGoldRatioChart />

      {/* 历史对比卡片 */}
      <HistoryComparisonCard
        currentMetrics={metrics}
        currentFearGreed={fearGreed}
        currentBtcPrice={btc?.price ?? null}
        history={history}
      />

      {/* BTC 长期均线专项卡片 */}
      <Card title="BTC 长期均线" icon="📐" accent={COLORS.purple}>
        <div style={{ fontSize: 12, color: COLORS.muted, lineHeight: 1.8 }}>
          {has(wma200Price) || has(ma120Price) || has(ma200Price) || has(ma365Price) || has(ema300WeekPrice) ? (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: 12, marginBottom: 12 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 11, color: COLORS.muted }}>200WMA 价格</div>
                  <div style={{ fontSize: 20, fontWeight: 800, color: COLORS.text }}>
                    {has(wma200Price) ? `$${wma200Price.toLocaleString()}` : "N/A"}
                  </div>
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 11, color: COLORS.muted }}>300 周 EMA 价格</div>
                  <div style={{ fontSize: 20, fontWeight: 800, color: COLORS.text }}>
                    {has(ema300WeekPrice) ? `$${ema300WeekPrice.toLocaleString()}` : "N/A"}
                  </div>
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 11, color: COLORS.muted }}>120MA 价格</div>
                  <div style={{ fontSize: 20, fontWeight: 800, color: COLORS.text }}>
                    {has(ma120Price) ? `$${ma120Price.toLocaleString()}` : "N/A"}
                  </div>
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 11, color: COLORS.muted }}>200MA 价格</div>
                  <div style={{ fontSize: 20, fontWeight: 800, color: COLORS.text }}>
                    {has(ma200Price) ? `$${ma200Price.toLocaleString()}` : "N/A"}
                  </div>
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 11, color: COLORS.muted }}>365MA 价格</div>
                  <div style={{ fontSize: 20, fontWeight: 800, color: COLORS.text }}>
                    {has(ma365Price) ? `$${ma365Price.toLocaleString()}` : "N/A"}
                  </div>
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 11, color: COLORS.muted }}>当前价格/200WMA</div>
                  <div style={{ fontSize: 20, fontWeight: 800, color: wma200Color }}>
                    {has(wma200) ? `${wma200.toFixed(2)}x` : "N/A"}
                  </div>
                </div>
              </div>
              {has(wma200) && (
                <>
                  {/* 刻度条 */}
                  <div style={{ position: "relative", height: 32, background: COLORS.dimBg, borderRadius: 6, overflow: "hidden", marginBottom: 4 }}>
                    {/* 渐变背景：绿→灰→黄→红 */}
                    <div style={{ position: "absolute", inset: 0, background: `linear-gradient(to right, ${COLORS.green}44, ${COLORS.muted}22 30%, ${COLORS.yellow}44 60%, ${COLORS.red}44)`, borderRadius: 6 }} />
                    {/* 关键刻度线 */}
                    {[
                      { pos: 1.0 / 4.0, label: "1.0" },
                      { pos: 2.0 / 4.0, label: "2.0" },
                      { pos: 3.5 / 4.0, label: "3.5" },
                    ].map((m) => (
                      <div key={m.label} style={{ position: "absolute", left: `${m.pos * 100}%`, top: 0, bottom: 0, width: 1, background: `${COLORS.muted}66` }}>
                        <span style={{ position: "absolute", top: -14, left: -8, fontSize: 9, color: COLORS.muted }}>{m.label}</span>
                      </div>
                    ))}
                    {/* 当前位置指针 */}
                    <div style={{
                      position: "absolute",
                      left: `${Math.min(Math.max(wma200 / 4.0, 0), 1) * 100}%`,
                      top: 4, bottom: 4,
                      width: 4, borderRadius: 2,
                      background: wma200Color,
                      transform: "translateX(-2px)",
                      boxShadow: `0 0 6px ${wma200Color}`,
                    }} />
                  </div>
                  <div style={{ fontSize: 11, color: wma200Color, fontWeight: 600, textAlign: "center" }}>
                    {wma200Signal}
                  </div>
                </>
              )}
            </>
          ) : (
            <div style={{ textAlign: "center", padding: 12, color: COLORS.muted }}>数据暂不可用</div>
          )}
          <div style={{ marginTop: 10, fontSize: 11, color: COLORS.muted, borderTop: `1px solid ${COLORS.cardBorder}`, paddingTop: 8 }}>
            120MA 用于指导技术仓：120MA 以上持有技术仓，120MA 以下卖出技术仓。200MA 和 365MA 分别是 200 日和 365 日简单均线，都是长期牛熊趋势的参考基准。200WMA 是周期估值锚；300 周 EMA 用于观察 BTC 的长期潜在支撑。
          </div>
        </div>
      </Card>

      <Card title="综合抄底/逃顶评级" icon="🚦" accent={COLORS.orange}>
        <div style={{ textAlign: "center", margin: "8px 0" }}>
          <div style={{ fontSize: 28, fontWeight: 900, color: scoreColor }}>
            {rating ? (totalScore <= 30 ? "🟢 " : totalScore <= 55 ? "🟡 " : "🔴 ") : "⚪ "}{scoreLabel}
          </div>
          <div style={{ fontSize: 22, fontWeight: 800, color: scoreColor }}>{rating ? `${totalScore} / 100` : "N/A"}</div>
          <div style={{ fontSize: 11, color: COLORS.muted, marginTop: 4 }}>
            加权综合评分（0=抄底, 100=逃顶） · 有效权重 {resultRating?.coverage ?? 0}%
          </div>
          {rating && (
            <div style={{ display: "flex", justifyContent: "center", gap: 16, marginTop: 8, fontSize: 11 }}>
              <span style={{ color: COLORS.accent }}>每日: {rating.dailyScore?.toFixed(1)} / 32</span>
              <span style={{ color: COLORS.purple }}>每周: {rating.weeklyScore?.toFixed(1)} / 68</span>
            </div>
          )}
          <div style={{ fontSize: 12, color: COLORS.muted, marginTop: 4 }}>
            {triggeredCount > 0 && <span style={{ color: COLORS.green }}>({triggeredCount}个底部信号) </span>}
            {topCount > 0 && <span style={{ color: COLORS.red }}>({topCount}个顶部信号)</span>}
          </div>
          {rating && (
            <div style={{ marginTop: 8, padding: "8px 12px", background: COLORS.dimBg, borderRadius: 8, fontSize: 12, color: scoreColor, fontWeight: 600 }}>
              {rating.suggestion}
            </div>
          )}
        </div>

        {/* 评分刻度条 */}
        {rating && (
          <div style={{ position: "relative", height: 28, background: COLORS.dimBg, borderRadius: 6, overflow: "hidden", margin: "12px 0 4px" }}>
            <div style={{ position: "absolute", inset: 0, background: `linear-gradient(to right, ${COLORS.green}66, ${COLORS.yellow}44 50%, ${COLORS.red}66)`, borderRadius: 6 }} />
            {[20, 40, 60, 80].map((tick) => (
              <div key={tick} style={{ position: "absolute", left: `${tick}%`, top: 0, bottom: 0, width: 1, background: `${COLORS.muted}44` }}>
                <span style={{ position: "absolute", top: -12, left: -6, fontSize: 8, color: COLORS.muted }}>{tick}</span>
              </div>
            ))}
            <div style={{
              position: "absolute",
              left: `${Math.min(Math.max(totalScore, 0), 100)}%`,
              top: 3, bottom: 3,
              width: 6, borderRadius: 3,
              background: scoreColor,
              transform: "translateX(-3px)",
              boxShadow: `0 0 8px ${scoreColor}`,
            }} />
          </div>
        )}

        {/* AI 分析 */}
        {analysis?.cryptoAnalysis ? (
          <div style={{ background: COLORS.dimBg, borderRadius: 8, padding: 14, marginTop: 12, fontSize: 12, color: COLORS.muted, lineHeight: 1.8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
              <Badge color={COLORS.purple}>AI 分析</Badge>
            </div>
            <div style={{ whiteSpace: "pre-wrap" }}>{analysis.cryptoAnalysis}</div>
          </div>
        ) : (
          <div style={{ background: COLORS.dimBg, borderRadius: 8, padding: 14, marginTop: 12, fontSize: 12, color: COLORS.muted, lineHeight: 1.8 }}>
            <div style={{ fontWeight: 700, color: COLORS.text, marginBottom: 6 }}>🎯 建仓参考：</div>
            <div>• 建议分批入场，避免一次性抄底</div>
            <div>• 关注STH-SOPR跌破0.95（短期持有者亏损卖出信号）</div>
            <div>• LTH-SOPR跌破1.0为底部区域，跌破0.95为历史级底部</div>
            <div>• 200WMA倍数接近1.0时为长期最佳买入区间</div>
            <div style={{ marginTop: 8, color: COLORS.yellow }}>
              ⚠️ 多个维度同时触发底部信号时，信号更可靠。耐心等待多维共振！
            </div>
          </div>
        )}
      </Card>

      <Card title="历史参考" icon="📈" accent={COLORS.purple}>
        <div style={{ fontSize: 12, color: COLORS.muted, lineHeight: 1.8 }}>
          <div>恐慌指数触及极端低位的历史记录：</div>
          <div>• <strong style={{ color: COLORS.green }}>2022年6月</strong>：BTC $17.5K → 此后6个月底部形成 → 2023年反弹至$45K (+157%)</div>
          <div>• <strong style={{ color: COLORS.green }}>2018年12月</strong>：BTC $3.2K → 此后筑底3个月 → 2019年反弹至$14K (+337%)</div>
          <div>• <strong style={{ color: COLORS.yellow }}>当前</strong>：恐慌贪婪={fearGreed}，BTC {btc ? `$${formatPrice(btc.price, true)}` : "加载中"}</div>
          <div style={{ marginTop: 8, color: COLORS.purple, fontWeight: 600 }}>
            历史规律：极度恐慌是中长期（3-12月）优秀买点，但不代表立即反弹。底部形成需要时间。
          </div>
        </div>
      </Card>
    </>
  );
}

// ========== 持仓标签页 ==========
function PortfolioTab({ data }: { data?: MarketDataResponse }) {
  return (
    <>
      {/* 美股持仓 */}
      <Card title="📈 股票与基金持仓追踪" icon="" accent={COLORS.accent}>
        {data?.stocks && Object.keys(data.stocks).length > 0 ? (
          Object.entries(data.stocks).map(([ticker, stock]) => {
            const meta = STOCK_META[ticker] || { name: ticker, note: "" };
            const state = getMarketStateLabel(stock.marketState);
            return (
              <div
                key={ticker}
                style={{
                  display: "flex",
                  alignItems: "center",
                  padding: "10px 0",
                  borderBottom: `1px solid ${COLORS.cardBorder}22`,
                  gap: 10,
                }}
              >
                <div style={{ minWidth: 56 }}>
                  <div style={{ fontWeight: 800, color: COLORS.text, fontSize: 14 }}>{ticker}</div>
                  <div style={{ fontSize: 10, color: COLORS.muted }}>{meta.name}</div>
                </div>
                <div style={{ minWidth: 70, textAlign: "right" }}>
                  <div style={{ fontWeight: 700, fontSize: 14, color: COLORS.text }}>{stock.currency === "HKD" ? "HK$" : "$"}{formatPrice(stock.price)}</div>
                  <div style={{ fontSize: 11, color: getChangeColor(stock.changePercent), fontWeight: 600 }}>{formatChange(stock.changePercent)}</div>
                </div>
                <div style={{ fontSize: 11, color: COLORS.muted, flex: 1 }}>
                  <Badge color={state.color}>{state.text}</Badge>
                  <span style={{ marginLeft: 6 }}>{meta.note}</span>
                </div>
              </div>
            );
          })
        ) : (
          <p style={{ color: COLORS.muted }}>暂无股票与基金数据</p>
        )}
      </Card>

      {/* 加密持仓 */}
      <Card title="₿ 加密持仓追踪" icon="" accent={COLORS.orange}>
        {data?.crypto && Object.keys(data.crypto).length > 0 ? (
          Object.entries(data.crypto).map(([ticker, coin]) => {
            const meta = CRYPTO_META[ticker] || { name: ticker, note: "" };
            return (
              <div
                key={ticker}
                style={{
                  display: "flex",
                  alignItems: "center",
                  padding: "10px 0",
                  borderBottom: `1px solid ${COLORS.cardBorder}22`,
                  gap: 10,
                }}
              >
                <div style={{ minWidth: 56 }}>
                  <div style={{ fontWeight: 800, color: COLORS.text, fontSize: 14 }}>{ticker}</div>
                  <div style={{ fontSize: 10, color: COLORS.muted }}>{meta.name}</div>
                </div>
                <div style={{ minWidth: 80, textAlign: "right" }}>
                  <div style={{ fontWeight: 700, fontSize: 14, color: COLORS.text }}>${formatPrice(coin.price, true)}</div>
                  <div style={{ fontSize: 11, color: getChangeColor(coin.change24h), fontWeight: 600 }}>{formatChange(coin.change24h)}</div>
                </div>
                <div style={{ fontSize: 11, color: COLORS.muted, flex: 1 }}>{meta.note}</div>
              </div>
            );
          })
        ) : (
          <p style={{ color: COLORS.muted }}>暂无加密货币数据</p>
        )}
      </Card>

      {/* 指数与商品 */}
      <Card title="📊 指数与避险资产" icon="" accent={COLORS.gold}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          {data?.indices?.sp500 && (
            <div style={{ background: COLORS.dimBg, borderRadius: 8, padding: 14, textAlign: "center" }}>
              <div style={{ fontSize: 10, color: COLORS.muted }}>S&P 500</div>
              <div style={{ fontSize: 22, fontWeight: 900, color: getChangeColor(data.indices.sp500.changePercent) }}>
                {formatPrice(data.indices.sp500.price)}
              </div>
              <div style={{ fontSize: 11, color: getChangeColor(data.indices.sp500.changePercent), fontWeight: 600 }}>
                {formatChange(data.indices.sp500.changePercent)}
              </div>
            </div>
          )}
          {data?.indices?.vix && (
            <div style={{ background: COLORS.dimBg, borderRadius: 8, padding: 14, textAlign: "center" }}>
              <div style={{ fontSize: 10, color: COLORS.muted }}>VIX 恐慌指数</div>
              <div style={{ fontSize: 22, fontWeight: 900, color: data.indices.vix.price > 20 ? COLORS.red : COLORS.green }}>
                {formatPrice(data.indices.vix.price)}
              </div>
              <div style={{ fontSize: 11, color: getChangeColor(data.indices.vix.changePercent), fontWeight: 600 }}>
                {formatChange(data.indices.vix.changePercent)}
              </div>
            </div>
          )}
          {data?.indices?.gold && (
            <div style={{ background: COLORS.dimBg, borderRadius: 8, padding: 14, textAlign: "center" }}>
              <div style={{ fontSize: 10, color: COLORS.muted }}>黄金 (XAUT)</div>
              <div style={{ fontSize: 22, fontWeight: 900, color: COLORS.gold }}>
                ${formatPrice(data.indices.gold.price)}
              </div>
              <div style={{ fontSize: 11, color: getChangeColor(data.indices.gold.changePercent), fontWeight: 600 }}>
                {formatChange(data.indices.gold.changePercent)}
              </div>
            </div>
          )}
          {data?.indices?.crudeOil && (
            <div style={{ background: COLORS.dimBg, borderRadius: 8, padding: 14, textAlign: "center" }}>
              <div style={{ fontSize: 10, color: COLORS.muted }}>原油 (CL=F)</div>
              <div style={{ fontSize: 22, fontWeight: 900, color: COLORS.text }}>
                ${formatPrice(data.indices.crudeOil.price)}
              </div>
              <div style={{ fontSize: 11, color: getChangeColor(data.indices.crudeOil.changePercent), fontWeight: 600 }}>
                {formatChange(data.indices.crudeOil.changePercent)}
              </div>
            </div>
          )}
          {data?.indices?.dxy && (
            <div style={{ background: COLORS.dimBg, borderRadius: 8, padding: 14, textAlign: "center" }}>
              <div style={{ fontSize: 10, color: COLORS.muted }}>美元指数 (DXY)</div>
              <div style={{ fontSize: 22, fontWeight: 900, color: COLORS.text }}>
                {formatPrice(data.indices.dxy.price)}
              </div>
              <div style={{ fontSize: 11, color: getChangeColor(data.indices.dxy.changePercent), fontWeight: 600 }}>
                {formatChange(data.indices.dxy.changePercent)}
              </div>
            </div>
          )}
        </div>
        {data?.sentiment && (
          <div style={{ background: COLORS.dimBg, borderRadius: 8, padding: 14, marginTop: 12, textAlign: "center" }}>
            <div style={{ fontSize: 10, color: COLORS.muted }}>加密恐慌贪婪指数</div>
            <div style={{ fontSize: 22, fontWeight: 900, color: getFearGreedColor(data.sentiment.cryptoFearGreed) }}>
              {data.sentiment.cryptoFearGreed}
              {data.sentiment.cryptoFearGreedChange !== null && data.sentiment.cryptoFearGreedChange !== undefined && (
                <span style={{ fontSize: 13, marginLeft: 6, color: data.sentiment.cryptoFearGreedChange > 0 ? COLORS.green : data.sentiment.cryptoFearGreedChange < 0 ? COLORS.red : COLORS.muted }}>
                  {data.sentiment.cryptoFearGreedChange > 0 ? "+" : ""}{data.sentiment.cryptoFearGreedChange}
                </span>
              )}
            </div>
            <div style={{ fontSize: 11, color: getFearGreedColor(data.sentiment.cryptoFearGreed), fontWeight: 600 }}>
              {data.sentiment.cryptoFearGreedLabel}
            </div>
            {data.sentiment.cryptoFearGreedPrev !== null && data.sentiment.cryptoFearGreedPrev !== undefined && (
              <div style={{ fontSize: 10, color: COLORS.muted, marginTop: 2 }}>
                昨日: {data.sentiment.cryptoFearGreedPrev}
              </div>
            )}
          </div>
        )}
      </Card>
    </>
  );
}

// ========== 新闻标签页 ==========
function NewsTab({ analysis }: { analysis?: AIAnalysis | null }) {
  const newsItems: NewsItem[] = analysis?.topNews ?? [];
  const hasNews = newsItems.length > 0;

  function getTagColor(tag: string): string {
    if (tag.includes("宏观")) return COLORS.accent;
    if (tag.includes("加密")) return COLORS.orange;
    if (tag.includes("财报")) return COLORS.yellow;
    if (tag.includes("政策") || tag.includes("地缘")) return COLORS.red;
    if (tag.includes("避险")) return COLORS.gold;
    if (tag.includes("科技")) return COLORS.green;
    return COLORS.purple;
  }

  return (
    <Card title="📰 今日必看 10 条新闻" icon="" accent={COLORS.purple}>
      {/* AI 操作建议摘要 */}
      {analysis?.actionSuggestions && (
        <div style={{ marginBottom: 16, padding: 12, background: COLORS.dimBg, borderRadius: 8, border: `1px solid ${COLORS.purple}30` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
            <Badge color={COLORS.purple}>AI 每日摘要</Badge>
            {analysis.generatedAt && (
              <span style={{ fontSize: 11, color: "#64748b" }}>{formatTimestamp(analysis.generatedAt)}</span>
            )}
          </div>
          <div style={{ fontSize: 12, color: COLORS.muted, lineHeight: 1.8, whiteSpace: "pre-wrap" }}>
            {analysis.actionSuggestions}
          </div>
        </div>
      )}

      {hasNews ? (
        newsItems.map((n, i) => (
          <div
            key={i}
            style={{
              padding: "12px 0",
              borderBottom: i < newsItems.length - 1 ? `1px solid ${COLORS.cardBorder}22` : "none",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
              <Badge color={getTagColor(n.tag)}>{n.tag}</Badge>
              <a
                href={n.url}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  fontWeight: 700,
                  fontSize: 13,
                  color: COLORS.text,
                  textDecoration: "none",
                  borderBottom: `1px dashed ${COLORS.muted}44`,
                }}
              >
                {n.title}
              </a>
              <span style={{ fontSize: 10, color: "#64748b", marginLeft: "auto", whiteSpace: "nowrap" }}>
                {n.source}
              </span>
            </div>
            <div style={{ fontSize: 12, color: COLORS.muted, marginBottom: 4 }}>{n.summary}</div>
            {n.action && (
              <div style={{ fontSize: 12, color: COLORS.green, fontWeight: 600 }}>
                👉 {n.action}
              </div>
            )}
          </div>
        ))
      ) : (
        <div style={{ padding: 16, textAlign: "center", color: COLORS.muted, fontSize: 13 }}>
          <div style={{ marginBottom: 8 }}>新闻数据尚未生成</div>
          <div style={{ fontSize: 11, color: "#64748b" }}>
            等待每日定时任务运行后，此处将显示 AI 精选的今日必看新闻。
          </div>
        </div>
      )}
    </Card>
  );
}
