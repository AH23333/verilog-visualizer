import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = (): string => readFileSync(resolve(process.cwd(), 'src/canvas/ChatPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R904 画布 ChatPanel 长后端名把关闭钮挤出面板', () => {
  it('抬头标题可收缩并带全称，后端选择与关闭钮不再被长名挤走', () => {
    const s = source();
    expect(s).toContain("flex: '1 1 0', minWidth: 0, fontWeight: 600, fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'");
    expect(s).toContain('title={speaker}');
    expect(s).toContain("flex: '0 0 110px', minWidth: 0");
    expect(s).toContain("flex: 'none', width: 24, height: 24, boxSizing: 'border-box'");
  });
});
