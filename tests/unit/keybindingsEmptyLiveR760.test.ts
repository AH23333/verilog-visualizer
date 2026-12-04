import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R760：快捷键搜索空态进入 live region', () => {
  it('过滤无命中时「没有匹配的快捷键」被播报', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/KeybindingsView.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toContain('className="ide-kb-empty" colSpan={5} role="status"');
  });
});
