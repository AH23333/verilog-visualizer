/**
 * 批次⑤收编钉：SandboxCanvas 第二套浮动提示退役、唯一实现＝noticeService。
 * 源码文本面（ideShell.test.ts 同族手法，独立文件⛔ 动共享夹具）：
 *   ① SandboxCanvas：本地 toast state/effect/渲染拆净，showToast 薄接 showNotice（2.8s 逐字保留），
 *      R213 sticky/action 臂走 showNotice({sticky, action})。
 *   ② 渲染层锚：notice 结点带 data-vv-notice、动作钮带 data-vv-notice-action。
 *   ③ 闸面：所有 .cjs 的 [data-sandbox-toast] 选择器搬至 [data-vv-notice]（码面零活引用；
 *      注释里提退役名不算）。
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { showNotice, dismissNotice, getActiveNotices } from '../../src/app/noticeService';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `批次⑤ 文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};
const stripComments = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

describe('批次⑤：SandboxCanvas toast 收编', () => {
  const sb = stripComments(read('src/components/SandboxCanvas.tsx'));
  it('①第二套实现拆净：无 data-sandbox-toast/setToast/本地 toast state', () => {
    expect(sb).not.toContain('data-sandbox-toast');
    expect(sb).not.toContain('setToast');
    expect(sb).not.toContain('const [toast');
  });
  it('②showToast＝薄接 noticeService（2800ms 自退逐字保留＝60+ 调用点行为不变）', () => {
    expect(sb).toContain(`import { showNotice, type NoticeOptions } from '../app/notice';`);
    expect(sb).toContain('const showToast = useCallback((msg: string, opts?: NoticeOptions) => { showNotice(msg, { timeoutMs: 2800, ...opts }); }, []);');
  });
  it('④批次⑩ action 漏斗：三处失败臂挂钮（重试×2、打开部件×1），带钮臂一律 sticky（⛔ 2.8s 自退把钮带走）', () => {
    expect(sb).toContain("{ sticky: true, action: { label: t('重试'), run: () => { void handleExportSvg(); } } }");
    expect(sb).toContain("{ sticky: true, action: { label: t('重试'), run: () => handleExportNetlist() } }");
    expect(sb).toContain("action: { label: t('打开部件')");
  });
  it('③R213 导出成功臂：sticky+action 原样承接（钮的「点了先关」归渲染层）', () => {
    expect(sb).toContain('showNotice(');
    expect(sb).toContain('sticky: true,');
    expect(sb, 'action 只长在导出成功那颗上（R213 语义）').toContain('action: hostId() === \'vscode\' ? {');
  });
  it('③导出默认名只带基名（相对路径的斜杠交给原生另存框会被判「文件名无效」）', () => {
    expect(sb).toContain("const base = activeFile ? (activeFile.name.split(/[\\\\/]/).pop() || activeFile.name) : '';");
    expect(sb).toContain("const name = activeFile ? base.replace(/\\.djs$/i, '') : t('电路');");
  });
});

describe('批次⑤：渲染层锚 + 闸面选择器搬家', () => {
  const nt = stripComments(read('src/app/notice.ts'));
  it('①notice 结点带 data-vv-notice、动作钮带 data-vv-notice-action（点击＝run 后 dismiss）', () => {
    expect(nt).toContain(`node.setAttribute('data-vv-notice', '')`);
    expect(nt).toContain(`btn.setAttribute('data-vv-notice-action', '')`);
    expect(nt).toContain('it.action?.run();');
    expect(nt).toContain('dismissNotice(it.id);');
  });
  it('②.cjs 闸面⛔ 活引用旧锚：全部搬到 [data-vv-notice]（码面判据，剥注释）', () => {
    const cjs = readdirSync(join(REPO, 'tests')).filter((f) => f.endsWith('.cjs'));
    expect(cjs.length).toBeGreaterThan(0);
    for (const f of cjs) {
      const code = stripComments(read(join('tests', f)));
      expect(code, `${f} 还咬着退役锚`).not.toContain('data-sandbox-toast');
    }
    expect(stripComments(read('tests/_ui.cjs'))).toContain('[data-vv-notice]');
    expect(stripComments(read('tests/r12-export.cjs'))).toContain('[data-vv-notice]');
    expect(stripComments(read('tests/r17-verify.cjs'))).toContain('[data-vv-notice]');
    expect(stripComments(read('tests/r34-verify.cjs'))).toContain('[data-vv-notice]');
  });
});

// 审查 P3+N2 行为钉（真跑服务状态机，⛔ 源码文本钉——挤帽/重入覆盖是运行时语义）：
//   P3：MAX_VISIBLE=5 挤帽优先挤非 sticky（sticky 的「失败→重试」钮⛔ 被瞬时连发挤走）；
//   N2：去重键＝text+severity（error ⛔ 被同文案 info 降级）；重入时 action/sticky 只在显式提供时覆盖。
describe('审查 P3+N2：noticeService 挤帽与去重重入', () => {
  afterEach(() => {
    for (const n of getActiveNotices()) dismissNotice(n.id);
    vi.useRealTimers();
  });
  it('P3：sticky 不被普通项挤帽（6 颗入场＝最旧普通走，sticky 留）', () => {
    vi.useFakeTimers();
    showNotice('钉住', { sticky: true });
    for (let i = 0; i < 5; i++) showNotice(`普通${i}`);
    const texts = getActiveNotices().map((n) => n.text);
    expect(texts).toContain('钉住');
    expect(texts).not.toContain('普通0');   // 最旧的非 sticky 被挤
    expect(texts).toContain('普通4');
    expect(getActiveNotices().length).toBe(5);
  });
  it('P3：全队皆 sticky 才挤最旧 sticky（真没处放）', () => {
    vi.useFakeTimers();
    for (let i = 0; i < 6; i++) showNotice(`常驻${i}`, { sticky: true });
    const texts = getActiveNotices().map((n) => n.text);
    expect(texts).not.toContain('常驻0');
    expect(texts).toContain('常驻5');
  });
  it('N2：同文案重入不带 action＝原按钮不被抹掉', () => {
    vi.useFakeTimers();
    showNotice('带钮', { action: { label: '重试', run: () => { } } });
    showNotice('带钮');   // 路过重入（无 action）
    const n = getActiveNotices().find((x) => x.text === '带钮');
    expect(n?.action?.label, 'action 被同文案重入抹掉').toBe('重试');
  });
  it('N2：sticky 常驻不被同文案自退调用变成 6 秒消失', () => {
    vi.useFakeTimers();
    showNotice('常驻句', { sticky: true });
    showNotice('常驻句');   // 不带 sticky 的重入
    vi.advanceTimersByTime(7000);
    expect(getActiveNotices().map((n) => n.text), 'sticky 被重入降级成自退').toContain('常驻句');
  });
  it('N2：去重键＝text+severity——error 不被同文案 info 降级（两颗并存）', () => {
    vi.useFakeTimers();
    showNotice('同句', { severity: 'error' });
    showNotice('同句');   // info 缺省
    const hits = getActiveNotices().filter((x) => x.text === '同句');
    expect(hits.length, 'error 与 info 应两颗并存（⛔ 后者把前者降级）').toBe(2);
    expect(hits.some((x) => x.severity === 'error')).toBe(true);
  });
});
