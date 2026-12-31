import type { BTCMetrics } from "./types";

// 页面可显示旧值，但早报与历史库不能将它当作当天的观测值。
export function freshMetrics(metrics: BTCMetrics): BTCMetrics {
  if (!metrics?.stale) return metrics;
  const result = { ...metrics };
  for (const key of Object.keys(metrics.stale)) {
    if (Object.prototype.hasOwnProperty.call(metrics, key)) {
      Object.assign(result, { [key]: null });
    }
  }
  if (metrics.stale.longShortRatio) result.longShortHistory = [];
  if (metrics.stale.etfFlowUsd) result.etfFlowDays = [];
  return result;
}
