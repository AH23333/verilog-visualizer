import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/canvas/SettingsPanel.tsx'), 'utf8');

describe('R667jx：画布设置面板具名与写入回执', () => {
  it('窗口打开方式下拉有可读名', () => {
    expect(src()).toContain("aria-label={t('{key} 打开方式', { key: s.key })}");
  });
  it('三处「被拒」回执为 alert，语言写入成功为 status', () => {
    expect(src()).toContain('data-testid="set-window-why" role="alert"');
    expect(src()).toContain('data-testid="eset-why" role="alert"');
    expect(src()).toContain('data-testid={`set-err-${k}`} role="alert"');
    expect(src()).toContain('data-testid="set-lang-applied" role="status"');
  });
});
