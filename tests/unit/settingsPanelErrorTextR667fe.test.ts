import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/canvas/SettingsPanel.tsx'), 'utf8');

describe('R667fe：设置面板错误收口 errorText', () => {
  it('读设置失败走 errorText', () => {
    expect(src()).toContain('.catch((e) => setErr(errorText(e, 200)))');
  });

  it('逐键写回被拒走 errorText', () => {
    const s = src();
    expect(s).toContain('[key]: errorText(e, 200)');
    expect(s).not.toContain('String((e as Error)?.message ?? e)');
  });
});
