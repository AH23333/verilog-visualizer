/**
 * 批次写面**中途失败**时那句"已经落了哪几颗"的唯一主人（R291）。
 *
 * 为什么此刻要有这颗文件（三条现读，⛔ 一条推的）：
 *  ① `host.copyToSandbox`／`host.importLegacyData` 是**一批**落盘（主电路＋N 个子部件、旧档整批）。
 *    两壳都先把整批验完再动盘（R233 那半颗已修），但**写**那一圈仍然是一颗一颗走：第 3 颗撞上盘满／
 *    只读／被占用，前两颗已经留在用户的工程里，而回抛的那句只有「写入沙盒失败: {os 错}」——
 *    用户视角是"这一发没成"，于是再按一次，`unique_name` 给同一批配上 `(2)` 后缀＝多出一套重名副本。
 *  ② 这句事实两壳各写一遍＝同一件事两张脸（与 `renderRollback`／`GRANTS_FAIL_OPEN_TAIL`／
 *    `approvalFacts` 同一族病）。成对判据＝`shared/partialWriteFixtures.json`：TS 侧
 *    `tests/unit/partialWrite.test.ts`，桌面侧 `src-tauri/src/partial_write.rs` 那颗同名臂。
 *  ③ **顺序是要设计的**：屏幕上那句由 `CanvasApp` 截到 80 颗字（`.slice(0, 80)`），把"已落成几颗"
 *    放在句尾＝最要紧的那半颗恰好被切掉。所以 `withPartialWrite` 把事实放**句首**，原因放句尾。
 */

/** 一批写面的下落：`requested`＝这一发要求落几颗，`landed`＝**已经真落盘**的名字（按落盘顺序）。 */
export interface VVPartialWriteFacts {
  requested: number;
  landed: string[];
}

/** 句子里最多点名几颗（帽是产品裁量：够认路，又⛔ 把整条 toast 撑爆）。 */
export const PARTIAL_NAME_CAP = 3;

/**
 * 那颗批次的**唯一渲染**。一颗都没落＝交回空串（⛔ 造一句"已落成 0/N"——那等于谎称有过下落）。
 * `requested < landed.length` 时把分母抬到实数：「已落成 2/1 颗」这种句子只会让人怀疑工具坏了。
 */
export function renderPartialWrite(f: VVPartialWriteFacts): string {
  const landed = Array.isArray(f.landed) ? f.landed : [];
  if (landed.length === 0) return '';
  const requested = Math.max(f.requested, landed.length);
  const shown = landed.slice(0, PARTIAL_NAME_CAP).join('、');
  const more = landed.length > PARTIAL_NAME_CAP ? `…（共 ${landed.length} 颗）` : '';
  return `已落成 ${landed.length}/${requested} 颗：${shown}${more}——这几颗真在盘上，再按一次会多出重名副本`;
}

/** 把那句事实接到失败原因**前面**（顺序即判据，见文件头 ③）。空事实＝原样交回原因。 */
export function withPartialWrite(baseReason: string, f: VVPartialWriteFacts): string {
  const p = renderPartialWrite(f);
  return p ? `${p}｜${baseReason}` : baseReason;
}
