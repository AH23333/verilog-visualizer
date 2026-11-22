// i18n 闸门（设计正本＝docs/I18N_DESIGN.md §三）：
//  ① locale 归一 ② 插值与缺译回落 ③ 字典完备性（扫源码 t('…') 字面量 ↔ 英文表，双向无孤儿）
//  ④ manifest %key% ↔ package.nls.json/zh-cn 三向对账 ⑤ html.ts locale 注入 ⑥ 英文面无 CJK。
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { normalizeLocale, t, setLocaleForTest, initLocale, getLocale, setLocale, subscribeLocale, applyLanguageSetting, SHARED_VOCAB } from '../../src/i18n';
import { EN as WEB_EN } from '../../src/i18n/en';
import { normalizeLocale as extNormalize, t as extT, setLocaleForTest as extSetLocale } from '../../extension/src/i18n';
import { EN as EXT_EN } from '../../extension/src/i18n.en';
import { rewriteWebviewHtml } from '../../extension/src/html';

const REPO = join(__dirname, '..', '..');
const CJK = /[\u4e00-\u9fa5\u3400-\u4dbf]/;

/** 剥注释（行注释/块注释；字符串体原样保留——字符串里的 // 不当注释，刀口与 vv-i18n 清点器同一把）。 */
function stripComments(s: string): string {
  let out = '', i = 0, st = 0, q = '';
  while (i < s.length) {
    const c = s[i], n = s[i + 1];
    if (st === 0) {
      if (c === '/' && n === '/') { st = 1; i += 2; continue; }
      if (c === '/' && n === '*') { st = 2; i += 2; continue; }
      if (c === '"' || c === "'" || c === '`') { q = c; st = 3; out += c; i++; continue; }
      out += c; i++; continue;
    }
    if (st === 1) { if (c === '\n') { st = 0; out += c; } i++; continue; }
    if (st === 2) { if (c === '*' && n === '/') { st = 0; i += 2; } else i++; continue; }
    if (st === 3) { if (c === '\\') { out += c + (n ?? ''); i += 2; continue; } out += c; if (c === q) st = 0; i++; continue; }
  }
  return out;
}

function* walkTs(dir: string): Generator<string> {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) { if (!/node_modules|dist|\.tmpbuild/.test(p)) yield* walkTs(p); }
    else if (/\.(ts|tsx)$/.test(e.name)) yield p;
  }
}

/** 收集一个目录树里全部 t('…') 字面量键（\b 边界保证 split(/parseInt 等 ⛔ 误命中）。 */
function collectTLiterals(rootDir: string): Map<string, string[]> {
  const found = new Map<string, string[]>();
  for (const f of walkTs(rootDir)) {
    if (/[/\\]i18n[/\\]/.test(f) || /i18n\.en\.ts$/.test(f)) continue;   // 内核与表自身不算使用点
    const code = stripComments(readFileSync(f, 'utf8'));
    const re = /\bt\(\s*('(?:[^'\\\r\n]|\\.)*'|"(?:[^"\\\r\n]|\\.)*")/g;
    for (const m of code.matchAll(re)) {
      // 字面量按 JS 简单转义还原到运行时形状（\\n→换行、\\\\→\、\\"→"），与 EN 表的 TS 解析键同尺
      const key = m[1].slice(1, -1).replace(/\\(.)/g, (_, c: string) => (({ n: '\n', t: '\t', r: '\r' } as Record<string, string>)[c] ?? c));
      if (!found.has(key)) found.set(key, []);
      found.get(key)!.push(f.replace(REPO + '\\', ''));
    }
  }
  return found;
}

/**
 * 双吃目录（R164）：`shared/` 里的代码**两颗壳都跑**（编译闭包引擎既被扩展宿主用、也被桌面壳 webview 用），
 * ⇒ 它里面的 `t('…')` 使用点必须同时算进两颗字典的账。
 * ⚠ ⛔ 把 `shared/` 从扫描里漏掉：那会把引擎文案判成"表里有、没人用"的孤儿键（本闸第一次跑就是这么红的）。
 */
function collectTLiteralsAll(dirs: string[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const d of dirs) for (const [k, v] of collectTLiterals(d)) out.set(k, (out.get(k) || []).concat(v));
  return out;
}

describe('i18n 内核：locale 归一（I18N_DESIGN §一）', () => {
  it('zh 系归 zh-CN；en*/ja/未知归 en；两侧同一把尺', () => {
    for (const norm of [normalizeLocale, extNormalize]) {
      expect(norm('zh-cn')).toBe('zh-CN');
      expect(norm('zh-CN')).toBe('zh-CN');
      expect(norm('zh-tw')).toBe('zh-CN');
      expect(norm('ZH')).toBe('zh-CN');
      expect(norm('en')).toBe('en');
      expect(norm('en-US')).toBe('en');
      expect(norm('ja')).toBe('en');
      expect(norm('')).toBe('en');
      expect(norm(undefined)).toBe('en');
      expect(norm(null)).toBe('en');
    }
  });
  it('webview initLocale：只认宿主 meta；无 meta（node 测试环境/dev 预览/闸门）→ zh-CN（I18N_DESIGN §一修订）', () => {
    setLocaleForTest('en');
    expect(getLocale()).toBe('en');
    // node 环境无 document → zh-CN。修订缘由（账本第十一节）：无头 Edge 闸门 navigator=en-US，
    // 回落 navigator 会把验收套件底下的 UI 整体翻面——语言⛔ 依赖跑测试的那台机器。
    expect(initLocale()).toBe('zh-CN');
  });

  it('每颗入口都挂了 initLocale（漏挂＝那颗入口永远读不到宿主语言，meta 注入形同虚设）', () => {
    // ⚠ 名册⛔ 再手写：上一版写死三颗（canvas/doc/gates），桌面壳第四颗 `src/app/main.tsx` 一冒出来就成了漏网——
    //   首页整页只有 t() 用中文键，英文用户看到的就是**整片中文**。这里直接扫 `src/*/main.tsx`，新入口自动进闸。
    const entries = readdirSync(join(REPO, 'src'), { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => join(REPO, 'src', d.name, 'main.tsx'))
      .filter((p) => existsSync(p));
    expect(entries.length).toBeGreaterThanOrEqual(4);
    for (const p of entries) {
      const t = readFileSync(p, 'utf8');
      // R200／束22／#158：出厂那三颗入口现在挂的是 `bootLocale()`（渲染前**有界地**问一次宿主），
      // 而那颗函数自己收尾 `initLocale()` ⇒ 两形都认；两颗都没的那颗入口照旧红（这一维⛔ 放宽）。
      expect(t, `${p} 没挂语言进路（initLocale／bootLocale 两颗都⛔）`).toMatch(/(initLocale|bootLocale)\(\)/);
      // R245／#172：画上去之后也要会翻——入口根必须挂 LocaleLive（换档广播 ⇒ 整树重渲染）。
      expect(t, `${p} 没挂 LocaleLive（应用内即时换语言的那颗桥）`).toContain('LocaleLive');
      expect(readFileSync(join(REPO, 'src/lib/host/locale.ts'), 'utf8'), 'bootLocale 收尾⛔ 调 initLocale＝那颗进路是空壳（⚠ 自检批修：旧形吃相对路径，vitest 在子目录起＝尺瞎——#210 同族现行，钉 REPO 与同格他行对齐）')
        .toContain('initLocale();');
    }
  });
});

describe('R245／#172：应用内即时换档（setLocale／subscribeLocale／applyLanguageSetting）', () => {
  it('setLocale 置档＋广播订阅者；退订后⛔ 再收', () => {
    setLocaleForTest('zh-CN');
    const seen: string[] = [];
    const off = subscribeLocale((l) => seen.push(l));
    setLocale('en');
    setLocale('zh-CN');
    expect(seen).toEqual(['en', 'zh-CN']);
    off();
    setLocale('en');
    expect(seen, '退订后仍收＝订阅泄漏').toEqual(['en', 'zh-CN']);
    expect(getLocale()).toBe('en');
    setLocaleForTest('zh-CN');
  });
  it('applyLanguageSetting 按主人折（node 无 vv-host-locale meta ⇒ 桌面/闸门语义）：显式认得的那档即换；auto／没写／⛔ 认→zh-CN 缺省', () => {
    applyLanguageSetting('en');
    expect(getLocale()).toBe('en');
    applyLanguageSetting('auto');
    expect(getLocale(), 'auto＝没说 ⇒ 缺省 zh-CN（这里没有宿主语言可回落）').toBe('zh-CN');
    applyLanguageSetting(undefined);
    expect(getLocale()).toBe('zh-CN');
    applyLanguageSetting('fr');
    expect(getLocale(), '⛔ 认的语系照旧缺省（原文由面板那行另念）').toBe('zh-CN');
    applyLanguageSetting('en-US');
    expect(getLocale(), '地区后缀吃得下').toBe('en');
    applyLanguageSetting('ZH_cn');
    expect(getLocale()).toBe('zh-CN');
    setLocaleForTest('zh-CN');
  });
});

describe('i18n 内核：t() 插值与缺译回落', () => {
  it('en 查表；{name} 插值；缺参保留占位；zh 回原文；缺译回落原文（产品永不空串）', () => {
    setLocaleForTest('en');
    expect(t('运行')).toBe('Run');
    expect(t('已把 {count} 个旧档落成工作区文件（重名的自动加了编号）。', { count: 3 }))
      .toBe('Migrated 3 legacy files into workspace files (duplicates got numbered suffixes).');
    expect(t('已复制到沙盒文件夹「{folder}/」：主电路 + {count} 个子部件，双击即可编辑。', { folder: 'top', count: 2 }))
      .toBe('Copied to sandbox folder "top/": main circuit + 2 subparts. Double-click to edit.');
    expect(t('已把 {count} 个', {})).toContain('{count}');                 // 缺参保留占位（如实，⛔ 静默吞）
    expect(t('这个键没进英文表^^')).toBe('这个键没进英文表^^');             // 缺译回落原文
    setLocaleForTest('zh-CN');
    expect(t('运行')).toBe('运行');                                        // zh 回原文
    expect(t('已把 {count} 个', { count: 7 })).toBe('已把 7 个');
  });
  it('扩展侧同内核同语义（独立字典）', () => {
    extSetLocale('en');
    expect(extT('扩展侧缺译回落^^')).toBe('扩展侧缺译回落^^');
    extSetLocale('zh-CN');
  });
});

describe('i18n 完备性闸：源码 t(…) 字面量 ↔ 英文表双向对齐', () => {
  it('前端：每个使用点都有英文项；英文表无孤儿键', () => {
    const used = collectTLiteralsAll([join(REPO, 'src'), join(REPO, 'shared')]);
    const missing = [...used.keys()].filter((k) => !(k in WEB_EN));
    expect(missing, `缺英文项（按 I18N_DESIGN §二必须补进 src/i18n/en.ts）：\n${missing.map((k) => `  ${k}  ← ${used.get(k)!.join(', ')}`).join('\n')}`).toEqual([]);
    const vocabMissing = [...SHARED_VOCAB].filter((k) => !(k in WEB_EN));
    expect(vocabMissing, '共享词表缺英文项：' + vocabMissing.join('；')).toEqual([]);
    const orphans = Object.keys(WEB_EN).filter((k) => !used.has(k) && !SHARED_VOCAB.has(k));   // 动态键（SHARED_VOCAB 登记制）免孤儿
    expect(orphans, `英文表孤儿键（表里有、代码没人用＝漂移，删掉或补使用点）：\n${orphans.join('\n')}`).toEqual([]);
  });
  // F3 反向闸：上一颗只查 SHARED_VOCAB ⊆ EN——⛔ 没有闸查「动态键源 ⊆ SHARED_VOCAB」：新增器件/面板/
  // 选项改了名字忘登记＝英文界面静默露中文原文且所有闸常绿。七张表直接 import 真身（⛔ 抄件漂移）。
  it('F3：动态键源七表并集 ⊆ SHARED_VOCAB（漏登记当场红）', async () => {
    const { CN_NAME, PALETTE, SANDBOX_PANEL_TITLE } = await import('../../src/lib/sandboxCatalog');
    const { WHY, SOURCE, SETTINGS_DESC } = await import('../../src/canvas/SettingsPanel');
    const { SETTINGS_GROUPS } = await import('../../src/canvas/settingsGroups');
    const dynKeys = new Set<string>([
      ...Object.values(CN_NAME),                                        // 器件中文名（cellMenu/侧栏/画布动态插值）
      ...PALETTE.map((g) => g.group),                                   // 调色板组名
      ...PALETTE.flatMap((g) => g.items.map((i) => i.label).filter((x): x is string => !!x)),   // 组内项 label（如「寄存器 EN/RST」）
      ...Object.values(SANDBOX_PANEL_TITLE),                            // 沙盒侧栏面板标题
      ...Object.values(WHY), ...Object.values(SOURCE),                  // 设置面板校验原因/出处两表
      ...Object.values(SETTINGS_DESC),                                  // B64：设置面板每颗键一句话描述表
      ...SETTINGS_GROUPS.map((g) => g.label),                           // F12／U11：分类族名（渲染点 t(g.label)＝TOC＋分类栏两处）
    ]);
    const missing = [...dynKeys].filter((k) => !SHARED_VOCAB.has(k));
    expect(missing, `动态键源漏登记（补进 src/i18n/index.ts 的 SHARED_VOCAB 并配 en.ts 译文；⛔ 缩本断言射程）：\n${missing.join('\n')}`).toEqual([]);
  });
  ﻿  it('扩展侧：注册表元数据全量有英文项（渲染层 t(动态) 的键＝运行时真身）＋字面量使用点照旧双向', async () => {
    const { registerDomainTools } = await import('../../extension/src/toolsDomain');
    try { registerDomainTools(); } catch { /* 幂等：同 worker 重复注册＝跳过 */ }
    const { registerFilesystemTools: registerFsTools } = await import('../../extension/src/toolsFs');
    try { registerFsTools(); } catch { /* 同上 */ }
    try { (await import('../../extension/src/dispatch')).registerRpcTools(); } catch { /* 幂等：同 worker 重复注册＝跳过 */ }
    const { listTools } = await import('../../extension/src/toolRegistry');
    const cjk = /[\u4e00-\u9fa5]/;
    const meta = new Set<string>();
    for (const tool of listTools()) {
      if (cjk.test(tool.title)) meta.add(tool.title);
      if (cjk.test(tool.description)) meta.add(tool.description);
      const walk = (o: any) => {
        if (typeof o === 'string') return;
        if (Array.isArray(o)) { o.forEach(walk); return; }
        if (o && typeof o === 'object') {
          for (const k of Object.keys(o)) {
            if (k === 'description' && typeof o[k] === 'string' && cjk.test(o[k])) meta.add(o[k]);
            else walk(o[k]);
          }
        }
      };
      walk(tool.schema);
    }
    const missing = [...meta].filter((k) => !(k in EXT_EN));
    expect(missing, `注册表元数据缺英文项（I18N_DESIGN §二 B 方案：数据存中文、渲染层 t(动态)）：\n${missing.join('\n')}`).toEqual([]);
    // 字面量使用点（t('…') 直译）照旧双向
    const usedLit = collectTLiteralsAll([join(REPO, 'extension', 'src'), join(REPO, 'shared')]);
    const missingLit = [...usedLit.keys()].filter((k) => !(k in EXT_EN));
    expect(missingLit, `字面量缺英文项：\n${missingLit.join('\n')}`).toEqual([]);
    // 孤儿：EN 表里有、字面量没用且不是注册表元数据＝漂移
    const orphans = Object.keys(EXT_EN).filter((k) => !usedLit.has(k) && !meta.has(k));
    expect(orphans, `英文表孤儿键：\n${orphans.join('\n')}`).toEqual([]);
  });
  it('R194 弹窗防复活：toolRegistry 的审批句走 t()（#102 旧病灶＝整条模板硬中文，英文宿主在放行/拒绝格读中文）', () => {
    const src = readFileSync(join(REPO, 'extension/src/toolRegistry.ts'), 'utf8');
    // R3（2026-11-04 逃生舱动态审批）：审批条件从 `ct.requiresApproval && !isOwnUi` 扩成
    // `(ct.requiresApproval || dynamicNote) && !isOwnUi`——锚跟到两形都中的尾段（判据不变：同一颗审批块在场）。
    const i = src.indexOf('&& !isOwnUi) {');
    expect(i, '审批块锚失踪＝本尺的锚要跟着改（审批搬哪去了？）').toBeGreaterThan(0);
    // 三档口径（2026-11-04）：审批块内现在有两分支——三选一（本会话允许/永久允许）与两钮（允许）——
    // 窗从审批块起框到两颗分支都装得下；四颗键（两句弹窗骨架＋三颗钮）都要走 t()。
    // 窗 3400→4200（2026-11-07 块一）：deadline/timeoutDeny/userToolInstall「查看脚本全文」循环把两钮支
    // 推到了 +4067——块长过窗＝产品明明全 t() 也红（量窗不是量产品：真硬中文照样在场内被抓）。
    const seg = src.slice(i, i + 4200);
    expect(seg, '弹窗句没走 t()（硬中文复活）').toContain("t('API 工具");
    expect(seg, '钮字没走 t()（英文宿主读到中文「允许」）').toContain('t(\'允许\')');
    expect(seg, '三选一的「本会话允许」钮没走 t()').toContain('t(\'本会话允许\')');
    expect(seg, '三选一的「永久允许」钮没走 t()').toContain('t(\'永久允许\')');
    // 骨架句与其 EN 项都在表（补键断链＝en 宿主读原文中文）
    const en = readFileSync(join(REPO, 'extension/src/i18n.en.ts'), 'utf8');
    expect(en, '弹窗骨架句缺 EN 项').toContain('API 工具「{id}」要求确认后执行（调用方 {subject}）。{line}{desc}');
    expect(en, '「允许」钮缺 EN 项').toContain("'允许': 'Allow'");
  });
  it('英文面无 CJK（翻译表里漏翻的半成品当场红；反引号字面量段豁免——代码/名字原文如 `x 副本 (n)`）', () => {
    const stripCode = (s: string) => s.replace(/`[^`]*`/g, '');
    const webBad = Object.entries(WEB_EN).filter(([, v]) => CJK.test(stripCode(v))).map(([k]) => k);
    expect(webBad, `前端英文表含 CJK：\n${webBad.join('\n')}`).toEqual([]);
    const extBad = Object.entries(EXT_EN).filter(([, v]) => CJK.test(stripCode(v))).map(([k]) => k);
    expect(extBad, `扩展英文表含 CJK：\n${extBad.join('\n')}`).toEqual([]);
  });
  // W19（R526·21 号档）：完备性闸的反向半——上面几颗只钉「已走 t() 的键」，钉不住**漏网**：
  // UI 渲染位写裸中文（W7/W15 同一教训），英文宿主直接读中文且全部既有闸常绿。这颗正扫
  // 扩展 UI 面九文件：消息/Trust 闸调用的首个实参与渲染键位（title/prompt/label…）的裸
  // CJK 字面量当场红。机读面（ToolError 信封/审计 note/工具注册表元数据——:192 那颗闸罩）
  // 不在扫描清单里；清单外新增 UI 文件时这里跟着补。
  it('W19 反向闸：UI 渲染位的裸中文＝英文宿主直读中文（消息/Trust 实参与渲染键位必须过 t()）', () => {
    const UI_FILES = ['extension.ts', 'trees.ts', 'examples.ts', 'bindingPanel.ts', 'customEditors.ts',
      'userToolsView.ts', 'html.ts', 'webviewAssets.ts', 'sandboxFiles.ts'];
    const bad: string[] = [];
    for (const f of UI_FILES) {
      const code = stripComments(readFileSync(join(REPO, 'extension/src', f), 'utf8'));
      // 臂①：消息/Trust 闸调用的首个实参＝裸 CJK 字面量（t('…') 形不中：'(' 后跟的是 t 不是引号）
      for (const m of code.matchAll(/(?:showInformationMessage|showWarningMessage|showErrorMessage|setStatusBarMessage|workspaceWriteTrusted)\(\s*(['"])([^'"]*[\u4e00-\u9fff][^'"]*)\1/g)) {
        bad.push(`${f}: 消息/Trust 闸裸中文——${m[2].slice(0, 40)}`);
      }
      // 臂②：渲染键位的值＝裸 CJK 字面量（同上，t( 形不中；标题/占位/标签/描述/工具提示全收）
      for (const m of code.matchAll(/\b(title|prompt|value|placeHolder|placeholder|label|detail|description|tooltip|text|message)\s*:\s*(['"])([^'"]*[\u4e00-\u9fff][^'"]*)\2/g)) {
        bad.push(`${f}: 渲染键位「${m[1]}」裸中文——${m[3].slice(0, 40)}`);
      }
    }
    expect(bad, `W19：UI 渲染位裸中文（英文宿主直读中文）——包 t() 并补 extension/src/i18n.en.ts 键：\n${bad.join('\n')}`).toEqual([]);
  });
  // 重复键闸（B24 教训「'重新加载窗口' 两处登记＝TS1117」）：对象字面量在 tsc 才炸，vitest 跑 import 静默
  // 取末颗——补一颗源码级闸，重复登记当场红（⛔ 靠 tsc 顺手抓）。
  it('英文表源码级无重复键（同键两处登记＝后写的静默赢，前一颗是死键）', () => {
    const raw = readFileSync(join(REPO, 'src/i18n/en.ts'), 'utf8');
    const seen = new Map<string, number>();
    for (const m of raw.matchAll(/^\s*'((?:[^'\\]|\\.)*)':/gm)) {
      seen.set(m[1], (seen.get(m[1]) ?? 0) + 1);
    }
    const dup = [...seen.entries()].filter(([, n]) => n > 1).map(([k, n]) => `${k} ×${n}`);
    expect(dup, `src/i18n/en.ts 重复键（留唯一一颗）：\n${dup.join('\n')}`).toEqual([]);
  });
});

describe('manifest %key% ↔ nls 双语三向对账（漏 key＝真机裸 %key%，台架先红）', () => {
  const pkg = JSON.parse(readFileSync(join(REPO, 'extension', 'package.json'), 'utf8')) as { [k: string]: unknown };
  const en = JSON.parse(readFileSync(join(REPO, 'extension', 'package.nls.json'), 'utf8')) as Record<string, string>;
  const zh = JSON.parse(readFileSync(join(REPO, 'extension', 'package.nls.zh-cn.json'), 'utf8')) as Record<string, string>;
  const used = new Set<string>();
  (function walk(o: unknown) {
    if (typeof o === 'string') { for (const m of o.matchAll(/%([A-Za-z0-9_.]+)%/g)) used.add(m[1]); return; }
    if (Array.isArray(o)) { o.forEach(walk); return; }
    if (o && typeof o === 'object') for (const v of Object.values(o)) walk(v);
  })(pkg);
  it('package.json 引用的 key 在两份 nls 里都在场', () => {
    const missEn = [...used].filter((k) => !(k in en));
    const missZh = [...used].filter((k) => !(k in zh));
    expect(missEn, 'package.nls.json 缺 key：' + missEn.join(', ')).toEqual([]);
    expect(missZh, 'package.nls.zh-cn.json 缺 key：' + missZh.join(', ')).toEqual([]);
  });
  it('nls 无孤儿 key（表里有、manifest 没引用＝漂移）', () => {
    const orphanEn = Object.keys(en).filter((k) => !used.has(k));
    const orphanZh = Object.keys(zh).filter((k) => !used.has(k));
    expect(orphanEn, 'package.nls.json 孤儿：' + orphanEn.join(', ')).toEqual([]);
    expect(orphanZh, 'package.nls.zh-cn.json 孤儿：' + orphanZh.join(', ')).toEqual([]);
  });
  it('en/zh 键集一致', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(zh).sort());
  });
});

describe('html.ts locale 注入（I18N_DESIGN §一：CSP 下用 meta，⛔ 内联脚本）', () => {
  const raw = '<!doctype html>\n<html lang="zh-CN">\n  <head>\n    <title>t</title>\n  </head>\n  <body><div id="root"></div></body>\n</html>\n';
  const run = (locale?: string, hostLocale?: string) => rewriteWebviewHtml({
    rawHtml: raw, assetUri: (r) => 'u:' + r, cspSource: 'https://csp', nonce: 'NN', locale, hostLocale,
  });
  it('传 locale → <meta name="vv-locale"> 进 head 且 <html lang> 同步', () => {
    const out = run('en');
    expect(out).toContain('<meta name="vv-locale" content="en">');
    expect(/<html[^>]*lang="en"/.test(out)).toBe(true);
  });
  it('不传 locale → 不注 meta，lang 保持原文（存量行为不迁移也绿）', () => {
    const out = run();
    expect(out).not.toContain('vv-locale');
    expect(/<html[^>]*lang="zh-CN"/.test(out)).toBe(true);
  });
  it('R245／#172：hostLocale → 第二颗 meta `vv-host-locale`（面板改回 auto 时的当屏回落源）；工程没写语言则首颗 meta ⛔ 注', () => {
    const out = run(undefined, 'en-US');
    expect(out).toContain('<meta name="vv-host-locale" content="en-us">');
    expect(out).not.toContain('name="vv-locale"');
  });
  it('R245／#172：不传 hostLocale → ⛔ 注第二颗 meta（桌面/浏览器/闸门无宿主语言可回落）', () => {
    const out = run('zh-CN');
    expect(out).toContain('<meta name="vv-locale" content="zh-cn">');
    expect(out).not.toContain('vv-host-locale');
  });
});

describe('i18n 可见面直出差闸 v5（R161 质检 F2：治「该包的没包」——原文逐行判定，多行 JSX 文本节点与模板键全管；R206／#143 收紧 DOM 写入形）', () => {
  const SINKS: Array<[RegExp, string]> = [
    [/\bshowToast\(\s*['"`][^'"`\n]*[\u4e00-\u9fa5]/, 'toast 字面直出'],
    [/(?:^|[^.\w])(?:window\.)?(?:alert|confirm)\(\s*['"`][^'"`\n]*[\u4e00-\u9fa5]/, '原生弹窗直出'],
    [/message:\s*['"`][^'"`\n]*[\u4e00-\u9fa5]/, '诊断/回包 message 直出'],
    [/(title|aria-label|placeholder|tooltip)=\{?\s*(['"])[^'"\n]*[\u4e00-\u9fa5]/, 'JSX 属性字面直出'],
    [/set(Notice|Status|Hint|Msg)s?\(\s*['"`][^'"`\n]*[\u4e00-\u9fa5]/, '状态位直出'],
    [/show(Information|Warning|Error|Success)Message\(\s*['"`][^'"`\n]*[\u4e00-\u9fa5]/, '宿主通知直出'],
    [/\bt\(\s*`/, 'template 键不可查表（动态拼键进不了 EN 表——必须改 {var} 插值静态键）'],
    // ⚠ R206 收紧（#143）：`.textContent = '硬中文'` 这一形曾在射程外——审批浮卡四颗 DOM 写入位全漏（纯 DOM 浮层
    //   ⛔ React，JSX 文本节点/属性两把尺都够不着它）。写入位与 JSX 同等可见，两形（字面直出／`||` 回落）都进闸。
    [/\.(?:textContent|innerText|innerHTML)\s*=\s*['"`][^'"`\n]*[\u4e00-\u9fa5]/, 'DOM 写入字面直出'],
    [/\.(?:textContent|innerText|innerHTML)\s*=\s*[^'"`\n]+\|\|\s*['"`][^'"`\n]*[\u4e00-\u9fa5]/, 'DOM 写入回落直出'],
  ];
  // ⚠ R174 收紧：旧的字符类把 `{}` 也排除在外 ⇒ `<div …>…还有 {n} 处</div>` 这一形（文本节点里带插值）整族漏过，
  //   全仓现读就那一颗（`SandboxSidebar.tsx:345`，已包 t()+进表）。标题写"文本节点全管"而射程漏一整形＝话⛔ 等于尺。
  const JSX_INLINE = /(^|>)\s*[^<>*\n]*[\u4e00-\u9fa5][^<>*\n]*<\//;
  const scan = (dir: string, acc: string[]) => {
    for (const e of readdirSync(join(REPO, dir), { withFileTypes: true })) {
      const rel = dir + '/' + e.name;
      if (e.isDirectory()) { if (!/node_modules|dist/.test(rel)) scan(rel, acc); continue; }
      if (!/\.(ts|tsx)$/.test(e.name) || /i18n|\.test\.|vscodeApiStub/.test(rel)) continue;
      const orig = readFileSync(join(REPO, rel), 'utf8');
      if (orig.slice(0, 400).includes('i18n-exempt-file')) continue;
      const lines = orig.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        const raw = lines[i];
        const probe = raw.replace(/\/\/.*$/, '');
        if (!/[\u4e00-\u9fa5]/.test(probe)) continue;
        const t0 = raw.trim();
        if (/^(\/\/|\/\*|\*|\{\/\*|<!--)/.test(t0) || t0 === '') continue;         // 整行/JSX 注释行
        if (/\bt\(\s*['"`]/.test(probe) && !/\bt\(\s*`/.test(probe)) continue;      // 包了静态键 t() 的行放行（template 键另有钉）
        if (lines.slice(Math.max(0, i - 2), i + 1).join('\n').includes('i18n-exempt')) continue;
        let hit: string | null = null;
        for (const [re, why] of SINKS) if (re.test(probe)) { hit = why; break; }
        if (!hit) {
          if (JSX_INLINE.test(probe)) hit = 'JSX 文本节点直出(单行)';
          else {
            let j = i - 1; while (j >= 0 && !lines[j].trim()) j--;
            const prev = (lines[j] || '').replace(/\/\/.*$/, '').trim();
            if ((/[>\}]$/.test(prev) && /^\s*[\u4e00-\u9fa5][\u4e00-\u9fa5\d\s，。：（）\-—…、《》！？a-zA-Z0-9_.{}'"×·+/%（]*$/.test(probe) && !/[=;<{})]/.test(probe.replace(/[\u4e00-\u9fa5]/g, '').replace(/[，。：（）…、《》！？·×＋+\/%\-—]/g, ''))) || /^\s*[\u4e00-\u9fa5][^<>{}]*<\/\s*$/.test(probe)) hit = 'JSX 文本节点直出(多行)';
          }
        }
        if (hit) acc.push(rel + ':' + (i + 1) + ' ' + hit + ': ' + t0.slice(0, 80));
      }
    }
  };
  it('可见面中文字面量必须过 t()（sink/属性/文本节点/模板键四形全管）', () => {
    const hits: string[] = [];
    scan('src', hits);
    scan('extension/src', hits);
    expect(hits, '可见面直出/非法键（包 t()+进表；确属豁免行请标 i18n-exempt 并写理由）：\n' + hits.join('\n')).toEqual([]);
  });
});

describe('R206／#143＋R224 下半：审批浮卡的 DOM 写入位全过 t()，而宿主⛔ 再递句子', () => {
  const src = readFileSync(join(REPO, 'src', 'lib', 'host', 'approvalClient.ts'), 'utf8');
  it('①标题/回落/钮字都包静态键 t()，名册键都在 WEB_EN 且译文无 CJK（颗数⛔ 写进名字）', () => {
    // mk('…') 的钮字实参那一形差闸的 sink 仍够不着（泛实参含 zh＝名册数据 by design，desktop.ts:62 先例），
    // ⇒ 这几颗锚点把"解开 t()"钉成当场红，⛔ 只靠差闸。
    // Agent 地基线批①迁移：mk 两钮形状 → showApprovalCard 的 buttons 组（MCP 桥两钮与 opencode 三钮
    // **同一张卡**）——尺的本意（卡上每个中文字面量必过 t()＋键在 WEB_EN）不变，钉的是新形状；
    // 旧锚（`mk(t('拒绝'), false, false)` 那两颗字面）随实现退役，⛔ 保留＝旧断言假绿。
    // §2.3 第二梯队迁移：choices 在场＝工程外三选一卡（session/permanent/deny 三钮）＋工程外行（两颗 t() 键）——
    // 同一颗 op 同一张卡的 verdict 域扩展（⛔ 第三套审批），尺的本意照钉。
    expect(src).toContain("t('⚠ agent 请求执行：{tool}', { tool: e.tool })");
    expect(src).toContain("facts.kind === 'none' ? '' : renderApprovalFacts(facts, t)");
    expect(src).toContain("{ value: 'deny', label: t('拒绝') }");
    expect(src).toContain("{ value: 'allow', label: t('允许'), primary: true }");
    expect(src).toContain("{ value: 'once', label: t('仅这次'), primary: true }");
    expect(src).toContain("{ value: 'always', label: t('本会话不再问') }");
    // 审查线 P3-7（用户拍板）把绿底高亮位（primary）从「永久允许」挪到「本会话允许」——最危险的一档
    // 不许占最顺手的位置；那批自述"tests 内无 primary 断言挂点"数漏了本格，这两颗字面量正是挂点。
    // 尺的本意⛔ 变（钮字全包静态键 t()＋键在 WEB_EN），钉的只是新落位；谁把 primary 挪回 permanent，
    // 这两颗一起红＝落位与翻译同批才许动。
    expect(src).toContain("{ value: 'session', label: t('本会话允许'), primary: true }");
    expect(src).toContain("{ value: 'permanent', label: t('永久允许') }");
    for (const k of ['⚠ agent 请求执行：{tool}', '（这颗工具没交代细节）', '拒绝', '允许', '仅这次', '本会话不再问', '本会话允许', '永久允许', '请求方进程：{face}', '目标在工程外（逃生舱，缺省每次询问）：{path}', '目标在工程外（逃生舱）：{path}', '快照不可用：{why}——删这颗没有回退网兜底', '等待审批：{title}——审批浮卡在屏幕右下角。']) {
      expect(WEB_EN[k], `WEB_EN 缺键：${k}`).toBeTruthy();
      expect(CJK.test(WEB_EN[k] ?? ''), `WEB_EN 译文含 CJK：${k}`).toBe(false);
    }
  });
  it('②R224：那一行由**事实**折出（宿主串直灌 DOM 那形⛔ 回来＝#143 的病根＝Rust 拼人话）', () => {
    // Agent 地基线批①迁移：赋位从 `detail.textContent = …` 收进 showApprovalCard（opts.detail 单点赋 textContent）。
    // §2.3 第二梯队：detail＝工程外行（t() 键，路径是纯数据）＋事实行（renderApprovalFacts）的合成——
    // 锚点改钉合成式；本意不变（宿主串直灌 DOM ⛔ 回来）。
    // R436 本机信任域②：合成式头一颗换成 callerLine（哪颗进程在请求，pid＋进程名是纯数据、句子归 t()）——
    // 钉的是**整条数组的顺序**而⛔ "正文里出现过 callerLine"（把它挪到事实行之后＝人先批了才看见是谁）。
    // R491 §8.4-3：尾颗加 diffNoteLine（fs.writeTextFile 写前 diff 预览三态旗的诚实注——没给预览的那族
    // ⛔ 静默；放事实行之后＝人先看它要动什么，再看为什么没给 diff）。
    expect(src).toMatch(/detail: \[callerLine, outsideLine, warnLine, rendered, diffNoteLine\]\.filter\(Boolean\)\.join\('\\n'\)/);
    expect(src, '宿主又递句子了＝两壳两套话的现场回来了').not.toMatch(/textContent = ev\.detail/);
    // 认形状＝系统边界的活：事实形逐颗认得，认不出来一律折 none（⛔ 编一句假事实给人点头）。
    // Agent 地基线批①：exec 形补进守卫（R250 加的型这颗函数没跟上——opencode bash 问询折 exec 曾
    // 被落成 none，r422 第一格当场咬出）。
    for (const k of ['writeTextFile', 'delete', 'importLegacy', 'exec']) {
      expect(src, `事实形 ${k} 不认了＝卡会把它念成"没交代"`).toContain(`'${k}'`);
    }
    expect(src).toContain("{ kind: 'none' }");
    // opencode 的 title＝引擎原文（单源，⛔ 两壳两套话那族），进场必须与 facts 渲染句并存
    // （facts 折不出的（none）才轮到它独自撑卡——⛔ 拿占位句冒充详情）。
    expect(src).toContain("rendered === t('（这颗工具没交代细节）') ? '' : rendered");
  });
});

describe('两壳同译（2026-11-07 调度线·差分台扩面③）：同一中文键，扩展壳与桌面 webview 必须同一英文', () => {
  // 射程＝两表的键交集（同一句话两壳都翻）；各自专有的键不裁（UI 面本就不同）。
  // 裁决口径：交集内逐字相等——同一产品同一句人话两壳两种译法＝用户眼里的「两壳两套话」。
  // 首跑量到 9 颗既有分译（台账 §十三 移交双壳同批统一，单边改＝再造分岔）⇒ 棘轮在册：
  //   收编史＝前端线收三归扩展形（`657560b`）、扩展侧收六归桌面形（2026-11-07，台账 §十五）——**名册到零**：
  //   新增分译当场红、再出现要进名册写方向（名册只许降的规矩不变，只是它现在空了）。
  const shared = Object.keys(WEB_EN).filter((k) => k in EXT_EN);
  /** 在册分译：web/ext＝两壳现读值（任何一侧再改＝名册读数漂，当场红——在册⛔ 是「随便怎么漂都放行」），
   *  dir＝移交建议方向（裁定与统一归双壳同批——台账 §十三）。
   *  现读零颗（九颗全收编）；selfClaims 的 i18nDivergentRoster 主人随名册到零一并退役（② 要主人>0）。 */
  const KNOWN_DIVERGENT: Record<string, { web: string; ext: string; dir: string }> = {};
  it('交集非空（⛔ 键面漂到互不相交＝本闸变聋）', () => {
    expect(shared.length, '两壳英文表交集读空——要么键全漂了，要么表没 import 上').toBeGreaterThanOrEqual(30);
  });
  it('交集逐键同译：新增分译当场红（在册名册只许降）', () => {
    const fresh = shared.filter((k) => WEB_EN[k] !== EXT_EN[k] && !(k in KNOWN_DIVERGENT));
    expect(fresh.map((k) => `「${k}」\n  桌面: ${WEB_EN[k]}\n  扩展: ${EXT_EN[k]}`),
      `新增分译 ${fresh.length} 键（要么同批统一，要么进 KNOWN_DIVERGENT 写方向）`).toEqual([]);
  });
  it('在册读数＝现场读数（任何一侧再改＝名册替旧现场说话；修好/键没了＝名册往下收）', () => {
    const bad: string[] = [];
    for (const [k, v] of Object.entries(KNOWN_DIVERGENT)) {
      if (!(k in WEB_EN) || !(k in EXT_EN)) { bad.push(`「${k}」键缺席——从名册摘掉`); continue; }
      if (WEB_EN[k] === EXT_EN[k]) { bad.push(`「${k}」已同译——从名册摘掉（名册只许降）`); continue; }
      if (WEB_EN[k] !== v.web || EXT_EN[k] !== v.ext) bad.push(`「${k}」现场已漂（名册 ${v.web} ‖ ${v.ext}；现场 ${WEB_EN[k]} ‖ ${EXT_EN[k]}）——更新名册读数`);
    }
    expect(bad, '在册分译与现场分家').toEqual([]);
  });
});
