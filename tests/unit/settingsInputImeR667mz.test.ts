import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667mz：设置项输入让位输入法', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/canvas/SettingsPanel.tsx'), 'utf8');

  it('两处设置输入 Enter 失焦前都判组合态', () => {
    const guarded = src.match(/if \(e\.key === 'Enter' && !imeComposing\(e\.nativeEvent\)\) \(e\.target as HTMLInputElement\)\.blur\(\);/g) ?? [];
    expect(guarded.length).toBe(2);
    expect(src).not.toMatch(/onKeyDown=\{\(e\) => \{ if \(e\.key === 'Enter'\) \(e\.target/);
  });
});
