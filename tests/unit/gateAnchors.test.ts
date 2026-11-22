/**
 * R204 台账锚闸（#153 文案锚全仓清扫的静态尺；事故族＝r164「改一句 tooltip 炸一串闸」）：
 *  ① dismiss 死码禁令：全 tests/*.cjs（含死档，静态可验）零「点跳过/Skip 按钮」形状——
 *     R204 束A 前探针实证三入口零此按钮（App.tsx 拆分时首启遮罩已退役），193 处全是白付的 2.5s 超时税；
 *     谁再写 dismiss 模式＝重引入超时税，红。
 *  ② 活闸 title 文案锚禁令：run-all 的 78 格 GATES + _ui.cjs 剥注释后零 [title= 选择器
 *     （白名单仅两枚墓碑：r12 的 PNG 全下线负判、r53 的 FSM 遗留计数替身）——要点按钮一律 data-testid。
 *  ③ testid 成对钉表：闸引用的每颗 data-testid 必须钉在产品源文件里，反之钉表每颗必须仍被活闸引用
 *     （sim-lock-toggle 是 r115 的退役探针，豁免；r195 的 set-* 四颗走 SettingsPanel 模板钉）——
 *     闸改锚/产品删钮不同步＝运行期静默超时，这里静态抓。
 * 文件缺失即红（不是"扫不到就算绿"）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `锚闸文件缺席：${p}（被移走＝要么同步改本闸，要么恢复文件）`).toBe(true);
  return readFileSync(f, 'utf8');
};

/** 剥注释：先 /* 块 *／，再行内 //（URL 的 :// 不算注释）——历史教训注释里的旧锚不算违规 */
const stripComments = (src: string): string =>
  src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(?<!:)\/\/[^\n]*/g, '');

// —— 活闸名册：单一事实来源 run-all.cjs（本闸⛔ 不复抄清单） ——
const runAll = read('tests/run-all.cjs');
const GATES = [...((runAll.match(/const GATES = \[([\s\S]*?)\];/)?.[1]) ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1]);
// 那颗颗数⛔ 在本闸复抄（R292 现读：原先写死 78＝往名册里加两颗闸门就红在这一行，而名册的颗数
// 本来有主人＝`shared/selfClaims.json` 的 `gateRoster`；"主人 ⇄ 名册 ⇄ README 门面那句"三处同值由
// `tests/unit/gateRosterGap.test.ts` ⑤ 钉）。本闸只问"名册抽到了东西、形状没漂"。
expect(GATES.length, 'GATES 名册抽取失败（run-all.cjs 形状变了要同步改本闸）').toBeGreaterThanOrEqual(70);
const LIVE_FILES = [...GATES.map((g) => `tests/${g}.cjs`), 'tests/_ui.cjs'];

// —— ② 白名单：两枚墓碑（负判/遗留替身），钉到文件+针 ——
const TITLE_ALLOW: Array<{ file: string; needle: string; why: string }> = [
  { file: 'tests/r12-export.cjs', needle: 'button[title^="导出 PNG"]', why: 'PNG 全下线负判墓碑（count===0 才绿）' },
  { file: 'tests/r53-fsm-gate.cjs', needle: 'body > div[title^="FSM"]', why: 'FSM 遗留计数替身（与 data-fsm-graph 并列的兼容读数）' },
];

// —— ③ 成对钉表：testid → 产品文件（每处都必须在场）；模板钉用 needle 指认 ——
const TID_PIN: Array<{ tid: string; files: string[]; needle?: string }> = [
  // R368：r164 重写刀的壳内出路锚（title 文案锚被 R204 ② 禁令咬掉后落 testid；钉 HomeLink 壳内那颗钮）。
  { tid: 'home-link-exit', files: ['src/components/HomeLink.tsx'] },
  { tid: 'sim-toggle', files: ['src/components/SandboxToolbar.tsx'] },
  { tid: 'sim-step', files: ['src/components/SandboxToolbar.tsx', 'src/canvas/CanvasToolbar.tsx'] },
  { tid: 'sim-reset', files: ['src/components/SandboxToolbar.tsx'] },
  { tid: 'sim-speed', files: ['src/components/SandboxToolbar.tsx'] },
  { tid: 'save-file', files: ['src/components/SandboxToolbar.tsx'] },
  { tid: 'confirm-save-gate', files: ['src/components/SandboxToolbar.tsx'] },
  { tid: 'save-as-gate', files: ['src/components/SandboxToolbar.tsx'] },
  { tid: 'export-svg', files: ['src/components/SandboxToolbar.tsx'] },
  { tid: 'export-netlist', files: ['src/components/SandboxToolbar.tsx'] },
  { tid: 'export-djs', files: ['src/components/SandboxToolbar.tsx'] },
  { tid: 'expr-gen', files: ['src/components/SandboxToolbar.tsx'] },
  { tid: 'gate-name-input', files: ['src/components/SandboxToolbar.tsx'] },
  { tid: 'copy-sandbox', files: ['src/canvas/CanvasToolbar.tsx'] },
  { tid: 'wave-toggle', files: ['src/components/SandboxToolbar.tsx', 'src/canvas/CanvasToolbar.tsx'] },
  { tid: 'wave-close', files: ['src/components/WaveformPanel.tsx'] },
  { tid: 'memory-close', files: ['src/components/MemoryViewModal.tsx'] },
  { tid: 'new-file', files: ['src/components/SandboxSidebar.tsx'] },
  { tid: 'sidebar-resize', files: ['src/components/SandboxSidebar.tsx'] },
  { tid: 'group-toggle', files: ['src/components/SandboxSidebar.tsx'] },
  { tid: 'part-delete', files: ['src/components/SandboxSidebar.tsx'] },
  { tid: 'expand-close', files: ['src/components/SandboxExpandModal.tsx'] },
  // R244（#153 第二子）：本批新引用的展开弹窗 testid（r18/r19/r35/r37/r42）
  { tid: 'expand-title', files: ['src/components/SandboxExpandModal.tsx'] },
  { tid: 'expand-fail', files: ['src/components/SandboxExpandModal.tsx'] },
  { tid: 'io-panel-toggle', files: ['src/canvas/CanvasToolbar.tsx'] },
  { tid: 'sim-pause-toggle', files: ['src/canvas/CanvasToolbar.tsx'] },
  { tid: 'source-recompile', files: ['src/canvas/CanvasToolbar.tsx'] },
  { tid: 'source-name', files: ['src/canvas/CanvasToolbar.tsx'] },
  // R344（用户硬尺②）：agent-entry 钉表条目随活闸换锚清出（r164 boot marker 迁 settings-entry 后零引用
  // ＝③-c 死钉）；产品侧那颗 data-testid 仍在（桌面壳门控）＝tauriMirror ①-j 钉。
  { tid: 'settings-entry', files: ['src/canvas/SettingsDock.tsx'] },
  { tid: 'settings-panel', files: ['src/canvas/SettingsPanel.tsx'] },
  // F12／U11：r-f12 那颗活闸按「面板搜索栏让位」认第九族（摆一颗管不着屏幕上那列的框＝U5a 同款假动作），
  // 这颗锚从此有活闸引用＝必须登记（⛔ 让闸瞎写一颗产品里没人负责的字符串）。
  { tid: 'settings-search', files: ['src/canvas/SettingsPanel.tsx'] },
  // r195 的 set-*：SettingsPanel 模板产出（data-testid={`set-${spec.key}`} / set-err-${k}）
  { tid: 'set-compile.noFlatten', files: ['src/canvas/SettingsPanel.tsx'], needle: 'set-${spec.key}' },
  { tid: 'set-sandbox.gridSize', files: ['src/canvas/SettingsPanel.tsx'], needle: 'set-${spec.key}' },
  // R379 收口：r92 的走线下拉改锚——旧 data-wire-style 随旧 React 设置面板退役，现主人按写面名册渲染
  { tid: 'set-sandbox.wireStyle', files: ['src/canvas/SettingsPanel.tsx'], needle: 'set-${spec.key}' },
  { tid: 'set-err-compile.noFlatten', files: ['src/canvas/SettingsPanel.tsx'], needle: 'set-err-${k}' },
  { tid: 'set-err-sandbox.gridSize', files: ['src/canvas/SettingsPanel.tsx'], needle: 'set-err-${k}' },
  // R245（#172 应用内即时换档）：语言那颗的控件与当屏生效实证句（r245 活闸引用）
  { tid: 'set-language', files: ['src/canvas/SettingsPanel.tsx'], needle: 'set-${spec.key}' },
  { tid: 'set-lang-applied', files: ['src/canvas/SettingsPanel.tsx'] },
];
const TID_EXEMPT = ['sim-lock-toggle']; // r115 退役探针：断言旧胶囊已不在场，产品无此元素是本判据的一部分

describe('R204 台账锚闸：活闸选择器纪律（#153）', () => {
  it('① dismiss 死码禁令：全 tests/*.cjs（含死档）零「点跳过/Skip」形状', () => {
    const all = readdirSync(join(REPO, 'tests')).filter((f) => f.endsWith('.cjs'));
    expect(all.length, 'tests/*.cjs 扫描为空＝闸瞎').toBeGreaterThan(100);
    const offenders: string[] = [];
    for (const f of all) {
      const s = stripComments(read(`tests/${f}`));
      if (/has-text\(["'](?:跳过|Skip)["']\)/.test(s)) offenders.push(`${f}: has-text 跳过/Skip`);
      if (/await dismiss\(/.test(s) || /const dismiss\s*=/.test(s)) offenders.push(`${f}: dismiss 定义/调用`);
    }
    expect(offenders, `dismiss 模式回潮（＝白付 2.5s/次超时税；产品无此按钮，见 R204 束A 探针）: ${offenders.join(' | ')}`).toEqual([]);
  });

  it('② 活闸 title 文案锚禁令：78 格 + _ui.cjs 剥注释后零 [title= 选择器（白名单两枚墓碑）', () => {
    const offenders: string[] = [];
    for (const f of LIVE_FILES) {
      const allow = TITLE_ALLOW.filter((a) => a.file === f);
      for (const line of stripComments(read(f)).split('\n')) {
        if (!/\[title[=~^*]?="[^"]*"\]/.test(line)) continue;
        const kept = allow.filter((a) => line.includes(a.needle));
        if (kept.length === 0) offenders.push(`${f}: ${line.trim().slice(0, 100)}`);
      }
    }
    expect(offenders, `活闸里新出现 title 文案锚（r164 事故族：改一句 tooltip 炸一串闸；要点按钮一律 data-testid）: ${offenders.join(' | ')}`).toEqual([]);
  });

  it('③-a 闸引用的 testid 必须全部登记在钉表（漏登记＝闸瞎写）', () => {
    const refs = new Set<string>();
    for (const f of LIVE_FILES) {
      const s = read(f);
      for (const m of s.matchAll(/data-testid="([^"]+)"/g)) refs.add(m[1]);
      for (const m of s.matchAll(/data-testid=\\"([^"\\]+)\\"/g)) refs.add(m[1]);
    }
    expect(refs.size, 'testid 引用抽取为空＝闸瞎').toBeGreaterThan(20);
    const unmapped = [...refs].filter((r) => !TID_PIN.some((p) => p.tid === r) && !TID_EXEMPT.includes(r));
    expect(unmapped, `闸引用了未登记 testid（补进 TID_PIN 并钉产品文件）: ${unmapped.join(', ')}`).toEqual([]);
  });

  it('③-b 钉表每颗 testid 必须仍钉在产品源文件里（产品删钮/改锚不同步＝运行期静默超时）', () => {
    const missing: string[] = [];
    for (const p of TID_PIN) {
      for (const f of p.files) {
        const src = read(f);
        const ok = p.needle ? src.includes(p.needle) : src.includes(`data-testid="${p.tid}"`);
        if (!ok) missing.push(`${p.tid} ← ${f}${p.needle ? `（模板 ${p.needle}）` : ''}`);
      }
    }
    expect(missing, `钉表失锚（产品侧被删/改名＝同步改闸或恢复）: ${missing.join(' | ')}`).toEqual([]);
  });

  it('③-c 钉表每颗 testid 必须仍被至少一格活闸引用（死钉条目＝清表）', () => {
    const refCount = new Map<string, number>();
    for (const f of LIVE_FILES) {
      const s = read(f);
      for (const p of TID_PIN) {
        if (s.includes(`data-testid="${p.tid}"`) || s.includes(`data-testid=\\"${p.tid}\\"`)) {
          refCount.set(p.tid, (refCount.get(p.tid) ?? 0) + 1);
        }
      }
    }
    const dead = TID_PIN.filter((p) => !refCount.has(p.tid)).map((p) => p.tid);
    expect(dead, `钉表里没人引用的死条目: ${dead.join(', ')}`).toEqual([]);
  });

  it('④ 菜单/对话框稳定锚（R241/#153）：活闸 data-vv-item 值必须钉在产品源；ok/cancel 二锚必须在三只对话框', () => {
    // 正向：闸里每颗 data-vv-item="<x>"，产品菜单定义处真有 id: '<x>'（ContextMenuItem.id → data-vv-item 渲染链
    //   由 ContextMenu.tsx 钉住）——写个不存在的锚＝运行期静默超时，这里静态抓。
    //   R369/R370（#202）：explorer 右键菜单的 id 全家（explorer-new-file/new-folder/rename/delete/
    //   copy-path）住 src/app/ExplorerOps.tsx 的 menuItems——r369 那颗活闸按它认项，名单随刀涨。
    //   F12／U11：齿轮「管理」菜单的 id 全家（gear-settings/gear-keybindings/gear-palette/gear-files）
    //   住 IdeShell 的 gearItems——r-f12 那颗活闸按它认项，不加这面＝闸点了颗不存在的锚、静默超时。
    const prod = ['src/components/SandboxCanvas.tsx', 'src/canvas/CanvasApp.tsx', 'src/lib/sandboxCellMenu.ts', 'src/app/ExplorerOps.tsx', 'src/app/IdeShell.tsx']
      .map((f) => read(f)).join('\n');
    // 批次B：ConfirmDialog 已并入 QuickInput 服务层——ok/cancel 锚改钉渲染面（QuickInputLayer）。
    const dialog = read('src/app/quickInput/QuickInputLayer.tsx');
    expect(dialog, 'QuickInputLayer ⛔ data-vv-ok 锚（R241 对话框稳定锚失守）').toContain('data-vv-ok');
    expect(dialog, 'QuickInputLayer ⛔ data-vv-cancel 锚').toContain('data-vv-cancel');
    // R244（#153 第二子）：FileBinding / BusWidth 的确定·取消同族补锚——改按钮文案不再炸 r84/r30/r31。
    const fileBinding = read('src/components/SandboxFileBindingDialog.tsx');
    expect(fileBinding, 'SandboxFileBindingDialog ⛔ data-vv-ok/data-vv-cancel（R244）').toMatch(/data-vv-ok[\s\S]*data-vv-cancel|data-vv-cancel[\s\S]*data-vv-ok/);
    const busWidth = read('src/components/BusWidthDialog.tsx');
    expect(busWidth, 'BusWidthDialog ⛔ data-vv-ok/data-vv-cancel（R244）').toMatch(/data-vv-ok[\s\S]*data-vv-cancel|data-vv-cancel[\s\S]*data-vv-ok/);
    // 动态拼接族（part-cat-<g.key> / part-place-<it.type> / signed-<k>）：静态 grep 抓不到字面 id，
    // 按前缀豁免并验拼接代码本身在场（产品源里那条 concat 没了＝这一族全瞎，红）。
    const DYN_PREFIX: Array<[string, string]> = [
      ['part-cat-', "id: 'part-cat-' + g.key"],
      ['part-place-', "id: 'part-place-' + it.type"],
      ['signed-', "id: 'signed-' + k"],
    ];
    const missing: string[] = [];
    for (const f of LIVE_FILES) {
      const s = stripComments(read(f));
      for (const m of s.matchAll(/data-vv-item="([a-zA-Z0-9-]+)"/g)) {
        const dyn = DYN_PREFIX.find(([p]) => m[1].startsWith(p));
        if (dyn) {
          if (!prod.includes(dyn[1])) missing.push(`${f.split('/').pop()} → 动态族 \${m[1]} 的拼接代码失蹤`);
          continue;
        }
        if (!prod.includes(`id: '${m[1]}'`)) missing.push(`${f.split('/').pop()} → ${m[1]}`);
      }
    }
    expect(missing, `活闸引用了产品没钉的菜单锚（改锚/删项不同步＝静默超时）: ${missing.join(' | ')}`).toEqual([]);
  });
});
