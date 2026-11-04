/**
 * Agent 地基线·批②第一块：逐块 diff 审阅的**纯逻辑层**（AIPanel 的 file_edit 卡消费；
 * 本模块不碰 DOM/RPC——vitest 直测，⛔ 在这里发明第二份 diff 实现＝jsdiff 是唯一引擎）。
 *
 * 语义（用户拍板「agent 主导编辑」的事后半）：AI 的改动**已经落盘**（opencode edit/write
 * 直写），审阅＝事后裁决：
 *   · 「丢弃这块」＝把该 hunk 的"改后形状"换回"改前形状"（其余 hunk 原样保留）；
 *   · 「全部丢弃」＝整文件回退到改前文（所有 hunk 丢弃的等价——捷径：直接交回 old）；
 *   · **现文不符＝拒动**：事件之后盘上又被（人或别的进程）改过 ⇒ 逐块丢弃整组停用
 *     （⛔ 拿旧 content 盖掉更新的改动——那是"回退网"里最脏的一族假回退）。
 *
 * 数据边界：file_edit 事件的 old（改前文）/content（改后文）由 sidecar 的 diff 合成供给；
 * old 缺席（diff 对不上）＝没有审阅面（AIPanel 的内容卡分支照旧——⛔ 伪造 diff）。
 */
import { diffLines } from 'diff';

/** 语义块（VS Code diff 的一块）：连续的非共有行（removed 紧邻 added）归并成一颗。 */
export interface ReviewHunk {
  /** 该块在归并序列里的序号（UI 的 data 锚）。 */
  index: number;
  /** 改前文（这块被移除的行，可空＝纯新增块）。 */
  oldText: string;
  /** 改后文（这块被新增的行，可空＝纯删除块）。 */
  newText: string;
  /** 预览首行（块名单用——⛔ 整段糊上卡面）。 */
  headLine: string;
  kind: 'edit' | 'add' | 'del';
}

/** 归并 jsdiff 行级 hunks 为语义块：removed 紧邻 added（或反之）合成一颗 edit 块。 */
export function hunksOf(oldText: string, newText: string): ReviewHunk[] {
  const parts = diffLines(oldText, newText);
  const hunks: ReviewHunk[] = [];
  let i = 0;
  const nextIndex = () => hunks.length;
  while (i < parts.length) {
    const p = parts[i];
    if (!p.added && !p.removed) { i += 1; continue; }
    // 非共有段起点：吞并后续连续的 added/removed 段（含"先增后删"与"先删后增"两序）
    let oldBuf = '';
    let newBuf = '';
    while (i < parts.length && (parts[i].added || parts[i].removed)) {
      if (parts[i].removed) oldBuf += parts[i].value;
      if (parts[i].added) newBuf += parts[i].value;
      i += 1;
    }
    const kind = oldBuf && newBuf ? 'edit' : newBuf ? 'add' : 'del';
    const headSource = newBuf || oldBuf;
    hunks.push({
      index: nextIndex(),
      oldText: oldBuf,
      newText: newBuf,
      headLine: headSource.replace(/\n$/, '').split('\n')[0]?.slice(0, 80) ?? '',
      kind,
    });
  }
  return hunks;
}

/**
 * 丢弃一块：把 hunksOf(old, new) 里序号 target 的那块换回原形，其余块保持"改后"形状。
 * 合成路径：全文＝按归并序拼接（目标块交 oldText，其余块交 newText，共有段交原值）——
 * 与 jsdiff 的 hunk 序列逐段对齐（⛔ 按行号剪贴——diff 之后行号已漂移）。
 */
export function revertHunk(oldText: string, newText: string, targetIndex: number): string | null {
  const parts = diffLines(oldText, newText);
  const hunks = hunksOf(oldText, newText);
  if (targetIndex < 0 || targetIndex >= hunks.length) return null;
  let out = '';
  let hunkIdx = -1;
  let i = 0;
  while (i < parts.length) {
    const p = parts[i];
    if (!p.added && !p.removed) { out += p.value; i += 1; continue; }
    hunkIdx += 1;
    if (hunkIdx === targetIndex) {
      // 目标块：交回"改前"形状（removed 段原文；added 段丢掉）
      while (i < parts.length && (parts[i].added || parts[i].removed)) {
        if (parts[i].removed) out += parts[i].value;
        i += 1;
      }
    } else {
      // 其余块：保持"改后"形状（added 段原文；removed 段跳过）
      while (i < parts.length && (parts[i].added || parts[i].removed)) {
        if (parts[i].added) out += parts[i].value;
        i += 1;
      }
    }
  }
  return out;
}

/** 全部丢弃＝整文件回退到改前文（捷径：old 原文——与逐块全弃的合成结果恒等）。 */
export function revertAll(oldText: string): string {
  return oldText;
}

/** 现文校验（写回前的诚实闸）：盘上现文与事件 content 不一致 ⇒ 拒动。
 *  交**数据**（两端字节数）⛔ 拼句子——句子归卡层的 t()（#143 那族「宿主拼人话切英文不翻译」
 *  在本层的预防：纯逻辑不持 locale，DiffReviewCard 是唯一念句子的地方）。 */
export function assertLiveMatches(currentOnDisk: string, eventContent: string): { ok: true } | { ok: false; a: number; b: number } {
  if (currentOnDisk === eventContent) return { ok: true };
  return { ok: false, a: currentOnDisk.length, b: eventContent.length };
}

/** 纯新增文件（old 为空）的审阅形状：只有"全部丢弃＝删空"一条路，逐块无意义。 */
export function reviewShape(oldText: string, newText: string): 'full' | 'hunks' | 'none' {
  if (oldText === newText) return 'none';
  if (oldText === '') return 'full';
  return 'hunks';
}
