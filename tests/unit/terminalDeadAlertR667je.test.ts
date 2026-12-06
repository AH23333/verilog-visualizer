import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/TerminalPanel.tsx'), 'utf8');

describe('R1040：终端起不来报警', () => {
  it('dead 态与门禁启用失败都走统一错误卡（IdeError 自带 role=alert）', () => {
    const s = src();
    expect(s).toContain("<IdeError error={err} context=\"problem\" title={t('终端起不来')}");
    expect(s).toContain('data-workbench-terminal-enable-error');
    expect((s.match(/<IdeError /g) ?? []).length).toBeGreaterThanOrEqual(2);
  });
});
