import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/canvas/SettingsPanel.tsx'), 'utf8');

describe('R667ka：设置读取失败三处即时播报', () => {
  it('配置/授权/工具范围读失败均为 alert', () => {
    const s = src();
    expect(s).toContain("{cfg.sourceError ? <div role=\"alert\"");
    expect(s).toContain("{st.grants.readError ? <div role=\"alert\"");
    expect(s).toContain("{st.override.readError ? <div role=\"alert\"");
  });
});
