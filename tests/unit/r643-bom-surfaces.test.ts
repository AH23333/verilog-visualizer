// R643：BOM 静默退化面七修源钉册（纪律＝r636/r639 薄面源钉＋㊳ 尺按代码原文形收紧）。
// 病灶共同形：盘读/外部 JSON.parse 不剥 BOM → 炸（sandboxLoad）/静默退默认（apiOverlay、
// bindingRows）/谎报坏档（compileClosure、circuitsEdit/Patch、bindingMenu）。
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(__dirname, '../..');
const src = (rel: string) => readFileSync(resolve(ROOT, rel), 'utf8');

describe('R643 BOM 七修面（源钉）', () => {
  const sites: Array<[string, string, RegExp]> = [
    ['src/lib/sandboxLoad.ts', '开档主通道＝.djs 裸 parse 炸', /JSON\.parse\(json\.replace\(\/\^\\uFEFF\/, ''\)\)/],
    ['shared/apiOverlay.ts', 'api.json 静默退默认账', /JSON\.parse\(text\.replace\(\/\^\\uFEFF\/, ''\)\)/],
    ['shared/compileClosure.ts', '部件档谎报 UNRESOLVED_REF', /JSON\.parse\(ptext\.replace\(\/\^\\uFEFF\/, ''\)\)/],
    ['shared/circuitsEdit.ts', '.circuits 假 PARSE_ERROR（edit）', /JSON\.parse\(text\.replace\(\/\^\\uFEFF\/, ''\)\)/],
    ['shared/circuitsPatch.ts', '.circuits 假 PARSE_ERROR（patch）', /JSON\.parse\(text\.replace\(\/\^\\uFEFF\/, ''\)\)/],
    ['src/app/bindingMenu.ts', '绑定表谎报非法 JSON', /JSON\.parse\(text\.replace\(\/\^\\uFEFF\/, ''\)\)/],
    ['src/app/bindingRows.ts', '.djs 实例 tally 静默清零', /JSON\.parse\(jsonText\.replace\(\/\^\\uFEFF\/, ''\)\)/],
  ];
  for (const [file, face, re] of sites) {
    it(`${file}——${face}`, () => {
      expect(src(file)).toMatch(re);
    });
  }

  it('算术语义自证：BOM 首剥后 parse 正常，⛔ 不伤无 BOM 旧形与非首 BOM 正文', () => {
    const doc = '{"cells":[]}';
    expect(JSON.parse(('\ufeff' + doc).replace(/^﻿/, ''))).toEqual({ cells: [] });
    expect(JSON.parse(doc.replace(/^﻿/, ''))).toEqual({ cells: [] });
    expect(() => JSON.parse('{' + '\ufeff"x":1}')).toThrow();   // 正文中间的 BOM 不豁免＝JSON 本就非法
  });

  it('正本 jsonc.ts 多颗 BOM 全剥形零回归（尺源对账）', () => {
    expect(src('shared/jsonc.ts')).toContain('while (text.charCodeAt(0) === 0xfeff) text = text.slice(1)');
  });
});
