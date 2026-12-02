/**
 * R667k（c33）：转到行入口的指针/键盘闭环。
 *  ① 旧形进框空值＋空选区——VS Code Ctrl+G 预填当前行并整段选中，键入即替换；
 *  ② 鼠标点状态栏 Ln/Col 后，quick-input 关掉把焦点还回状态栏钮——VS Code 同款应回编辑器。
 * 尺法：quickInput 单例 headless 验 value；焦点行为走桌面 CDP 幕验（见 c33-progress.md）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { gotoLineInteractive } from '../../src/app/gotoLine';
import {
  registerSourceEditor, unregisterSourceEditor, setActiveSourcePanel,
} from '../../src/app/workbenchFocus';
import { getActiveRequest, finishRequest } from '../../src/app/quickInput/quickInputService';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};

describe('R667k ①：转到行预填当前行', () => {
  const goto = read('src/app/gotoLine.ts');

  it('输入请求带 value＝当前行（⛔ 空框）', () => {
    expect(goto).toContain('const cur = currentFocusCursor();');
    expect(goto).toContain('value: String(cur.line),');
    expect(goto, '⛔ 旧臂 currentFocus（只要 path 不保证 cursor 臂）').not.toContain("import { currentFocus,");
  });

  it('运行档：cursor 行 7 ⇒ 请求 value "7"（selectBasename 缺省＝整段选中）', async () => {
    registerSourceEditor('src:k1', {
      path: () => 'k.v', selection: () => null,
      cursor: () => ({ line: 7, column: 2 }), lineCount: () => 99,
      revealLine: () => undefined,
    });
    setActiveSourcePanel('src:k1');
    const p = gotoLineInteractive();
    const req = getActiveRequest();
    expect(req?.kind).toBe('input');
    if (req && req.kind === 'input') {
      expect(req.o.value).toBe('7');
      expect(req.o.selectBasename).toBeUndefined();   // 缺省 true → 无扩展名时选整段
    }
    if (req) finishRequest(req, undefined);
    await p;
    unregisterSourceEditor('src:k1');
  });
});

describe('R667k ②：状态栏 Ln/Col 鼠标点不抢焦', () => {
  const bar = read('src/app/StatusBar.tsx');
  const cursorBlock = bar.slice(bar.indexOf('export function StatusCursor'), bar.indexOf('export function StatusProblems'));

  it('onMouseDown preventDefault：焦点留编辑器，弹框关掉还焦编辑器', () => {
    expect(cursorBlock).toContain('onMouseDown={keepEditorFocus}');
    expect(bar).toContain('const keepEditorFocus = (e: ReactMouseEvent<HTMLButtonElement>): void => { e.preventDefault(); };');
    expect(cursorBlock, 'click 照开（⛔ 把按钮点死）').toContain('onClick={() => { void gotoLineInteractive(); }}');
  });
});

describe('R667k ③：QuickInput 遮罩是压暗层不是不透明墙', () => {
  const css = read('src/index.css');

  it('--bg-overlay 为半透明黑（⛔ editorWidget 不透明底）', () => {
    expect(css).toContain('--bg-overlay: rgba(0, 0, 0, 0.45);');
    expect(css, '⛔ 回退到 editorWidget-background 当遮罩').not.toContain('--bg-overlay: var(--vscode-editorWidget-background');
  });
});
