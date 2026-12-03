import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/canvas/SettingsPanel.tsx'), 'utf8');

describe('R667kl：编辑器设置行控件具名', () => {
  it('开关/下拉/草稿都接行面文案', () => {
    const s = src();
    expect(s).toContain('data-testid={`eset-${s.key}`} aria-label={ESET_LABELS[s.key] ?? s.key}');
    expect(s).toContain('label={ESET_LABELS[s.key] ?? s.key}');
    expect(s).toContain('aria-label={label}');
  });
});
