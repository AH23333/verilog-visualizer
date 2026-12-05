/**
 * R933：280 档底面板头部宽 232，三颗 tab 原需 245——Terminal 右缘 293 越过视口 13px，
 * 末段被裁且横滚条不可见。修：窄容器里 tab 内距 10→8、间距 6→4，三颗 229 全进 232。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8').replace(/\r\n/g, '\n');

describe('R933：窄档底面板 tab 不越界', () => {
  it('窄容器收 tab 内距与间距', () => {
    const at = css.indexOf('@container vv-bp (max-width: 560px)');
    expect(at).toBeGreaterThan(-1);
    const block = css.slice(at, at + 900);
    expect(block).toContain('.vv-bp-tab { padding: 0 8px; gap: 4px; }');
  });
});
