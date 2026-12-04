import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(__dirname, '../..');
const app = (): string => readFileSync(resolve(root, 'src/canvas/CanvasApp.tsx'), 'utf8').replace(/\r\n/g, '\n');
const css = (): string => readFileSync(resolve(root, 'src/index.css'), 'utf8').replace(/\r\n/g, '\n');

describe('R848：窄宽画布提示条不再被首页/上一版压住两端', () => {
  it('提示条顶位吃变量，缺省仍是 8px', () => {
    const src = app();
    expect(src).toContain("top: 'var(--vv-canvas-notice-top, 8px)'");
  });

  it('独立页 460 以下把提示条下移到角标底缘之下，壳内豁免', () => {
    const c = css();
    expect(c).toContain('@media (max-width: 460px)');
    expect(c).toContain("body:not([data-ide-shell='1']) [data-canvas-notice] { --vv-canvas-notice-top: 42px; }");
  });
});
