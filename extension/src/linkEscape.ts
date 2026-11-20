/**
 * R456（MCP 审查 P0-①）：扩展壳写面的 junction/symlink 逃逸闸。
 *
 * 桌面侧 `protocol.rs::refuse_link_escape` 在 writeTextFile/createFile/createFolder/renamePath/
 * copyPath 五颗挂了 6 处真路径检测；扩展壳的 `assertSourceWriteTarget` 只有**词法**三查
 * （根外前缀 / 跳目录名 / 结构化产物黑名单），跟随工程内 junction 就能把正文写去根外。
 * `KNOWN_ISSUES` 一-3 声称「VS Code 插件侧同判据」，盘上现读不成立。
 *
 * 判据＝从工程根到目标的**每一级已存在路径**都做 realpath（解析 junction/symlink 到真身），
 * 真身必须仍在工程根真身之下。目标还不在盘（写面常态）时，已存在的父链照查——这正是
 * 「新建文件落进 junction 目录」那条攻击面。读不到 realpath（不存在/无权限）＝跳过该级，
 * 由宿主 fs 自己按最终落点结算，⛔ 假装已经验过。
 *
 * 纯模块（只依赖 node:fs/node:path），单测可真跑，⛔ 源码正则糊过去。
 */
import * as fs from 'node:fs';
import * as path from 'node:path';

export interface EscapeVerdict {
  escaped: boolean;
  /** 越界那一级的真身路径（供拒单文案点名） */
  realTarget?: string;
  /** 哪一段目录是链接 */
  at?: string;
}

function realOf(p: string): string | null {
  try { return fs.realpathSync(p); } catch { return null; }
}

/** Windows 大小写不敏感的「在…之下」判据（桌面 protocol.rs 那颗同义）。 */
function isUnder(candidate: string, rootReal: string): boolean {
  const a = path.resolve(candidate).replace(/[\\/]+$/, '');
  const r = path.resolve(rootReal).replace(/[\\/]+$/, '');
  if (a.toLowerCase() === r.toLowerCase()) return true;
  return a.toLowerCase().startsWith(r.toLowerCase() + path.sep);
}

/**
 * 查 rootFs → targetFs 的父链真身。返回 escaped:true 时调用方应拒单（⛔ 继续落笔）。
 * root 本身是 junction 不算越界：rootReal 与逐级 realpath 同落一地。
 */
export function detectLinkEscape(rootFs: string, targetFs: string): EscapeVerdict {
  const rootReal = realOf(rootFs);
  if (!rootReal) return { escaped: false };   // 根都读不到＝宿主 fs 会在落笔时说话，⛔ 在这里编一颗
  const rel = path.relative(rootFs, targetFs);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    return { escaped: false };               // 根外形状归词法闸（assertSourceWriteTarget 第一段），两把尺⛔ 混
  }
  const parts = rel.split(path.sep).filter((s) => s && s !== '.');
  let cur = rootFs;
  for (const part of parts) {
    cur = path.join(cur, part);
    const real = realOf(cur);
    if (!real) continue;                     // 不存在的那一级：后面也不存在，父链已查完
    if (!isUnder(real, rootReal)) {
      return { escaped: true, realTarget: real, at: cur };
    }
  }
  return { escaped: false };
}

/** 拒单话（宿主⛔ 造整句中文的纪律：这句由调用方拼 toolId 前缀，模板住这里便于两处同脸）。 */
export function escapeWhy(toolId: string, verdict: EscapeVerdict): string {
  return `[API_BAD_REQUEST] ${toolId} 没写：落点经链接（junction/symlink）落到工程外——` +
    `真落点是 ${verdict.realTarget ?? '（读不到）'}${verdict.at ? `（链接在 ${verdict.at}）` : ''}。`;
}

/**
 * X22（zcode-found 20 号档·读面 junction 逃逸）：读面拒单话——写面 escapeWhy 的读半边
 * （「没读」），⛔ 两脸顶包共一句。判据本体还是 detectLinkEscape（逐级 realpath），
 * 桌面 R21 四枪（mcpserver.rs:2846/3124/3194/3740，读面 alias_gate=false）的扩展半边。
 */
export function escapeWhyRead(toolId: string, verdict: EscapeVerdict): string {
  return `[API_BAD_REQUEST] ${toolId} 没读：目标经链接（junction/symlink）落到工程外——` +
    `真落点是 ${verdict.realTarget ?? '（读不到）'}${verdict.at ? `（链接在 ${verdict.at}）` : ''}。`;
}
