import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/TerminalPanel.tsx'), 'utf8');

describe('R667jd：终端面板装饰图标全部隐藏', () => {
  it('退出标记/关闭/新建/锁/错误五颗图标均 aria-hidden', () => {
    const s = src();
    for (const name of ['debug-stop', 'close', 'plus', 'lock']) {
      expect(s).toContain(`codicon-${name}" aria-hidden="true"`);
    }
    const errorCard = readFileSync(resolve(process.cwd(), 'src/app/IdeError.tsx'), 'utf8');
    expect(errorCard).toContain('codicon-error ide-error-icon" aria-hidden="true"');
    expect(s).not.toMatch(/<span className="codicon codicon-[a-z-]+" \/>/);
  });
});
