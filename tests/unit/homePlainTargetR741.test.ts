import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R741：首页文字链按钮回到 24px 点击地板', () => {
  const css = (): string => readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8').replace(/\r\n/g, '\n');

  it('.vv-welcome .plain 同时是 inline-flex、垂直居中且不低于 24px', () => {
    const s = css();
    expect(s).toContain('.vv-welcome .plain { display: inline-flex; align-items: center; min-height: 24px;');
    expect(s).not.toContain('.vv-welcome .plain { background: none;');
  });
});
