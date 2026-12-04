import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667pt：命令面板背景真不可聚焦', () => {
  it('palette.open 时 #root 挂 inert，关单即撤', () => {
    const shell = readFileSync(resolve(process.cwd(), 'src/app/IdeShell.tsx'), 'utf8');
    expect(shell).toContain("if (palette.open) rootEl.setAttribute('inert', '');");
    expect(shell).toContain("return () => rootEl.removeAttribute('inert');");
  });
  it('对话框自带一级标题并用 aria-labelledby 命名', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/CommandPalette.tsx'), 'utf8');
    expect(s).toContain('aria-labelledby="vv-palette-title"');
    expect(s).toContain('<h1 id="vv-palette-title" className="vv-sr-only">');
  });
});
