/**
 * R491 §8.4-3（AGENT_PRODUCT_GAP G10）：fs.writeTextFile 写前审批的 diff 预览——桌面翼证人。
 *
 * 钉什么：
 *  ① flatDiffLines／clipFlatDiff 纯算子（jsdiff 行级 parts 拍平——引擎仍唯一，本层⛔ 第二份 diff 实现）；
 *  ② diffOf 事件体形状守卫（diff 走**事件体独立键**，四态载荷：正常／新档／超帽／读不出／路径解析失败；
 *     认不出＝null ⛔ 假预览——factsOf 同款纪律：没有就是没有）；
 *  ③ 卡面接线钉：三态旗的诚实注进 detail（⛔ 静默——人不知道没看全就点头＝呈现不全的审批失效）、
 *     正常态出 data-vv-approval-diff 块、帽内明示句＋展开／收起回路、＋/− 行前缀；
 *  ④ en 键在册（i18n 完备性闸的抓漏位——表在 src/i18n/en.ts）。
 *
 * vitest 环境＝node（无 jsdom）⇒ DOM 行为走源码钉（approvalCardCollapse.test.ts 同款手法）；纯算子直跑。
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

// approvalClient 模块级 install*Dock 依赖 window/document——桩掉（approvalCardCollapse.test.ts 同款）
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: vi.fn() }));
vi.mock('../../src/lib/host/desktop', () => ({
  desktopInvoke: vi.fn(() => Promise.resolve(null)),
  isDesktopShell: vi.fn(() => false),
  bridgeAgentApproval: vi.fn(() => Promise.resolve({ resolved: true })),
  bridgeAgentApprovalChoice: vi.fn(() => Promise.resolve({ resolved: true })),
}));

import { flatDiffLines, clipFlatDiff, APPROVAL_DIFF_RENDER_CAP } from '../../src/app/diffReview';
import { diffOf } from '../../src/lib/host/approvalClient';

const OLD_V = 'module top;\n  wire a;\nendmodule\n';
const NEW_V = 'module top;\n  wire b;\n  wire c;\nendmodule\n';

describe('R491 §8.4-3 ①：flatDiffLines 纯算子（jsdiff 拍平，行序保真）', () => {
  it('一处改线：ctx／del／add／ctx 逐行拍平（值尾 \\n 的空尾段不是一行）', () => {
    expect(flatDiffLines(OLD_V, NEW_V)).toEqual([
      { op: 'ctx', text: 'module top;' },
      { op: 'del', text: '  wire a;' },
      { op: 'add', text: '  wire b;' },
      { op: 'add', text: '  wire c;' },
      { op: 'ctx', text: 'endmodule' },
    ]);
  });
  it('新档（old 空）：全文 add 行（写前审批的「从无到有」）', () => {
    expect(flatDiffLines('', 'a\nb\n')).toEqual([
      { op: 'add', text: 'a' },
      { op: 'add', text: 'b' },
    ]);
  });
  it('全文一致：全 ctx（写回同文＝零行差，卡面照实念 0/0）', () => {
    expect(flatDiffLines(OLD_V, OLD_V).every((l) => l.op === 'ctx')).toBe(true);
    expect(flatDiffLines(OLD_V, OLD_V).length).toBe(3);
  });
  it('文末无换行的那行也数一行（⛔ 被尾段规则吞掉）', () => {
    expect(flatDiffLines('a\nb', 'a\nc')).toEqual([
      { op: 'ctx', text: 'a' },
      { op: 'del', text: 'b' },
      { op: 'add', text: 'c' },
    ]);
  });
});

describe('R491 §8.4-3 ①：clipFlatDiff 纯算子（渲染帽——呈现不全必明示）', () => {
  const mk = (n: number) => Array.from({ length: n }, (_, i) => ({ op: 'ctx' as const, text: `x${i}` }));
  it('帽内原样（null＝不用折）；恰帽也 null（⛔ 恰帽也折＝冤案）', () => {
    expect(clipFlatDiff(mk(10))).toBeNull();
    expect(clipFlatDiff(mk(APPROVAL_DIFF_RENDER_CAP))).toBeNull();
  });
  it('超帽：帽内行＋没显示的行数（⛔ 让用户以为看全了）', () => {
    const lines = mk(APPROVAL_DIFF_RENDER_CAP + 7);
    const c = clipFlatDiff(lines);
    expect(c).not.toBeNull();
    expect(c!.lines.length).toBe(APPROVAL_DIFF_RENDER_CAP);
    expect(c!.hidden).toBe(7);
    expect(c!.lines[0]).toEqual(lines[0]);
  });
  it('渲染帽口径＝200 行（APPROVAL_DIFF_RENDER_CAP 在册）', () => {
    expect(APPROVAL_DIFF_RENDER_CAP).toBe(200);
  });
});

describe('R491 §8.4-3 ②：diffOf 事件体形状守卫（认形状，认不出＝null ⛔ 假预览）', () => {
  const ev = (diff: unknown) => ({ approvalId: 'a1', tool: 'fs.writeTextFile', diff });
  it('正常态：old/new 双串＋created 位', () => {
    expect(diffOf(ev({ old: 'o\n', new: 'n\n', created: false }))).toEqual({ kind: 'diff', old: 'o\n', new: 'n\n', created: false });
  });
  it('新档案：old 空串＋created true', () => {
    expect(diffOf(ev({ old: '', new: 'n\n', created: true }))).toEqual({ kind: 'diff', old: '', new: 'n\n', created: true });
  });
  it('三态旗：capped／unreadable／unavailable（各折各的诚实注，⛔ 冒充正常态）', () => {
    expect(diffOf(ev({ capped: true }))).toEqual({ kind: 'capped' });
    expect(diffOf(ev({ unreadable: true }))).toEqual({ kind: 'unreadable' });
    expect(diffOf(ev({ unavailable: true }))).toEqual({ kind: 'unavailable' });
  });
  it('认不出＝null：缺席／垃圾／半拉（有 old 无 new ⛔ 拿半边装预览）', () => {
    expect(diffOf({ approvalId: 'a1', tool: 'fs.writeTextFile' })).toBeNull();
    expect(diffOf(ev('garbage'))).toBeNull();
    expect(diffOf(ev({ old: 'o\n' }))).toBeNull();
    expect(diffOf(ev({ new: 'n\n' }))).toBeNull();
  });
});

describe('R491 §8.4-3 ③：卡面接线源码钉（数据走事件体 diff 键——⛔ 进 facts）', () => {
  const read = (p: string): string => {
    const f = join(__dirname, '..', '..', p);
    expect(existsSync(f), `文件缺席：${p}`).toBe(true);
    return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
  };
  it('事件体协议：ApprovalEvent 认 diff 独立键＋diffOf 守卫真被消费', () => {
    const src = read('src/lib/host/approvalClient.ts');
    expect(src).toContain('diff?: unknown');
    expect(src).toContain('export function diffOf(ev: ApprovalEvent): DiffPreview | null');
    expect(src).toContain('const diff = diffOf(e);');
    // diff ⛔ 进 facts：facts＝纯函数实参折叠（盘上旧文进不去）——数据走事件体独立键（与 outside/warn/caller 同族）
    expect(src).toContain("const diffNoteLine = diff && diff.kind !== 'diff' ? diffNoteOf(diff) : '';");
  });
  it('三态旗的诚实注进 detail（⛔ 静默：没看全就点头＝审批失效）', () => {
    const src = read('src/lib/host/approvalClient.ts');
    expect(src).toContain('function diffNoteOf(diff: DiffPreview): string {');
    expect(src).toContain("t('改动超预览帽（单侧 200KB），未内嵌 diff——点头前自己开档核对')");
    expect(src).toContain("t('盘上现文读不出，未内嵌改动预览——点头前自己开档核对')");
    expect(src).toContain("t('目标路径解析失败，未内嵌改动预览——点头前自己开档核对')");
    expect(src).toContain("detail: [callerLine, outsideLine, warnLine, rendered, diffNoteLine].filter(Boolean).join('\\n'),");
    expect(src).toContain('diff: diff && diff.kind === \'diff\' ? diff : undefined,');
  });
  it('正常态出 diff 块：data-vv-approval-diff＋＋/− 行前缀＋帽内明示句＋展开回路', () => {
    const src = read('src/lib/host/approvalClient.ts');
    expect(src).toContain('const diffBlock = opts.diff ? buildDiffBlock(opts.diff) : null;');
    expect(src).toContain('if (diffBlock) host.appendChild(diffBlock);');
    expect(src).toContain('function buildDiffBlock(diff: DiffPreview): HTMLElement | null');
    expect(src).toContain("wrap.setAttribute('data-vv-approval-diff', '1')");
    expect(src).toContain("more.setAttribute('data-vv-approval-diff-more', '1')");
    expect(src).toContain("row.textContent = (l.op === 'add' ? '+ ' : l.op === 'del' ? '- ' : '  ') + l.text;");
    expect(src).toContain("capLine.textContent = t('改动预览（{add} 行新增、{del} 行删除）', { add, del });");
    expect(src).toContain("t('…另有 {n} 行未显示——展开 diff', { n: clip.hidden })");
    expect(src).toContain('const clip = clipFlatDiff(lines);');
    // 纯算子接线：卡层⛔ 自拍平（jsdiff 拍平归 diffReview 纯逻辑层——diff 逻辑/渲染分家）
    expect(src).toContain("import { flatDiffLines, clipFlatDiff, type FlatDiffLine } from '../../app/diffReview';");
  });
  it('en 键在册（i18n 完备性闸的抓漏位）', () => {
    const en = read('src/i18n/en.ts');
    expect(en).toContain("'改动预览（{add} 行新增、{del} 行删除）':");
    expect(en).toContain("'…另有 {n} 行未显示——展开 diff':");
    expect(en).toContain("'改动超预览帽（单侧 200KB），未内嵌 diff——点头前自己开档核对':");
    expect(en).toContain("'盘上现文读不出，未内嵌改动预览——点头前自己开档核对':");
    expect(en).toContain("'目标路径解析失败，未内嵌改动预览——点头前自己开档核对':");
  });
});
