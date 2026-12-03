import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('R667bf 问题零计数不谎报已按下', () => {
  it('错误/警告计数为 0 时 aria-pressed 不得为 true', () => {
    const s = read('src/app/BottomPanel.tsx');
    expect(s).toContain('aria-pressed={counts.errors > 0 && view.showErrors}');
    expect(s).toContain('aria-pressed={counts.warnings > 0 && view.showWarnings}');
    expect(s).not.toContain('aria-pressed={view.showErrors}');
    expect(s).not.toContain('aria-pressed={view.showWarnings}');
  });
});
