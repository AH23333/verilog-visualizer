/**
 * R667m（c35）：语言选择器名册补齐——JSON／TOML(INI)／Markdown 当前语言必须在列。
 *  旧形 LANGUAGE_CHOICES 只有 verilog/systemverilog/plaintext；打开 JSON 档时选择器高亮 Verilog，
 *  且切走后无法切回 JSON（档位校验也拒收 json/ini/markdown 覆盖）。
 * 尺法：名册精确断言＋headless picker 的 items/activeId；桌面幕验见 c35-progress.md。
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { LANGUAGE_CHOICES, pickLanguageInteractive } from '../../src/app/editorPrefs';
import { getActiveRequest, finishRequest } from '../../src/app/quickInput/quickInputService';
import {
  registerSourceEditor, unregisterSourceEditor, setActiveSourcePanel,
} from '../../src/app/workbenchFocus';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};

describe('R667m ①：语言名册覆盖 langOf 的全部语言', () => {
  it('六档：Verilog／SystemVerilog／纯文本／Markdown／JSON／TOML/INI', () => {
    expect([...LANGUAGE_CHOICES]).toEqual(['verilog', 'systemverilog', 'plaintext', 'markdown', 'json', 'ini']);
  });

  it('覆盖档校验吃同一份名册（json/ini/markdown 覆盖可持久）', () => {
    const prefs = read('src/app/editorPrefs.ts');
    expect(prefs).toContain("return typeof v === 'string' && (LANGUAGE_CHOICES as readonly string[]).includes(v) ? v : null;");
  });
});

describe('R667m ②：JSON 档打开语言选择器——当前 JSON 在列且预选', () => {
  it('运行档：items 含 json，activeId＝json，description 标（当前）', async () => {
    registerSourceEditor('src:l35', {
      path: () => 'tauri.conf.json', selection: () => null,
      language: () => 'json', setLanguage: vi.fn(),
    });
    setActiveSourcePanel('src:l35');
    const p = pickLanguageInteractive();
    const req = getActiveRequest();
    expect(req?.kind).toBe('pick');
    if (req && req.kind === 'pick') {
      expect(req.o.activeId).toBe('json');
      const ids = req.o.items.map((it) => it.id);
      expect(ids).toContain('json');
      expect(ids).toContain('ini');
      expect(ids).toContain('markdown');
      const json = req.o.items.find((it) => it.id === 'json');
      expect(json?.description).toBeTruthy();   // 「（当前）」
    }
    if (req) finishRequest(req, undefined);
    await p;
    unregisterSourceEditor('src:l35');
  });
});
