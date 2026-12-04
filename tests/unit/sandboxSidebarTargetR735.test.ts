import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R735：沙盒侧栏分组与部件行回到 24px 点击地板', () => {
  const src = (): string => readFileSync(resolve(process.cwd(), 'src/components/SandboxSidebar.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('分组头与逻辑门行不再用 2–3px 竖内边距压成小目标', () => {
    const s = src();
    expect(s).not.toContain("padding: '2px 4px'");
    expect(s).not.toContain("padding: '3px 6px'");
    expect((s.match(/minHeight: 24/g) ?? []).length).toBeGreaterThanOrEqual(4);
  });

  it('部件删除×给足 24×24，DRC 定位行也不低于 24px', () => {
    const s = src();
    expect(s).toContain('width: 24, height: 24, display: \'grid\'');
    expect(s).toContain("minHeight: 24, display: 'flex'");
  });
});
