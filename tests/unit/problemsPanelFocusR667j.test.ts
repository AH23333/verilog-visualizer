/**
 * R667j（c32）：状态栏问题计数 → 问题面板焦点闭环。
 *  ① 旧形：点 X/Y 只开面板，焦点留状态栏钮上——键盘用户要 Tab 穿整个工作台才够得着；
 *  ② 旧形：面板已在问题 tab 时再点 X/Y，焦点照旧不动（同一条死路）；
 *  ③ 落点要按现场挑：首条问题 → 全折叠的组头 → 过滤框（无问题）→ 问题 tab 兜底；
 *  ④ 请求要一次一消费：从别处开面板（活动栏/Ctrl+J）⛔ 被上一次请求抢焦。
 * 尺法：源码接线钉（焦点真臂走桌面 CDP 幕验，见 c32-progress.md）。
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

describe('R667j ①：BottomPanel 接请求并落点', () => {
  const bp = read('src/app/BottomPanel.tsx');

  it('props：focusRequest 计数＋消费回调', () => {
    expect(bp).toContain('focusRequest = 0, onFocusRequestHandled');
    expect(bp).toContain('focusRequest?: number;');
    expect(bp).toContain('onFocusRequestHandled?: () => void;');
  });

  it('落点优先级：首条问题 → 组头 → 过滤框 → 问题 tab', () => {
    const order = [
      "root.querySelector<HTMLElement>('[data-workbench-panel-row]')",
      "root.querySelector<HTMLElement>('[data-workbench-panel-group-head]')",
      "root.querySelector<HTMLElement>('[data-workbench-problems-filter-input]')",
      "root.querySelector<HTMLElement>('[data-workbench-panel-tab=\"problems\"]')",
    ];
    const seq = bp.indexOf(order[0]);
    expect(seq, '首条问题').toBeGreaterThan(-1);
    for (let i = 1; i < order.length; i += 1) {
      const at = bp.indexOf(order[i]);
      expect(at, `第 ${i + 1} 落点`).toBeGreaterThan(seq);
    }
    expect(bp, '全在面板根内找（⛔ 全文档乱抓）').toContain('const root = rootRef.current;');
    expect(bp).toContain('ref={rootRef} className="vv-bp" data-workbench-panel-root');
  });

  it('请求消费：tab 是 problems 才动＋消费即归零', () => {
    expect(bp).toContain("if (!focusRequest || tab !== 'problems') return;");
    expect(bp).toContain('target?.focus();');
    expect(bp).toContain('onFocusRequestHandled?.();');
  });
});

describe('R667j ②：IdeShell 请求源', () => {
  const shell = read('src/app/IdeShell.tsx');

  it('状态栏点击＝开面板＋切问题 tab＋请求 +1', () => {
    expect(shell).toContain('const [panelFocusRequest, setPanelFocusRequest] = useState(0);');
    expect(shell).toContain('setPanelFocusRequest((n) => n + 1);');
  });

  it('请求下行＋消费归零（⛔ 下次从别处开面板又抢焦）', () => {
    expect(shell).toContain('focusRequest={panelFocusRequest} onFocusRequestHandled={() => setPanelFocusRequest(0)}');
    expect(shell, '状态栏入口仍是一颗主人').toContain('<StatusProblems onOpen={openProblemsPanel} />');
  });
});

describe('R667j ③：焦点落点有皮', () => {
  const css = read('src/app/ide.css');

  it('问题行与组头都吃 :focus 主题描边（程序化 focus 在鼠标模态下也要亮）', () => {
    expect(css).toContain('.vv-bp-row:focus, .vv-bp-row:focus-within { outline: 1px solid var(--ide-accent);');
    expect(css).toContain('.vv-bp-group-head:focus { outline: 1px solid var(--ide-accent);');
  });
});
