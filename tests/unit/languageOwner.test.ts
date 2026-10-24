import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolveLanguage, languageToken, safeLocaleToken } from '../../shared/languageOwner';

/** 词表的**正本**是 `contributes.configuration`（⛔ 在本测试里手打一份名单＝第五份说明书，#124/#150 那族）。 */
const ENUM: string[] = JSON.parse(readFileSync('extension/package.json', 'utf8'))
  .contributes.configuration.properties['verilogViz.language'].enum as string[];

describe('R200／束20／#158：`verilogViz.language` 的那颗主人', () => {
  it('①contributes 里 enum 的每颗都⛔ 被判成"不认识"（默认值 `auto` 一开机就点名＝常驻噪音）', () => {
    for (const e of ENUM) {
      const d = resolveLanguage(e, 'en');
      expect(d.ignored, `enum 里的「${e}」被主人当成不认识：${JSON.stringify(d)}`).toBeNull();
    }
    expect(ENUM).toContain('auto');   // 现读：这颗就是 default——它必须走"没说"那一档
  });

  it('②工程设置优先：显式那一档盖过 IDE 显示语言，且 source 说得出是谁定的', () => {
    expect(resolveLanguage('zh-CN', 'en')).toEqual({ value: 'zh-CN', source: 'projectSetting', ignored: null });
    expect(resolveLanguage('en', 'zh-CN')).toEqual({ value: 'en', source: 'projectSetting', ignored: null });
  });

  it('③归一吃下大小写／`_`／地区后缀（交出去的形状＝前端 normalizeLocale 认的那两档）', () => {
    expect(languageToken('zh')).toBe('zh-CN');
    expect(languageToken(' ZH_cn ')).toBe('zh-CN');
    expect(languageToken('en-US')).toBe('en');
    expect(languageToken('zh-TW')).toBe('zh-CN');
    expect(languageToken('zh-Hant-TW')).toBe('zh-CN');   // 真形状：语族＋文字＋地区三段（BCP 47）
    expect(languageToken('EN_gb')).toBe('en');
    expect(languageToken('zh;en')).toBeNull();           // 两颗粘在一起＝不是合法 tag，交回"不认识"
    expect(languageToken('zh_')).toBeNull();             // 尾随分隔符⛔ 算一挡
  });

  it('④写了而⛔ 认的：回落宿主显示语言**并把原文带出来**（⛔ 静默丢掉用户显式写的东西）', () => {
    const d = resolveLanguage('fr', 'en');
    expect(d.value).toBe('en');
    expect(d.source).toBe('hostDisplay');
    expect(d.ignored).toBe('fr');
    expect(resolveLanguage('fr', undefined).source).toBe('none');
    expect(resolveLanguage('fr', undefined).value).toBeNull();
  });

  it('⑤"没说"的四种形状（`auto`／空串／空格／非字符串）都走宿主显示语言，⛔ 进 projectSetting 那一档', () => {
    for (const raw of ['auto', 'AUTO', '', '   ', undefined, null, 42, {}]) {
      const d = resolveLanguage(raw, 'zh-CN');
      expect(d.source, `${String(raw)} 该算"没说"：${JSON.stringify(d)}`).toBe('hostDisplay');
      expect(d.value).toBe('zh-CN');
      expect(d.ignored).toBeNull();
    }
    expect(resolveLanguage(undefined, undefined)).toEqual({ value: null, source: 'none', ignored: null });
  });

  it('⑥写入点闸：⛔ 引号／尖括号／超长串进 HTML 属性（那颗值现在来自工程文件）', () => {
    expect(safeLocaleToken('"><script/x>')).toBeNull();
    expect(safeLocaleToken('zh-CN" onload="x')).toBeNull();
    expect(safeLocaleToken('en<script>')).toBeNull();          // 无引号也⛔ 放行：标签字符本身就在名单外
    expect(safeLocaleToken('a'.repeat(21))).toBeNull();
    expect(safeLocaleToken('zh CN')).toBeNull();               // 中间空格＝两颗东西粘在一起
    expect(safeLocaleToken(undefined)).toBeNull();
    expect(safeLocaleToken('EN-US')).toBe('en-us');            // 干净串＝原样小写交出去（分档语义留给 normalizeLocale）
    expect(safeLocaleToken(' ja ')).toBe('ja');
    expect(safeLocaleToken('zh-CN')).toBe('zh-cn');
  });

  it('⑦消费者在场（摘掉调用点这颗就得红）：两壳各读一次的那族⛔ 靠注释保证', () => {
    const assets = readFileSync('extension/src/webviewAssets.ts', 'utf8');
    const html = readFileSync('extension/src/html.ts', 'utf8');
    expect(assets).toContain('resolveLanguage(');
    expect(assets).toContain("getConfiguration('verilogViz').get('language')");
    expect(html).toContain('safeLocaleToken(input.locale)');
    expect(html).not.toContain("String(input.locale).trim().toLowerCase()");   // 那颗未洗的旧写法⛔ 回来
  });
});
