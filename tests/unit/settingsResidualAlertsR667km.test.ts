import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/canvas/SettingsPanel.tsx'), 'utf8');

describe('R667km：设置页残余错误播报', () => {
  it('不支持语言与审计写入错误均为 alert', () => {
    const s = src();
    expect(s).toContain('data-testid="set-lang-ignored" role="alert"');
    expect(s).toContain("{st.audit.lastError ? <div role=\"alert\"");
  });
});
