import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = (): string =>
  readFileSync(resolve(process.cwd(), 'src/app/AgentComposerControls.tsx'), 'utf8');

describe('R667vf：移除附件后的焦点交接不依赖 rAF 必有', () => {
  it('没有 requestAnimationFrame 时退回微任务', () => {
    const s = src();
    expect(s).toContain("typeof requestAnimationFrame === 'function'");
    expect(s).toContain('queueMicrotask');
    expect(s).toContain('typeof root.querySelector !== \'function\'');
  });

  it('有 rAF 的宿主仍走 rAF（时序不变）', () => {
    const s = src();
    const at = s.indexOf('const schedule = typeof requestAnimationFrame');
    expect(s.slice(at, at + 240)).toContain('? requestAnimationFrame');
  });
});
