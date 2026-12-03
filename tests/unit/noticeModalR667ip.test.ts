import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/StatusBar.tsx'), 'utf8');

describe('R667ip：通知中心声明模态', () => {
  it('Tab 环在面板内绕，role=dialog 补 aria-modal', () => {
    expect(src()).toContain('role="dialog" aria-modal="true" aria-label={t(\'通知\')}');
  });
});
