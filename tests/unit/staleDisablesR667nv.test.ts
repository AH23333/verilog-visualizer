import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667nv：摘除三条失效的 eslint 抑制指令', () => {
  it('三处已无告警的 exhaustive-deps 抑制不再占位', () => {
    const shell = readFileSync(resolve(process.cwd(), 'src/app/IdeShell.tsx'), 'utf8');
    const sandbox = readFileSync(resolve(process.cwd(), 'src/components/SandboxCanvas.tsx'), 'utf8');
    expect(shell).not.toContain('eslint-disable-next-line react-hooks/exhaustive-deps -- effect [diffOpen]');
    expect(shell).not.toContain('eslint-disable-next-line react-hooks/exhaustive-deps -- status?.projectRoot');
    expect(sandbox).not.toContain('eslint-disable-next-line react-hooks/exhaustive-deps -- 动态读 store');
  });
});
