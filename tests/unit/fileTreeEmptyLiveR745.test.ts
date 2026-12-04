import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R745：文件树空态进入 live region', () => {
  it('没有文件时「暂无文件」被播报，而不是静默换脸', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/components/SandboxFileTree.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toMatch(/data-sidebar-empty role="status"/);
  });
});
