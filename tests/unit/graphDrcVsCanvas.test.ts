// P1-1c（设计稿 §5.1 P1-1 验证方法）：与 live canvas DRC 同图对拍——同一颗 .djs，
// 画布版 runCanvasDrc（digitaljs cell 真建端口＝画布侧端口表真源）⇄ 文件版 graphDrc.drcReply
// 的 issue 集合按「link id 多重集」同构（七条移植规则一病一颗不错牙）。
// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
// digitaljs 经 @joint/core（CJS）——vitest 的 ESM import 撞 named-export 墙 ⇒ createRequire 绕行（node 里直取）。
const digitaljs = createRequire(import.meta.url)('digitaljs') as any;
import { runCanvasDrc } from '../../src/lib/sandboxDrc';
import { drcReply } from '../../shared/graphDrc';

const ROOT = join(__dirname, '..', '..');

/** 画布 msg → 文件版 rule 名（七条移植规则的话术锚——换措辞＝本表跟着红）。 */
function ruleOfCanvasMsg(msg: string): string {
  if (msg.includes('悬空连线')) return 'dangling-wire';
  if (msg.includes('已删除的部件')) return 'dead-link';
  if (msg.includes('端口不存在')) return 'missing-port';
  if (msg.includes('自环')) return 'self-loop';
  if (msg.includes('方向非法')) return 'bad-direction';
  if (msg.includes('位宽不匹配')) return 'width-mismatch';
  if (msg.includes('多驱动冲突')) return 'multi-driver';
  return `（画布新话术没登记：${msg}）`;
}

/** 最小 fake paper：digitaljs cell 真建端口（画布侧端口表真源），link 只带 get('source'/'target')。 */
function fakePaper(text: string) {
  const doc = JSON.parse(text) as { cells: any[] };
  const cells = new Map<string, any>();
  for (const c of doc.cells) {
    if (!c || typeof c !== 'object' || c.isLink) continue;
    const Klass = (digitaljs.cells as any)[c.type];
    if (!Klass) continue;   // 词表外（本样例没有——七病样例全是词表内）
    const { id, type, ...rest } = c;
    cells.set(c.id, new Klass(rest));
  }
  const links = doc.cells
    .filter((c) => c && c.isLink)
    // findView：runCanvasDrc 刷高亮用（l.findView(paper)）——素对象补上同名桩，返回 undefined＝无视图可刷。
    .map((l) => ({ id: l.id, get: (k: string) => (l as any)[k], findView: () => undefined }));
  return { model: { getLinks: () => links, getCell: (id: string) => cells.get(id) }, findView: () => undefined };
}

describe('P1-1c：live canvas DRC ⇄ 文件域 graph.drc 同图对拍（drc_seven 七病样例）', () => {
  const text = readFileSync(join(ROOT, 'tests', 'golden', 'graph-analysis', 'drc_seven.djs'), 'utf8');

  it('同一电路两跑：每颗 link 的病名集合相等（画布 msg 归一映射 ⇄ 文件版 rule）', () => {
    const canvasIssues = runCanvasDrc(fakePaper(text));
    expect(canvasIssues.length, '画布侧有报（尺聋守卫）').toBeGreaterThanOrEqual(8);
    // 画布侧：linkId → 归一 rule 多重集
    const canvasByLink = new Map<string, string[]>();
    for (const i of canvasIssues) {
      const arr = canvasByLink.get(i.linkId) ?? [];
      arr.push(ruleOfCanvasMsg(i.msg));
      canvasByLink.set(i.linkId, arr);
    }
    const fileIssues = drcReply('drc_seven.djs', Buffer.byteLength(text, 'utf8'), text, {}) as any;
    const fileByLink = new Map<string, string[]>();
    for (const i of fileIssues.issues) {
      if (!i.where.link) continue;   // net 层规则（where.net）不在画布版词表——不同拍
      const arr = fileByLink.get(i.where.link) ?? [];
      arr.push(i.rule);
      fileByLink.set(i.where.link, arr);
    }
    const keys = [...new Set([...canvasByLink.keys(), ...fileByLink.keys()])].sort();
    const diffs: string[] = [];
    for (const k of keys) {
      const a = (canvasByLink.get(k) ?? []).slice().sort();
      const b = (fileByLink.get(k) ?? []).slice().sort();
      if (JSON.stringify(a) !== JSON.stringify(b)) diffs.push(`${k}: 画布=${a.join('|')} ⇄ 文件=${b.join('|')}`);
    }
    expect(diffs, `同图两拍的病名分岔（一颗 link 对不上＝移植语义漂了）`).toEqual([]);
  });

  it('反向自证：画布侧端口表真源换一颗（wide 的 bits 2→1）⇒width-mismatch 在画布侧消失、文件侧照报 ⇒ 对拍红（尺活着）', () => {
    const doc = JSON.parse(text);
    for (const c of doc.cells) if (c.id === 'wide') c.bits = 1;
    const canvasIssues = runCanvasDrc(fakePaper(JSON.stringify(doc)));
    const canvasHasWidth = canvasIssues.some((i) => ruleOfCanvasMsg(i.msg) === 'width-mismatch');
    const fileIssues = drcReply('drc_seven.djs', Buffer.byteLength(text, 'utf8'), text, {}) as any;
    const fileHasWidth = fileIssues.issues.some((i: any) => i.rule === 'width-mismatch');
    expect(canvasHasWidth, '画布侧 bits 改 1⇒位宽病消（画布侧真读了那颗 bits）').toBe(false);
    expect(fileHasWidth, '文件侧吃原文（没跟着画布改）⇒照报——两向分岔＝对拍尺有牙').toBe(true);
  });
});
