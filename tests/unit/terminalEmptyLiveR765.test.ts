import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R765：终端空会话提示进入 live region', () => {
  it('最后一颗会话关掉后「没有会话了」被播报', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/TerminalPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toContain('className="vv-term-gate" data-workbench-terminal-empty role="status" aria-live="polite"');
  });
});
