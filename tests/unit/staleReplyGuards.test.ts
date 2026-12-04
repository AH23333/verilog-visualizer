/**
 * R500 乱序守卫闸（wb34§4「异步乱序」族＋wb39§E-1）：alive/live 守卫只防「卸载后 setState」，
 * 防不了「慢回包盖新回包」——同一条读数两枪并发（挂载读＋事件枪／两键连改），先发慢回的旧档
 * 会覆盖后发快回的新档。四颗消费点统一 seq/runId 比对（后发作废先发在途回包）：
 *  ① SettingsPanel workbench per-key commit（wb39§E-1：两键快速连改，慢回包旧 provenance 盖新——
 *     盘上安全〔宿主 CONFIG_WRITE_LOCK 串行〕，这是 UI 乱序）；
 *  ② StatusBar StatusProblems refresh（挂载读＋vv-compile-done 两枪并发）；
 *  ③ BottomPanel refresh（面板打开／编译完成／补读三触发共用一颗）；
 *  ④ IdeShell reload／reloadCounts（boot 读与树内文件操作后的补读并发）。
 * 均源码锚（守卫住在组件 effect 里——机制不可无渲染直测；锚法同 statusBar.test.ts ②）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};
const stripComments = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

describe('R500：异步乱序守卫（慢回包 ⛔ 盖新回包——seq/runId 比对）', () => {
  it('① SettingsPanel workbench commit（E-1）：回包按序号收——慢回包只清自家 busy，⛔ 旧 provenance 盖新', () => {
    const code = stripComments(read('src/canvas/SettingsPanel.tsx'));
    expect(code, '提交发起记序号').toContain('const g = ++cfgSeqRef.current;');
    expect(code, 'cfgSeqRef 底座（useRef——同组件两键连改共一颗序号）').toContain('useRef(0)');
    expect(code, '慢回包（序号落后）＝不应用这张旧 provenance').toContain('if (g !== cfgSeqRef.current) return;');
  });
  it('② StatusBar StatusProblems：挂载读与事件枪并发——只有最后一枪的回包才进 setState', () => {
    const code = stripComments(read('src/app/StatusBar.tsx'));
    expect(code, 'effect 内序号（两枪共用一颗）').toContain('let seq = 0;');
    expect(code, '发枪记序号').toContain('const g = ++seq;');
    expect(code, '成功臂双守卫（live＋序号）').toContain('if (alive && g === seq) {');
    expect(code, '成功臂只在最新回包时落状态').toContain('setSnap(s); setReadErr(null);');
    expect(code, '失败臂双守卫（⛔ 旧档的失败盖掉新档的成功）').toContain('if (alive && g === seq) {');
    expect(code, '失败臂只在最新回包时落状态').toContain('setSnap(null); setReadErr(errorText(e));');
  });
  it('③ BottomPanel refresh：三触发共用一颗——慢回包的旧留档 ⛔ 盖新读（R466③ 的对账拍同守）', () => {
    const code = stripComments(read('src/app/BottomPanel.tsx'));
    expect(code, 'refreshSeq 底座').toContain('const refreshSeq = useRef(0);');
    expect(code, '发枪记序号').toContain('const g = ++refreshSeq.current;');
    expect(code, '成功臂双守卫（alive＋序号——archivedRef 对账只随最新回包走）')
      .toContain('if (!alive.current || g !== refreshSeq.current) return;');
    expect(code, '失败臂双守卫').toContain('if (alive.current && g === refreshSeq.current) { setSnap(null); setErr(errorText(e)); }');
  });
  it('④ IdeShell reload／reloadCounts：清单读数两入口共一颗序号——后发补读作废先发在途回包', () => {
    const code = stripComments(read('src/app/IdeShell.tsx'));
    expect(code, 'listSeq 底座（reload 与 reloadCounts 共用——都写 setSources/setDocs）').toContain('const listSeq = useRef(0);');
    expect(code, 'reload 发枪记序号').toMatch(/const g = \+\+listSeq\.current;[\s\S]{0,400}bridgeListSources\(\)/);
    expect(code, 'reloadCounts 发枪记序号').toMatch(/const g = \+\+listSeq\.current;[\s\S]{0,200}bridgeListSources\(\)/);
    expect(code, 'sources 回包双守卫').toContain('if (alive.current && g === listSeq.current) setSources(r);');
  });
});
