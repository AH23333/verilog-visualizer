import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/TerminalPanel.tsx'), 'utf8');

describe('R667je：终端起不来报警', () => {
  it('dead 态错误句 role=alert，门禁启用失败也仍是 alert', () => {
    const s = src();
    expect(s).toContain(`<p role="alert">{t('终端起不来：{msg}', { msg: err })}</p>`);
    expect(s).toContain('data-workbench-terminal-enable-error');
    expect((s.match(/role="alert"/g) ?? []).length).toBeGreaterThanOrEqual(2);
  });
});
