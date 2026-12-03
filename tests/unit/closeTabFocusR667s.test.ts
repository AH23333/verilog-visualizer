/**
 * R667s（c41）：关活动源码格后的焦点回位。
 *  旧形 onDidRemovePanel 只入已关格栈/MRU/预览旗；鼠标点 tab 关闭钮后 activeElement=BODY，
 *  即便还剩另一颗源码格——键盘输入无处可去。VS Code 关活动编辑器后焦点落剩余活动编辑器。
 *  修形：关格下一拍若焦点落 body/断链，把焦还给剩余活动 src 格（按 activePanel path 现查）。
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

describe('R667s：onDidRemovePanel 焦点回位接线', () => {
  it('关格后下一拍只收 body/断链，剩余活动 src 格回焦', () => {
    const shell = read('src/app/IdeShell.tsx');
    expect(shell).toContain('window.setTimeout(() => {');
    expect(shell).toContain('const lost = !ae || ae === document.body || ae === document.documentElement || !ae.isConnected;');
    expect(shell).toContain('if (!lost) return;');
    expect(shell).toContain('if (!active || !active.id.startsWith(\'src:\')) return;');
    expect(shell).toContain('setActiveSourcePanel(active.id);');
    expect(shell).toContain('focusActiveEditor(path);');
  });
});
