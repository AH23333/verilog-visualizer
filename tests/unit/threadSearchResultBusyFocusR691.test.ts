import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R691：会话搜索结果忙碌期不夺焦', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

  it('结果行用 aria-disabled，不挂原生 disabled', () => {
    const at = source.indexOf('data-workbench-ai-thread-result=');
    const block = source.slice(at, at + 700);
    expect(block).toContain('aria-disabled={blocked || undefined}');
    expect(block).not.toContain('disabled={blocked}');
  });

  it('blocked 时点击短路，焦点留在结果行', () => {
    expect(source).toContain('if (!blocked) { onSelect(meta.id); closePanel(); }');
  });
});
