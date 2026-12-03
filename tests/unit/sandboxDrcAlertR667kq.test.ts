import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/SandboxSidebar.tsx'), 'utf8');

describe('R667kq：沙盒 DRC 警报播报', () => {
  it('非法连接汇总容器为 alert', () => {
    expect(src()).toContain('<div role="alert" style={{ marginTop: 8, border: \'1px solid var(--danger)\'');
  });
});
