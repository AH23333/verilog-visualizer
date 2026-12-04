import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R682：终端门三颗忙碌期不夺焦', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/TerminalPanel.tsx'), 'utf8');

  it('启用/打开设置/重试三颗都用 aria-disabled', () => {
    expect((source.match(/aria-disabled=\{enabling \|\| undefined\}/g) ?? []).length).toBe(3);
    expect(source).not.toContain('disabled={enabling}');
  });

  it('忙碌时另外两颗点击短路；启用本身有 enablingRef 闸', () => {
    expect(source).toContain('if (enablingRef.current) return;');
    expect(source).toContain('if (!enabling) requestIdeOpen({ kind: \'src\', path: \'.vscode/settings.json\' });');
    expect(source).toContain('if (!enabling) reopen();');
  });
});
