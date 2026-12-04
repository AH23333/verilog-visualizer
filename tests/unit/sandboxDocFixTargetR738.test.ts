import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R738：同名兜底横幅的「写全配置」回到 24px 点击地板', () => {
  const src = (): string => readFileSync(resolve(process.cwd(), 'src/components/SandboxCanvas.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('写全配置按钮不再用 2px 竖内边距', () => {
    const s = src();
    expect(s).not.toContain("color: 'inherit', padding: '2px 8px'");
    expect(s).toContain('minHeight: 24, padding: \'0 8px\', fontSize: \'inherit\'');
  });
});
