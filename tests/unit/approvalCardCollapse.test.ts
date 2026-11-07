/**
 * 安全插单闸：审批卡折展——「呈现不全＝审批失效」。
 *  ① collapseDetail 纯算子：短正文原样（null）、超帽露头＋没显示字数；
 *  ② 卡面接线钉：collapseDetail 真被消费＋「另有 N 字未显示」明示句＋点开看全的钮（data-vv-approval-more）
 *     ＋展开给收起回路＋aria-expanded 真态；
 *  ③ 口径钉：en 键在册＋生产侧 exec 截断知情（shared/approvalFacts.ts 的 slice(0,160) 在案——
 *     全量数据由 Rust 线修〔创建者已派〕，本卡一律按「到达什么显什么＋超帽必明示」兜底）。
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

// approvalClient 模块级 install*Dock 依赖 window/document（searchLogic 档头在案的同一颗雷）——桩掉
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: vi.fn() }));
vi.mock('../../src/lib/host/desktop', () => ({
  desktopInvoke: vi.fn(() => Promise.resolve(null)),
  isDesktopShell: vi.fn(() => false),
  bridgeAgentApproval: vi.fn(() => Promise.resolve({ resolved: true })),
  bridgeAgentApprovalChoice: vi.fn(() => Promise.resolve({ resolved: true })),
}));

import { collapseDetail, APPROVAL_DETAIL_CAP, shouldSwallowApprovalReplyError, factsOf } from '../../src/lib/host/approvalClient';
import { renderApprovalFacts } from '../../shared/approvalFacts';

describe('审批卡折展①：collapseDetail 纯算子', () => {
  it('短正文原样（null＝不用折）', () => {
    expect(collapseDetail('写入 a.v（42 字节）')).toBeNull();
    expect(collapseDetail('x'.repeat(APPROVAL_DETAIL_CAP))).toBeNull();
  });
  it('超帽露头＋没显示字数（⛔ 让用户以为看全了）', () => {
    const long = 'rm -rf /very/long/path '.repeat(40);
    const c = collapseDetail(long);
    expect(c).not.toBeNull();
    expect(c!.head.length).toBe(APPROVAL_DETAIL_CAP);
    expect(c!.hidden).toBe(long.length - APPROVAL_DETAIL_CAP);
    expect(long.startsWith(c!.head)).toBe(true);
  });
  it('边界：cap+1 才折（⛔ 恰帽也折＝冤案）', () => {
    expect(collapseDetail('y'.repeat(APPROVAL_DETAIL_CAP + 1))).toEqual({ head: 'y'.repeat(APPROVAL_DETAIL_CAP), hidden: 1 });
  });
});

describe('审批卡折展②：卡面接线源码钉', () => {
  const read = (p: string): string => {
    const f = join(__dirname, '..', '..', p);
    expect(existsSync(f), `文件缺席：${p}`).toBe(true);
    return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
  };
  it('showApprovalCard 真走 collapseDetail＋余量明示句＋看全钮＋收起回路＋aria 真态', () => {
    const src = read('src/lib/host/approvalClient.ts');
    expect(src).toContain('const collapsed = collapseDetail(opts.detail);');
    expect(src).toContain("t('…另有 {n} 字未显示——点开看全', { n: collapsed.hidden })");
    expect(src).toContain("data-vv-approval-more");
    expect(src).toContain("t('（收起）')");
    expect(src).toContain("more.setAttribute('aria-expanded', String(open))");
    // 折起态 tail 恒 display:none（没显示的绝不假装在场）
    expect(src).toContain('tail.style.display = open ? \'\' : \'none\'');
  });
  it('en 键在册（F3 闸抓漏登记）', () => {
    const en = read('src/i18n/en.ts');
    expect(en).toContain("'…另有 {n} 字未显示——点开看全':");
    expect(en).toContain("'（收起）':");
  });
  it('同类口径钉：exec 截断的产源在案（shared 层 slice(0,160)——全量由 Rust 线修，卡面兜底明示）', () => {
    const facts = read('shared/approvalFacts.ts');
    expect(facts).toContain('.slice(0, 160)');
  });
  it('回执吞判接线钉（T3 自审）：两条应答路都过真判/留痕，⛔ 回潮全吞或裸 void', () => {
    const src = read('src/lib/host/approvalClient.ts');
    // MCP 卡两路都过判吞算子（⛔ `.catch(() => {})` 全吞回潮）
    expect(src).toContain('bridgeAgentApprovalChoice(e.approvalId, value).catch(swallow)');
    expect(src).toContain('bridgeAgentApproval(e.approvalId, value === \'allow\').catch(swallow)');
    expect(src).toContain('if (shouldSwallowApprovalReplyError(err)) return;');
    // oc 卡应答带 catch 留痕（⛔ `void desktopInvoke(...)` 裸抛回潮＝unhandled rejection 且屏上无声）
    expect(src).toContain("[oc 审批回执] agent_oc_reply 失败");
  });
});

describe('审批回执失败③：shouldSwallowApprovalReplyError（T3 自审——吞只许 NOT_FOUND 一族，其余⛔ 静默）', () => {
  // 由来：旧形 `.catch(() => {})` 全吞——人点了「允许」而桥侧干等 540s 自拒，屏上 9 分钟零真话。
  it('NOT_FOUND（已被超时/先前回执结算）⇒ 吞（照设计收卡）', () => {
    expect(shouldSwallowApprovalReplyError(Object.assign(new Error('查无此卡'), { code: 'NOT_FOUND' }))).toBe(true);
  });
  it('其余码/无码/裸错/垃圾 ⇒ ⛔ 吞（console 留痕族）', () => {
    expect(shouldSwallowApprovalReplyError(Object.assign(new Error('桥死'), { code: 'HANDLER_ERROR' }))).toBe(false);
    expect(shouldSwallowApprovalReplyError(Object.assign(new Error('面闸'), { code: 'SURFACE_DENIED' }))).toBe(false);
    expect(shouldSwallowApprovalReplyError(new Error('裸 Error 无 code'))).toBe(false);
    expect(shouldSwallowApprovalReplyError('字符串错误')).toBe(false);
    expect(shouldSwallowApprovalReplyError(null)).toBe(false);
    expect(shouldSwallowApprovalReplyError(undefined)).toBe(false);
  });
});

describe('审批卡事实④（RT-16②）：factsOf 折 user.* 两族——卡面必须念出指纹', () => {
  // 由来：shared/approvalFacts.ts 与 Rust approval.rs 两翼都在供 userToolInstall/Uninstall 事实，
  // 但 factsOf 只认 writeTextFile/delete/importLegacy/exec——收卡时折成 none＝空白票，
  // 用户批准的是「一个名字」而不是要跑的脚本指纹（RT-16 换绑攻击的第②半）。
  const install = {
    kind: 'userToolInstall', name: 'netcount', version: 'v1.0.0',
    scriptBytes: 51, scriptLines: 1, sha256Head12: '61517eccd9cb',
    declaredInputs: ['q'], selfTestExpectKeys: ['ok'], fullScriptAvailable: true,
  };
  it('install 档逐字折上卡（⛔ none 空白票）', () => {
    expect(factsOf({ approvalId: 'a1', tool: 'user.installTool', facts: install })).toEqual(install);
  });
  it('uninstall 档同折', () => {
    const un = { kind: 'userToolUninstall', name: 'user.netcount', version: 'v1.0.0', sha256Head12: '61517eccd9cb' };
    expect(factsOf({ approvalId: 'a2', tool: 'user.uninstallTool', facts: un })).toEqual(un);
  });
  it('畸形事实（键缺/数组非数组）⛔ 崩、⛔ 假数据', () => {
    expect(factsOf({ approvalId: 'a3', tool: 'user.installTool', facts: { kind: 'userToolInstall', declaredInputs: 'q' } }))
      .toEqual({ kind: 'userToolInstall', name: '', version: '', scriptBytes: 0, scriptLines: 0, sha256Head12: '', declaredInputs: [], selfTestExpectKeys: [], fullScriptAvailable: true });
  });
  it('卡面句子真念指纹（renderApprovalFacts 接线）', () => {
    const t = (s: string, v?: Record<string, string | number>): string => String(s).replace(/\{(\w+)\}/g, (_m, k: string) => String(v?.[k] ?? ''));
    const line = renderApprovalFacts(factsOf({ approvalId: 'a4', tool: 'user.installTool', facts: install }), t);
    expect(line).toContain('61517eccd9cb');
    expect(line).toContain('netcount@v1.0.0');
  });
});
