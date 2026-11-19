/**
 * F17（15 号档甲·幂等）：审批结算账——旧形只在内存（approvalClient 模块级 Set）：长会话
 * >400 审批早期 id 被帽逐出、webview 刷新/重载整账蒸发，而桥侧对「答了但回执没送达」那族
 * （PENDING 还在，≤540s 窗内按拍重发同一颗 approvalId）重发的 approval 事件重挂**已答过的
 * 活卡**——点了 NOT_FOUND 被 swallow，人以为又批了一枪。修＝localStorage 落账（threadStore
 * 同款纪律：坏档当没有、写失败不炸主流程）。
 *
 * 带结算时戳＋TTL：账只活在桥 540s 重投窗的宽裕上界（30min）内——过期段留着只会压死撞号的
 * 合法新卡。id ⛔ 全局 uuid 形：桥侧 audit::trace_id＝毫秒时戳 xor 进程内计数折 32 位（进程内
 * 唯一、跨会话撞号面虽小但真实）；opencode 臂 server 发号同理——所以持久段必须 TTL 短命，
 * ⛔ 无界持久（计数发号形状的碰撞风险在档已判）。
 *
 * 帽照旧 400（旧形语义照搬，最老先出——Map 保插入序）：in-session 逐出后桥还能重投需要 540s
 * 内 >400 颗人点过的审批＝不现实弹幕，注记不设防；两 dock 的鬼卡闸（isSettled）与结算记账
 * （markSettled，settle.ok／settle.fail 两臂都记——失败脸那族恰是桥侧还会重投的那族）。
 */
const SETTLED_KEY = 'vv-ai-approval-settled';

/** 结算账 TTL：桥侧 APPROVAL_TIMEOUT（540s）的宽裕上界——重投窗外重发的 id 不存在，过期即弃。 */
export const SETTLED_TTL_MS = 30 * 60 * 1000;
/** 帽（旧形语义照搬）：最老先出（Map 保插入序）。 */
export const SETTLED_IDS_CAP = 400;

/** cardId → 结算时戳（桥臂＝approvalId 本串；opencode 臂＝'oc-'+permissionId）。 */
const settledAt = new Map<string, number>();

// hydrate（模块加载即读一次——生产＝webview boot 时；测试＝vi.resetModules 后重 import 携新桩）：
// 坏档/缺席/形状不对＝当没有（⛔ 半信半疑地用）；条目逐个验形（[cardId, 时戳] 元组）且
// TTL 内才收。
try {
  const raw = globalThis.localStorage?.getItem(SETTLED_KEY) ?? null;
  if (raw !== null) {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const now = Date.now();
      for (const entry of parsed) {
        if (Array.isArray(entry) && entry.length === 2 && typeof entry[0] === 'string' && typeof entry[1] === 'number' && now - entry[1] < SETTLED_TTL_MS) {
          settledAt.set(entry[0], entry[1]);
        }
      }
    }
  }
} catch { /* 坏档当没有 */ }

/** 已结算判（两 dock 的鬼卡闸——已结算的案重发 ⛔ 再出还能点的卡）。 */
export function isSettled(id: string): boolean {
  return settledAt.has(id);
}

/** 记账＋落盘（写穿：markSettled 那拍账即持久——下一拍重载也不丢）。 */
export function markSettled(id: string): void {
  settledAt.set(id, Date.now());
  if (settledAt.size > SETTLED_IDS_CAP) {
    const oldest = settledAt.keys().next().value;
    if (typeof oldest === 'string') settledAt.delete(oldest);
  }
  try {
    const tail = Array.from(settledAt.entries()).slice(-SETTLED_IDS_CAP);
    if (tail.length >= 0) globalThis.localStorage?.setItem(SETTLED_KEY, JSON.stringify(tail));
  } catch { /* 配额满/存储被拒＝内存账照旧，持久段停在旧账（重载后丢——注记不炸主流程） */ }
}
