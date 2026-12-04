import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667pw：命令面板对话框内含 main 地标', () => {
  it('面板内容包在 <main>，背景 inert 时页面仍有主地标', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/CommandPalette.tsx'), 'utf8');
    expect(s).toContain('<main className="vv-palette-main">');
    expect(s).toContain('</main>');
    expect(s.indexOf('<main className="vv-palette-main">')).toBeLessThan(s.indexOf('<Command.List'));
  });
});
