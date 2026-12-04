import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('R667aw 问题面板零计数不装徽章', () => {
  it('零计数灰掉并禁用，开态样式只在有数时挂', () => {
    const s = read('src/app/BottomPanel.tsx');
    expect(s).toContain("view.showErrors && counts.errors > 0 ? ' vv-bp-filter-sev-on' : ''");
    expect(s).toContain("counts.errors === 0 ? ' vv-bp-filter-sev-zero' : ''");
    expect(s).toContain('aria-disabled={counts.errors === 0 || undefined}');
    expect(s).toContain('aria-disabled={counts.warnings === 0 || undefined}');
    expect(s).toContain("if (counts.errors > 0) toggleProblemsSeverity('error')");
    expect(s).toContain("if (counts.warnings > 0) toggleProblemsSeverity('warning')");
    const css = read('src/app/ide.css');
    expect(css).toContain(".vv-bp-filter-sev:disabled, .vv-bp-filter-sev[aria-disabled='true'], .vv-bp-filter-sev-zero { opacity: 0.45;");
  });
});
