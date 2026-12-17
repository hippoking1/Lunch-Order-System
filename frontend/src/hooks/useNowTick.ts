import { useEffect, useState } from 'react';

/**
 * 輕量計時 Hook：僅於 enabled === true 時啟動定時器更新當前時間戳，
 * 讓特製菜單訂餐區間的倒數與開放/截止狀態能自動切換而無需重整頁面。
 */
export function useNowTick(enabled: boolean, intervalMs: number = 15_000): number {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!enabled) return;
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [enabled, intervalMs]);

  return nowMs;
}
