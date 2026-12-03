import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/StatusBar.tsx'), 'utf8');

describe('R667in：通知铃铛图标对屏读隐藏', () => {
  it('codicon 装饰 aria-hidden', () => {
    expect(src()).toContain('codicon codicon-bell" aria-hidden="true"');
  });
});
