import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R756：层次结构空态进入 live region', () => {
  it('画布删空后「画布为空」被播报', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/components/SandboxSidebar.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toMatch(/<div role="status" style=\{\{ fontSize: 'var\(--fs-xs\)'[^}]*\}\}>\{t\('画布为空'\)\}/);
  });
});
