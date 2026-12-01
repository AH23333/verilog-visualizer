/**
 * R236／#171：`verilogViz.*` 的**写面**名册（`VV_WRITEABLE`）与写前验证（`validateVVWrite`）。
 *
 * 为什么要有这颗档：现读到本批之前，写面问的是**折叠**名册（`VV_SPECS` 16 颗），而
 * `verilogViz.language` 早已有了真读者（`shared/languageOwner.ts`＋两壳 `getConfig` 都交 `languageRaw`）
 * ——那颗键因此在面板与 `updateConfig` 两头隐身，用户改界面语言只剩手改 `.vscode/settings.json` 一条路。
 * 更坏的一格：拿折叠去验一颗"只写不折"的键，`ignored` 恒空＝**什么值都放行**（R234 那句
 * "册子在册而实现体⛔ 问"的反面脸：实现体问了一颗管不着它的册）。
 *
 * 两头判据：`shared/hostWriteFixtures.json` 两壳同吃（这颗档吃 TS 那一半，Rust 那半在
 * `protocol.rs::write_roster_matches_shared_fixtures`）＋那颗语言键的名单按**运行时真身**比
 * `extension/package.json` 的 `contributes`（那颗档才是格式主人）。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { VV_SPECS, VV_WRITEABLE, VV_WRITE_ONLY, validateVVWrite } from '../../shared/hostConfig';

const ROOT = join(__dirname, '../..');
const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8');
const fx = JSON.parse(read('shared/hostWriteFixtures.json'));
const cases: Array<{ name: string; key: string; value: unknown; ok: boolean; why?: string; normText?: string }> = fx.cases;

describe('写面名册与写前验证（R236／#171・shared/hostWriteFixtures.json 的 TS 半颗）', () => {
  it('① 名册 ⇔ 夹具的 roster 逐颗相等（顺序也问）＋非空正件＝这把尺⛔ 聋', () => {
    const keys = VV_WRITEABLE.map((s) => s.key);
    expect(keys.length, '名册读空＝下面每一颗循环一颗都不跑').toBeGreaterThanOrEqual(16);
    expect(cases.length, '夹具只剩几案＝这把尺咬不动那张表').toBeGreaterThanOrEqual(15);
    expect(keys).toEqual(fx.roster);
  });

  it('② 写面比折面多出来的那几颗＝`VV_WRITE_ONLY`（⛔ 悄悄多一颗，也⛔ 少一颗）', () => {
    const extra = VV_WRITEABLE.map((s) => s.key).filter((k) => !VV_SPECS.some((s) => s.key === k));
    expect(extra, '折面与写面的差集变了＝要么那颗又隐身了，要么有人往折叠表里塞了颗画布读不到的').toEqual(VV_WRITE_ONLY.map((s) => s.key));
    expect(extra).toEqual(['language']);
  });

  it('③ 逐案三列：收／拒／被拒的小码，收下的那颗还要比**真要进档的字面串**', () => {
    for (const c of cases) {
      const got = validateVVWrite(c.key, c.value);
      if (c.ok) {
        expect(got.ok, `${c.name}：该收`).toBe(true);
        // `normText` 那一列才量得到"16.0 折成 16"——`norm` 两边都是同一颗 f64，比数⛔ 见分岔（名册 799 那一族）
        expect(JSON.stringify((got as { ok: true; value: unknown }).value), `${c.name}：进档的字面串`).toBe(c.normText);
      } else {
        expect(got.ok, `${c.name}：该拒`).toBe(false);
        expect((got as { ok: false; why: string }).why, c.name).toBe(c.why);
      }
    }
  });

  it('④ 那颗语言键的名单与默认值＝编辑器 declare 的那几颗（格式主人在 `package.json`，⛔ 我眼看）', () => {
    const props = JSON.parse(read('extension/package.json')).contributes.configuration.properties as
      Record<string, { enum?: unknown[]; default?: unknown }>;
    const declared = props['verilogViz.language'];
    const spec = VV_WRITE_ONLY.find((s) => s.key === 'language');
    expect(spec, '写面名册里没了那颗——它又变回"写了而⛔ 有人管"的死键').toBeDefined();
    expect(spec?.enumOf, '名单与 contributes 分家＝面板挑得出的那颗会被宿主拒').toEqual(declared.enum);
    expect(spec?.def, '默认值⛔ 同串（`auto` 被点成不认识＝一开机就报错那一族）').toBe(declared.default);
    // 整张写面名册都得在 contributes declare 过：VS Code 那颗编辑器⛔ 认的键，用户在设置界面里根本看不见
    for (const s of VV_WRITEABLE) {
      expect(props[`verilogViz.${s.key}`], `${s.key} 在 contributes 里没 declare`).toBeDefined();
    }
  });

  it('⑤ 那句拒单里的颗数由名册算：生产域⛔ 再手打「16 颗名册」，契约与英文表也⛔', () => {
    const dispatch = read('extension/src/dispatch.ts');
    expect(dispatch, '扩展壳又回到手打颗数那一格').not.toContain('16 颗名册');
    expect(dispatch, '那句⛔ 接名册＝名册一变它就谎').toContain('名册（现 ${VV_WRITEABLE.length} 颗）外的名字不能写');
    const contract = JSON.parse(read('extension/api/vv-api.defaults.json'));
    expect(contract.tools['host.updateConfig'].description, '契约那句还在承诺一颗手打的数').not.toContain('15 颗');
    expect(contract.tools['host.updateConfig'].description).toContain('写面名册');
  });

  it('⑥ 那一屏的行由名册派生：面板⛔ 再手列键名，那颗语言键有控件也有当屏换档那句', () => {
    const panel = read('src/canvas/SettingsPanel.tsx');
    expect(panel).toContain('VV_WRITEABLE');
    expect(panel, '手列那 15 行的字面量回来了＝名册加一颗而面板永远没脸（R236 现读那一格）')
      .not.toContain("['sandbox.gridSize', cfg.sandbox?.gridSize]");
    expect(panel, '控件的落点又各写一遍"这颗住在哪"').toContain('writableLanding(');
    expect(panel, '那颗语言键又没控件').toContain("spec.key === 'language'");
    // R245/#172：语言写成＝当屏落地（applyLanguageSetting 置档广播＋入口根重渲染），原"下一屏才换"翻案作废。
    expect(panel, '写成而不当屏落地＝屏幕装作已经生效（#172 翻案）').toContain('applyLanguageSetting(');
    expect(panel, '当屏生效的实证句缺席').toContain('set-lang-applied');
    expect(panel, '写了⛔ 认的语系要念原文（#158 欠的那句出口）').toContain('set-lang-ignored');
  });

  it('⑦ 工作台族（editor.*/files.*/window.*）＝桌面独有：扩展壳名册⛔ 收（负钉——VS Code 自家命名空间，伸手进去＝替别人记账）', () => {
    // KNOWN_ISSUES 二-11 收口（2026-11-08）：这几颗在桌面壳由 `protocol.rs::WB_SPECS` 代管（顶层平名
    // 落点）；扩展壳里它们归 VS Code 宿主自家兑现，`validateVVWrite` 收下任何一颗＝两壳同一名册说谎。
    const desk: string[] = fx.deskOnlyRoster;
    expect(desk.length, 'deskOnlyRoster 读空＝这格变聋').toBeGreaterThanOrEqual(13);
    for (const k of desk) {
      expect(VV_WRITEABLE.some((s) => s.key === k), `${k} 进了两壳成对名册＝伸手进 VS Code 命名空间`).toBe(false);
      expect(validateVVWrite(k, 1 as never).ok, `${k} 扩展壳该拒（unknown）`).toBe(false);
    }
  });
});
