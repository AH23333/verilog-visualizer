/**
 * R423／#202 后半：外部改动冲突检测的**判据层**（盘点「最容易炸」第 2 条的正主修复）。
 *
 * 病灶：watcher 收到 fsChanged 后壳只刷新侧栏清单，已打开的源码格不碰——git checkout／另一颗
 * 编辑器／外部脚本改了盘上文件后，用户点 Ctrl+S 会把**旧缓冲整体盖回去**，外部改动无声丢失。
 *
 * 为什么判据是**内容指纹**而不是 mtime+size：宿主读 RPC 只回 `{name, content}`（bridgeReadSource／
 * bridgeReadAnyText，src/lib/host/desktop.ts），⛔ stat/mtime 通道——要 mtime 就得动 src-tauri
 * （本刀文件域⛔）。内容指纹顺带免疫两桩已知坑：同秒 mtime 精度（别处踩过）＋自家写盘触发的
 * watcher 回环（写成功后基线指纹=刚写的内容，盘上再读回来必相等＝none，不问）。
 * 指纹＝长度 + FNV-1a 32bit 十六进制：长度进串让「同 hash 不同长」的碰撞也露馅；对 UTF-16
 * code unit 遍历（JS 字符串的天然单位，⛔ TextEncoder 再编码一层＝白多一趟分配）。
 *
 * 分工：这颗文件只有**纯逻辑 + window 总线**（⛔ React/DOM 依赖，node 单测直跑）。
 * 消费端住 IdeShell.tsx 的 SourcePanel：watch 拍（onFsTick 订阅→逐个对账）、保存前对账、
 * 手动重载（editor.reload 命令→requestSourceReload 的 ack 总线，ideBus canvasCmd R422 同形——
 * 没人接＝调用方 showNotice，⛔ 无声失败）。
 *
 * ⚠ 三选一用 showPick（⛔ showConfirm）：quickInput 的 showConfirm 是 Promise<boolean> 两颗钮，
 *   装不下「保留我的版本／丢弃我的改动并重新加载／取消」三档；showPick 同服务、键盘全流程、
 *   ESC/遮罩＝undefined＝取消，语义正好。
 */
import { t } from '../i18n';
import type { PickBoxOptions, QuickPickItem } from './quickInput/quickInputService';

// ── 批次④：读腿炸的三态判定（文件被删／换成目录／变二进制）──────────────
//
// 判据来源＝宿主回包的 OS 错误尾注：Rust std 的 io::Error Display 恒带 `(os error N)`，
// 与系统语言无关（中文 Windows 上消息本体会本地化，编号不会）——所以尺咬编号不咬句子。
//   os error 2/3＝路径被删/改名（Unix/Windows 两种编号）；os error 5＝拒绝访问（Windows 读目录的形）；
//   os error 21＝Is a directory（Unix 读目录的形）；`stream did not contain valid UTF-8`＝
//   std 自产（域内 .v 变二进制）；宿主自家「是二进制文件」句（readAnyText NUL 探针拒单）与
//   `[API_TOO_LARGE]`/超帽＝自家产、本地化免疫。⚠ 21 含 "os error 2" 前缀——\b 定界防串咬。

export type DiskErrorKind = 'deleted' | 'directory' | 'binary' | 'tooLarge' | 'unknown';

export function classifyDiskError(whyText: string): DiskErrorKind {
  if (whyText.includes('是二进制文件') || whyText.includes('valid UTF-8')) return 'binary';
  if (whyText.includes('[API_TOO_LARGE]') || whyText.includes('超帽')) return 'tooLarge';
  if (/\bos error 5\b/.test(whyText) || /\bos error 21\b/.test(whyText)) return 'directory';
  if (/\bos error (2|3)\b/.test(whyText)) return 'deleted';
  return 'unknown';
}

/** 三态各给一句「编辑器里那份还在＋保存会发生什么」的实话（⛔ 拿 OS 原文糊用户）；
 *  判不出（unknown/tooLarge）＝沿用旧通用句＋原始报错附后（诚实腿不裁）。 */
export function diskGoneMessage(kind: DiskErrorKind, whyText: string): string {
  switch (kind) {
    case 'deleted':
      return t('这份文件在盘上已经没有了（被删或改名）——编辑器里那份还在，保存会把它重新建出来。');
    case 'directory':
      return t('这个路径现在是目录、不是文件——编辑器里那份还在，保存会失败。');
    case 'binary':
      return t('这份现在是二进制文件，文本读不回来——编辑器里那份还在；保存会用文本盖掉它。');
    default:
      return t('盘上这份文件读不出来了（可能已被删除或替换）：') + whyText;
  }
}

// ── 内容指纹 ─────────────────────────────────────────────────────────────

/** FNV-1a 32bit（offset basis 2166136261、prime 16777619；Math.imul 保 32bit 回绕）。 */
function fnv1a32(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** 内容指纹串＝长度 + ':' + FNV-1a 十六进制。对账只比串（⛔ 全量字符串相等——大文件每拍比一遍白烧）。 */
export function fingerprint(text: string): string {
  return `${text.length}:${fnv1a32(text).toString(16)}`;
}

// ── 判定：这格要不要动 ───────────────────────────────────────────────────

/** watch 拍对账后的三分：none＝盘上还是我认识的那份；reload＝干净缓冲直接重读；ask＝脏缓冲摆三选一。 */
export type ExternalAction = 'none' | 'reload' | 'ask';

export function decideExternalAction(s: { dirty: boolean; same: boolean }): ExternalAction {
  if (s.same) return 'none';
  return s.dirty ? 'ask' : 'reload';
}

/** 抖动闸：宿主合并窗 ~400ms＋webview 侧防抖后仍可能连发——窗内重复拍直接不吃（lastRunAt 初值 0＝首拍恒真）。 */
export function shouldRunCheck(now: number, lastRunAt: number, windowMs = 400): boolean {
  return now - lastRunAt >= windowMs;
}

// ── 三选一：语境 × 选择 → 动作 ───────────────────────────────────────────

/** 摆框的三种语境：watch＝后台对账撞见；save＝落盘前对账撞见；manual＝editor.reload 命令。 */
export type ConflictContext = 'watch' | 'save' | 'manual';
/** 三选一的三档（showPick 命中项 id；ESC/遮罩＝undefined＝取消档）。 */
export type ConflictChoice = 'keep' | 'discard' | 'cancel';

/** 结算出的动作（消费端按这颗分派：⛔ 把 if 链散进 React 组件里测不到）。 */
export type ConflictOutcome =
  | 'acknowledge'        // watch×keep：记下「已知晓盘上这份」，基线指纹对齐盘上，后续保存不再问
  | 'reload'             // watch/manual×discard：丢缓冲重读盘上
  | 'noop'               // 取消/watch×keep(manual)：什么都不动（下次再问）
  | 'overwrite-save'     // save×keep：明知有外部改动仍覆盖写（用户显式选的，不是静默盖）
  | 'reload-abort-save'  // save×discard：这次不写，改为重读盘上（⛔ 又写一遍旧缓冲）
  | 'abort-save';        // save×取消：保存中止（缓冲不动，⛔ 静默覆盖）

export function resolveConflictChoice(choice: ConflictChoice | undefined, ctx: ConflictContext): ConflictOutcome {
  if (ctx === 'save') {
    if (choice === 'keep') return 'overwrite-save';
    if (choice === 'discard') return 'reload-abort-save';
    return 'abort-save';
  }
  if (ctx === 'watch') {
    if (choice === 'keep') return 'acknowledge';
    if (choice === 'discard') return 'reload';
    return 'noop';
  }
  // manual：keep＝「我就是要看编辑器里这份」；取消＝不动。
  if (choice === 'discard') return 'reload';
  return 'noop';
}

/** 三选一的摆框文案（title 点名文件名＋「盘上已被外部修改」——⛔ 无名的通用告警框）。 */
export function conflictPickOptions(name: string, ctx: ConflictContext): PickBoxOptions<QuickPickItem> {
  const keepDesc = ctx === 'save' ? t('直接保存（覆盖盘上外部改动）') : t('不重载；盘上那份保持原样');
  return {
    title: t('{name} 在盘上已被外部修改', { name }),
    items: [
      { id: 'keep', label: t('保留我的版本'), description: keepDesc },
      { id: 'discard', label: t('丢弃我的改动并重新加载'), description: t('编辑器里未保存的改动会丢失') },
      { id: 'cancel', label: t('取消'), description: t('下次改动还会再问') },
    ],
  };
}

// ── 总线（IdeShell 壳主 ↔ 各 SourcePanel）──────────────────────────────

/** watch 拍广播（壳主收到 fsChanged 喊一声，每格源码自己读盘对账——推送不带路径，逐个问）。 */
export const FS_TICK_EVENT = 'vv-fs-tick';
export function notifyFsTick(): void {
  window.dispatchEvent(new CustomEvent(FS_TICK_EVENT));
}
export function onFsTick(cb: () => void): () => void {
  window.addEventListener(FS_TICK_EVENT, cb);
  return () => window.removeEventListener(FS_TICK_EVENT, cb);
}

/** 手动重载请求（editor.reload 命令→活动源码格）。R422 canvasCmd ack 同形：CustomEvent 同步派发，
 *  接住的格当场 ack()——没人接（活动格不是源码格/没开格）返回 false，调用方给明确反馈⛔ 无声失败。 */
export const SOURCE_RELOAD_EVENT = 'vv-source-reload';
export function requestSourceReload(): boolean {
  let acked = false;
  window.dispatchEvent(new CustomEvent(SOURCE_RELOAD_EVENT, { detail: { ack: () => { acked = true; } } }));
  return acked;
}
export function onSourceReload(h: (ack: () => void) => void): () => void {
  const fn = (ev: Event): void => {
    const d = (ev as CustomEvent).detail as { ack?: () => void } | undefined;
    h(() => d?.ack?.());
  };
  window.addEventListener(SOURCE_RELOAD_EVENT, fn);
  return () => window.removeEventListener(SOURCE_RELOAD_EVENT, fn);
}
