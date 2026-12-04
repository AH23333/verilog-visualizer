import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/SandboxSidebar.tsx'), 'utf8');

describe('R667kq：沙盒 DRC 警报播报', () => {
  it('非法连接汇总容器为 alert', () => {
    const s = src();
    // R667su：外层红框容器不再挂 role=alert，播报落在「⚠ n 处非法连接」那行；
    // 容器里还有逐条定位按钮，挂 alert 会连带播报按钮树。
    expect(s).toMatch(/border: '1px solid var\(--danger\)'[\s\S]{0,260}?<div role="alert"/);
    expect(s).toContain("t('⚠ {count} 处非法连接', { count: drc.length })");
  });
});
