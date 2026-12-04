import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667pu：命令面板空清单仍有 option', () => {
  it('零结果用禁用的 Command.Item 状态行，不再留空 listbox', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/CommandPalette.tsx'), 'utf8');
    expect(s).toContain('groups.length === 0');
    expect(s).toContain('<Command.Item value="__vv-palette-empty" disabled className="vv-palette-empty-item">');
    expect(s).not.toContain('<Command.Empty>');
    const css = readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8');
    expect(css).toContain('.vv-palette [cmdk-item].vv-palette-empty-item');
  });
});
