import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/MruOverlay.tsx'), 'utf8');

describe('R667iq：MRU 文件图标对屏读隐藏', () => {
  it('codicon 装饰 aria-hidden', () => {
    expect(src()).toContain('codicon codicon-file" aria-hidden="true"');
  });
});
