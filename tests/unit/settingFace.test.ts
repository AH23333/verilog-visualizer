/**
 * R589（H）钉：设置面枚举项——自家 `verilogViz.language` 念人话，**宿主命名空间那两颗照旧念原码**。
 * 立案（真窗＋源码）：`SettingsPanel.tsx` 的 `Control()` 那句 `if (spec.enumOf)` 不分 type ⇒
 * `language`（`type:'string'`＋`enumOf:['auto','zh-CN','en']`，`shared/hostConfig.ts` 的 `VV_WRITE_ONLY`）
 * 也走 `<option>{String(o)}</option>`＝裸码上屏。
 * 边界（⛔ 为改而改）：`window.openFoldersInNewWindow/openFilesInNewWindow` 的 `on/off/prompt`、
 * `files.autoSave` 的 `off/onFocusChange/afterDelay`、`editor.wordWrap` 的 `off/on`＝VS Code 自家原词，
 * 翻了反而与 settings.json／官方文档对不上（同名两义那族纪律）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { enumFace } from '../../src/canvas/settingFace';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};

describe('R589（H）：语言那颗念人话', () => {
  it('三项都有脸，且脸里保留原码（用户照 settings.json 对得上号）', () => {
    expect(enumFace('language', 'auto')).toBe('自动（跟随宿主）');
    expect(enumFace('language', 'zh-CN')).toBe('简体中文 (zh-CN)');
    expect(enumFace('language', 'en')).toBe('English (en)');
  });

  it('名册外冒出来的值⛔ 编脸＝照实念原码', () => {
    expect(enumFace('language', 'fr')).toBe('fr');
    expect(enumFace('language', '')).toBe('');
  });

  it('宿主命名空间那几族＝原码即脸（⛔ 顺手全翻）', () => {
    for (const v of ['on', 'off', 'prompt']) {
      expect(enumFace('window.openFoldersInNewWindow', v), '开窗模式被翻了').toBe(v);
      expect(enumFace('window.openFilesInNewWindow', v)).toBe(v);
    }
    for (const v of ['off', 'onFocusChange', 'afterDelay']) expect(enumFace('files.autoSave', v), 'autoSave 被翻了').toBe(v);
    for (const v of ['off', 'on']) expect(enumFace('editor.wordWrap', v), 'wordWrap 被翻了').toBe(v);
  });
});

describe('R589（H）：接线与词条', () => {
  const sp = read('src/canvas/SettingsPanel.tsx');

  it('下拉文案走 enumFace，而 value 照旧＝原码（写回链只认它）', () => {
    expect(sp).toContain("import { enumFace } from './settingFace';");
    expect(sp, 'option 文案没走脸').toContain('{enumFace(spec.key, String(o))}');
    expect(sp, 'value 被动＝写回必挂').toContain('<option key={String(o)} value={String(o)}>');
  });

  it('译文⛔ 冻在模块常量（R584「不随档翻新」那族）＝渲染期现算', () => {
    const face = read('src/canvas/settingFace.ts');
    expect(face, '把 t() 结果存成常量＝换档不翻新').not.toMatch(/const [A-Z_]+[^=\n]*=\s*\{[^}]*t\('/);
    expect(face).toMatch(/export function enumFace\(key: string, value: string\): string \{\s*if \(key !== 'language'\) return value;/);
  });

  it('三颗新词条进表（⛔ en 壳看见整片中文）', () => {
    const en = read('src/i18n/en.ts');
    for (const k of ["'自动（跟随宿主）'", "'简体中文 (zh-CN)'", "'English (en)'"]) {
      expect(en, `en.ts 缺词条：${k}`).toContain(k);
    }
  });
});
