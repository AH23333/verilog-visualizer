import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R742：检查点空态进入 live region', () => {
  const src = (): string => readFileSync(resolve(process.cwd(), 'src/app/CheckpointInbox.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('空态不再是读屏不播报的死文字', () => {
    const s = src();
    expect(s).toMatch(/data-vv-cp-empty="" role="status" aria-live="polite"/);
  });
});
