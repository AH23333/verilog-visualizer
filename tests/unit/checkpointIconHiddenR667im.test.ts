import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/CheckpointDock.tsx'), 'utf8');

describe('R667im：检查点入口图标对屏读隐藏', () => {
  it('codicon 装饰 aria-hidden', () => {
    expect(src()).toContain('codicon codicon-history" aria-hidden="true"');
  });
});
