import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = (): string => readFileSync(resolve(process.cwd(), 'src/components/ContextMenu.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R927：右键菜单长标题/长项文本截断后无全名', () => {
  it('菜单抬头 span 挂完整 title，省略号布局不变', () => {
    const s = source();
    expect(s).toContain('title={title}');
    expect(s).toContain("fontSize: 'var(--fs-xs)', fontWeight: 600, minWidth: 0, overflow: 'hidden'");
  });

  it('菜单项标签挂自身全文 title，快捷键位仍可收缩', () => {
    const s = source();
    expect(s).toContain('<span title={item.label} style={{ minWidth: 0, overflow: \'hidden\', textOverflow: \'ellipsis\', whiteSpace: \'nowrap\' }}>{item.label}</span>');
    expect(s).toContain("flex: 'none', color: 'var(--text-muted)', fontSize: 'var(--fs-xs)'");
  });
});
