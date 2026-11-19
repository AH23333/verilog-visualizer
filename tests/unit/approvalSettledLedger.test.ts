/**
 * F17（15 号档甲·幂等）：审批结算账的持久段——鬼卡复活的回归闸。
 * 病理：旧形 settledIds 只在内存（400 帽最老先出）：长会话早期 id 逐出/webview 刷新整账蒸发，
 * 桥侧对「答了但回执没送达」那族（PENDING 还在，≤540s 窗内按拍重发同一颗 approvalId）重发的
 * approval 事件重挂**已答过的活卡**（点了 NOT_FOUND 被 swallow——人以为又批了一枪）。
 * 修：approvalSettledLedger（localStorage 落账＋时戳＋TTL 30min＞540s 桥窗＋帽 400 照旧）。
 * 钉：记账/重载复活回归/TTL 过期即弃/坏档当没有/帽逐出/写失败不炸。
 * 纯账直跑（node 无 jsdom）——ledger 只碰 globalThis.localStorage，vi.stubGlobal 桩它；
 * 「重载」＝vi.resetModules 后重 import（模块加载即 hydrate——生产同拍）。
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const KEY = 'vv-ai-approval-settled';
const TTL = 30 * 60 * 1000;
const CAP = 400;

/** 内存 localStorage 桩（getItem/setItem 真行为；可挂数抛错）。 */
class MemStorage {
  private m = new Map<string, string>();
  public failSet = false;
  getItem(k: string): string | null { return this.m.get(k) ?? null; }
  setItem(k: string, v: string): void { if (this.failSet) throw new Error('QuotaExceeded'); this.m.set(k, v); }
  dump(): string | null { return this.m.get(KEY) ?? null; }
  preset(v: string): void { this.m.set(KEY, v); }
}

/** 重载步：桩新 storage（可选带旧档）→ 模块重置 → 重 import（hydrate 读桩即「boot 后的窗」）。 */
const reload = async (preset?: (s: MemStorage) => void) => {
  const s = new MemStorage();
  preset?.(s);
  vi.stubGlobal('localStorage', s);
  vi.resetModules();
  return { ledger: await import('../../src/lib/host/approvalSettledLedger'), storage: s };
};

let storage: MemStorage;
let ledger: typeof import('../../src/lib/host/approvalSettledLedger');
beforeEach(async () => {
  ({ ledger, storage } = await reload());
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('F17：结算账持久段（settled 账——重载/逐出后桥侧重投⛔ 鬼卡）', () => {
  it('记账＋已结算判：markSettled 后 isSettled true（未记 false）', () => {
    expect(ledger.isSettled('ap-1')).toBe(false);
    ledger.markSettled('ap-1');
    expect(ledger.isSettled('ap-1')).toBe(true);
  });

  it('重载复活回归：记账→「重载」→账还在（旧形模块态整账蒸发＝鬼卡复活的正病理）', async () => {
    ledger.markSettled('ap-ghost');
    expect(storage.dump()).toContain('ap-ghost');   // 写穿：markSettled 那拍账即持久
    const next = await reload((s) => s.preset(storage.dump() ?? '[]'));   // 模拟下一拍 storage 原样带过去
    expect(next.ledger.isSettled('ap-ghost')).toBe(true);   // 重载后重发同 id ⛔ 再出还能点的卡
  });

  it('TTL：过期段不复活（重投窗外重发的 id 不存在——过期账留着只会压死撞号的合法新卡）', async () => {
    const stale = JSON.stringify([['ap-old', Date.now() - TTL - 1], ['ap-fresh', Date.now() - 1000]]);
    const next = await reload((s) => s.preset(stale));
    expect(next.ledger.isSettled('ap-old')).toBe(false);
    expect(next.ledger.isSettled('ap-fresh')).toBe(true);
  });

  it('坏档当没有：非 JSON／形状不对＝当空账（⛔ 半信半疑地用），记账照常', async () => {
    const bad = await reload((s) => s.preset('not-json'));
    expect(bad.ledger.isSettled('ap-x')).toBe(false);
    bad.ledger.markSettled('ap-x');
    expect(bad.ledger.isSettled('ap-x')).toBe(true);   // 坏档不拦新账

    const wrongShape = await reload((s) => s.preset(JSON.stringify({ ap: 1 })));
    expect(wrongShape.ledger.isSettled('ap')).toBe(false);

    const badEntry = await reload((s) => s.preset(JSON.stringify([['ap-ok', Date.now()], ['no-ts'], 'flat', [1, 2], ['dup', 'x']])));
    expect(badEntry.ledger.isSettled('ap-ok')).toBe(true);   // 好行照收
    expect(badEntry.ledger.isSettled('no-ts')).toBe(false);  // 坏行当没有
    expect(badEntry.ledger.isSettled('flat')).toBe(false);
    expect(badEntry.ledger.isSettled('dup')).toBe(false);    // 时戳不是 number＝不收
  });

  it('帽 400 照旧：第 401 颗进最老出；持久档恰 400 条（写穿截尾）', async () => {
    for (let i = 0; i < CAP + 1; i++) ledger.markSettled(`ap-${i}`);
    expect(ledger.isSettled('ap-0')).toBe(false);    // 最老被逐出
    expect(ledger.isSettled(`ap-${CAP}`)).toBe(true);
    const persisted = JSON.parse(storage.dump() ?? '[]') as Array<[string, number]>;
    expect(persisted.length).toBe(CAP);
    expect(persisted[0][0]).toBe('ap-1');            // 持久段也是逐出后的尾 400
  });

  it('写失败不炸主流程：setItem 抛（配额满/被拒）＝内存账照旧', () => {
    storage.failSet = true;
    expect(() => ledger.markSettled('ap-q')).not.toThrow();
    expect(ledger.isSettled('ap-q')).toBe(true);
  });
});
