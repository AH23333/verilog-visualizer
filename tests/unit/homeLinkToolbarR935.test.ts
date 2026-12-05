/**
 * R935：独立画布页「‹ 首页」fixed 角标（左 10、宽 62.2）压住工具条左端，
 * Recompile 钮 x19–113 被盖掉 53px，只剩「ompile」。修：角标按实宽上报、
 * 工具条让左净空；≤360 档角标只留「‹」，净空从 72 收到 41。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const home = readFileSync(resolve(process.cwd(), 'src/components/HomeLink.tsx'), 'utf8').replace(/\r\n/g, '\n');
const app = readFileSync(resolve(process.cwd(), 'src/canvas/CanvasApp.tsx'), 'utf8').replace(/\r\n/g, '\n');
const toolbar = readFileSync(resolve(process.cwd(), 'src/canvas/CanvasToolbar.tsx'), 'utf8').replace(/\r\n/g, '\n');
const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8').replace(/\r\n/g, '\n');

describe('R935：首页角标不再压画布工具条', () => {
  it('角标按实宽上报，窄档只剩箭头', () => {
    expect(home).toContain('const ro = new ResizeObserver(report);');
    expect(home).toContain('onWidth(el.getBoundingClientRect().width)');
    expect(home).toContain('<span className="home-link-text">{t(\'首页\')}</span>');
    const at = css.indexOf('@media (max-width: 360px)');
    expect(at).toBeGreaterThan(-1);
    expect(css.slice(at, at + 220)).toContain('.home-link-exit .home-link-text { display: none; }');
  });

  it('工具条吃左净空', () => {
    expect(toolbar).toContain('reserveLeft?: number;');
    expect(toolbar).toContain('left: 8 + reserveLeft');
    expect(app).toContain('const [homeReserve, setHomeReserve] = useState(72);');
    expect(app).toContain('setHomeReserve(Math.ceil(w) + 16)');
    expect(app).toContain('reserveLeft={!embedded && homeLinkVisible() ? homeReserve : 0}');
    expect(app).toContain('<HomeLink onWidth={onHomeWidth} />');
  });
});
