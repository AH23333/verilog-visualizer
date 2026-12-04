import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R761：绑定弹窗空态进入 live region', () => {
  it('没有可绑定实例时提示被播报', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/components/SandboxFileBindingDialog.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toMatch(/celltypes\.length === 0 && \(\s*<div role="status"/);
  });
});
