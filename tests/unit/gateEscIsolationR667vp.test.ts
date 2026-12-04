import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667vp：自定义门取消 Esc 不连坐画布', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/components/SandboxToolbar.tsx'), 'utf8');

  it('门名输入框 Esc 先吃掉事件再取消', () => {
    const i = src.indexOf('data-testid="gate-name-input"');
    const handler = src.slice(src.lastIndexOf('onKeyDown=', i), i);
    expect(handler).toContain("e.key === 'Escape'");
    expect(handler.indexOf('e.stopPropagation()')).toBeLessThan(handler.indexOf('cancelSaveGate()'));
    expect(handler).toContain('e.preventDefault()');
  });
});
