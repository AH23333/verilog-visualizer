import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R766：终端默认关闭说明进入 live region', () => {
  it('gated 面开启终端说明被播报', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/TerminalPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toContain('className="vv-term-gate" data-workbench-terminal-gate role="status" aria-live="polite"');
  });
});
