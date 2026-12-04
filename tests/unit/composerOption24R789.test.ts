import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R789：composer 权限/模型菜单选项 24px 点击地板', () => {
  it('选项行带 minHeight: 24', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/AgentComposerControls.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toContain("padding: '3px 6px', minHeight: 24, borderRadius: 3");
  });
});
