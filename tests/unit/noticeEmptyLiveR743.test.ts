import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R743：通知中心清空后空态进入 live region', () => {
  const src = (): string => readFileSync(resolve(process.cwd(), 'src/app/StatusBar.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('「没有通知」不再是清空后不播报的死文字', () => {
    expect(src()).toMatch(/data-workbench-notice-empty role="status" aria-live="polite"/);
  });
});
