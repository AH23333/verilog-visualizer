/**
 * 闸门臂账自检（2026-11-03，批次B 收尾的系统防线）：⛔ 让"死臂"再无声长出来。
 *
 * 背景（本仓实锤）：r83 曾有五臂（[2b][4b][6][7][7b]）判据对象随旧 UI 退役后**恒 skip 却留在名册**，
 * r87 的 [4] 名册漏过 SnapshotDialog——"看板一直是绿"的折扣全靠人肉审计才看得见。这颗测试把账变成闸：
 *
 *  ① **登记表方案（务实优先）**：名册（run-all GATES）里每颗脚本的 skip 调用点数必须逐颗对上
 *     SKIP_LEDGER——多了＝新臂在 skip 却没登记（红，点名脚本与实扫标签）；少了＝账实不符（红，
 *     删了 skip 臂也要销账，⛔ 悄悄漂移）。⛔ 用"解析 cjs 全结构"是因为臂标签有动态模板/变量传参，
 *     静态求值太脆；登记表把"谁可以 skip、为什么"变成要签字的账。
 *  ② **裸 skip 禁令**：直接调用形态的 skip（非 `cond ? skip : …` 选择器）若本行与前三行都找不到
 *     守卫痕迹（if/else/三元/&&/forEach/catch…）⇒ 红（r83 [2b] 那族"无条件死臂"的形态）。
 *  ③ **退役臂⛔复活**：RETIRED 登记的臂标签不许再出现在判定代码里（注释里提到不算——先剥行注释再查）。
 *  ④ 读数清单：每颗脚本 实跑判定数（近似）/ 条件 skip 数 / 已退役臂，跑批日志里折扣可视化。
 *
 * 只读盘，不起浏览器。已知盲区（登记表口径的代价）：辅助函数不叫 skip 的档位看不见；块注释里的
 * `skip(` 会误计（现名册内无此形态）。新增 skip 时**先想清楚这臂是不是恒真条件**——恒真＝死臂，
 * 按 r83 流程显式退役（头注写原因/日期/原靶/实查依据），别进登记表。
 */
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/** 脚本 → 允许的 skip 调用点数 + 理由（2026-11-03 建档：逐颗按实扫读数登记，理由取自各臂守卫注释）。
 *  sites 数口径：直接 `skip(` 调用（含一行两颗）＋ `? skip :` 选择器，各算一颗。 */
const SKIP_LEDGER: Record<string, { sites: number; why: string }> = {
  'r7-p1a-wire': { sites: 2, why: '夹具画布没出可连线端口/灯没亮＝前置不成立，不作数' },
  'r60-part-binding-gate': { sites: 1, why: '部件项没出现在菜单里＝交互前置没成' },
  'r61-dark-label-gate': { sites: 5, why: '主题切换失败/拿不到 paper/展开视图没子件/遮罩没渲染' },
  'r62-sandbox-speed-gate': { sites: 5, why: '引擎不认钩子/滑条没找到/引擎起不来/档位量程没找到' },
  'r65-numbase-gate': { sites: 3, why: 'NumDisplay 没出/夹具文件没找到/回不了沙盒' },
  'r68-fanin-gate': { sites: 8, why: '没与门/拿不到坐标/回不了沙盒/重开没件' },
  'r71-abort-port-gate': { sites: 7, why: '夹具端口没找到/磁吸路径没走/端口磁吸不全' },
  'r76-sparse-mux-gate': { sites: 9, why: '没缓冲器/仿真起不来/坐标菜单按钮没拿到/案例表没读到' },
  'r81-line-gate': { sites: 1, why: '夹具没出重复定义错误＝前置不成立' },
  'r82-move-def-gate': { sites: 2, why: 'folderA/dragOk/cut/pasted 前置选择器' },
  'r83-errorcopy-gate': { sites: 1, why: '[3] 宿主桩没收到 publishProblems（其余四臂恒 skip 死臂已退役，见 RETIRED）' },
  'r84-binding-gate': { sites: 3, why: '文件行没找到/删除动作没成/reload 后不回沙盒' },
  'r85-posfidelity-gate': { sites: 2, why: '位置读数拿不到/编译展开图前置没成' },
  'r94-dff-polarity-gate': { sites: 6, why: '入口/编辑器没打开等前置族＋手柄交互没成' },
  'r95-signed-toggle-gate': { sites: 8, why: '前置族（入口/编辑器/开关没找到）＋交互没成' },
  'r121-annotation-gate': { sites: 15, why: '空白点没找到/前置没满足/手柄不可见等运行时前置' },
  'r135-part-search-gate': { sites: 6, why: '模型读数不足/遮罩没开/没有第二种件/编译画布没出' },
  'r135-svg-export-gate': { sites: 3, why: '下载没拿到（浏览器环境性）' },
  'r137-webview-csp-gate': { sites: 1, why: '[9] 变异臂判不了 cspSource（浏览器能力性，值得真机看一眼）' },
};

/** 显式退役的臂（脚本 → 臂标签）：判据已死、臂码已删，why 见各脚本头注。⛔ 复活。 */
const RETIRED: Record<string, string[]> = {
  'r83-errorcopy-gate': ['[2b]', '[4b]', '[6]', '[7]', '[7b]'],
};

function readRoster(): string[] {
  const src = fs.readFileSync(path.join('tests', 'run-all.cjs'), 'utf8');
  const m = /const GATES = \[([\s\S]*?)\];/.exec(src);
  if (!m) throw new Error('run-all.cjs 里没找到 GATES 名册（改名了？同步这里）');
  return Array.from(m[1].matchAll(/'([^']+)'/g)).map((x) => x[1]);
}

/** 剥行注释（保行号：注释内容置空）。朴素引号跟踪——判定用足够，⛔ 当 parser 用。 */
function stripLineComments(src: string): string {
  return src.split(/\r?\n/).map((line) => {
    let q: string | null = null;
    for (let i = 0; i < line.length - 1; i++) {
      const c = line[i];
      if (q) { if (c === '\\') i++; else if (c === q) q = null; continue; }
      if (c === '"' || c === "'" || c === '`') { q = c; continue; }
      if (c === '/' && line[i + 1] === '/') return line.slice(0, i);
    }
    return line;
  }).join('\n');
}

interface Site { line: number; label: string; direct: boolean }
// ⚠ `try` 不在守卫里：try{} 块里的 skip 照样无条件执行（r83 [2b] 当年就躺在 try 块里）。
const GUARD = /\bif\b|\belse\b|\bcase\b|\bcatch\b|\bfor\b|\bwhile\b|=>|forEach|\?\s|\?\?|&&|\|\|/;

/** 行首裸调用形态的 skip：往上配平括号找**最内层开块行**，开块行带守卫痕迹＝条件性，否则＝裸。 */
function guardedByBlock(lines: string[], idx0: number): boolean {
  let depth = 0;
  for (let i = idx0 - 1; i >= 0; i--) {
    const l = lines[i];
    for (let c = l.length - 1; c >= 0; c--) {
      const ch = l[c];
      if (ch === '}') depth++;
      else if (ch === '{') {
        if (depth === 0) return GUARD.test(l) || (i > 0 && GUARD.test(lines[i - 1]) && !/\S/.test(l.slice(0, c)));
        depth--;
      }
    }
  }
  return false;   // 顶层
}

function scanSkipSites(srcNoComment: string): Site[] {
  const lines = srcNoComment.split(/\r?\n/);
  const sites: Site[] = [];
  lines.forEach((raw, idx) => {
    const line = raw;
    if (/^\s*(export\s+)?(async\s+)?function\s+skip\b/.test(line)) return;   // 定义行
    let m: RegExpExecArray | null;
    const re = /\bskip\s*\(/g;
    while ((m = re.exec(line))) {
      const after = line.slice(m.index + m[0].length);
      const lit = /^[`'"]([^`'"\n]*)/.exec(after);
      const label = lit && !lit[1].includes('${') ? lit[1].slice(0, 24) : '<动态>';
      sites.push({ line: idx + 1, label, direct: true });
    }
    if (/\?\s*skip\s*:/.test(line)) {
      const nxt = (lines[idx + 1] || '').trim();
      const lab = /^[\s(]*[`'"]([^`'"\n]*)/.exec(nxt);
      sites.push({ line: idx + 1, label: lab && !lab[1].includes('${') ? lab[1].slice(0, 24) : '<动态选择器>', direct: false });
    }
  });
  return sites;
}

describe('闸门臂账自检（skip 登记表＋裸 skip 禁令＋退役臂⛔复活）', () => {
  const roster = readRoster();
  const report: string[] = [];

  it('每颗名册脚本的 skip 调用点数与登记表逐颗对账（未登记/漂移都红）', () => {
    const problems: string[] = [];
    for (const name of roster) {
      const f = path.join('tests', `${name}.cjs`);
      if (!fs.existsSync(f)) continue;                     // 缺档由 gateRosterGap 钉
      const sites = scanSkipSites(stripLineComments(fs.readFileSync(f, 'utf8')));
      const led = SKIP_LEDGER[name];
      if (!led) {
        if (sites.length) problems.push(`${name}: ${sites.length} 处未登记的 skip ⇒ ${JSON.stringify(sites.map((s) => `L${s.line}:${s.label}`))}`);
        continue;
      }
      if (sites.length !== led.sites) {
        problems.push(`${name}: 实扫 ${sites.length} 处 skip ≠ 登记 ${led.sites}（${sites.length > led.sites ? '新臂没登记＝折扣没签字' : '删了臂没销账＝账实漂移'}）⇒ ${JSON.stringify(sites.map((s) => `L${s.line}:${s.label}`))}`);
        continue;
      }
      const cells = (fs.readFileSync(f, 'utf8').match(/\bok\s*\(|\bbad\s*\(|\?\s*ok\s*:/g) || []).length;
      const ret = (RETIRED[name] || []).length;
      report.push(`${name.padEnd(28)} 判定调用≈${String(cells).padStart(3)} ｜ 条件 skip ${String(sites.length).padStart(2)} ｜ 已退役 ${ret}`);
    }
    const unLedgered = Object.keys(SKIP_LEDGER).filter((n) => !roster.includes(n));
    if (unLedgered.length) problems.push(`登记表里有已退名册的脚本（销账）：${unLedgered.join(', ')}`);
    expect(problems, `skip 账对不上：\n${problems.join('\n')}`).toEqual([]);
  });

  it('不允许"裸 skip"臂（无条件 skip＝r83 [2b] 那族死臂的形态）', () => {
    // 启发式自证（检测器⛔ 自己失明）：合成两段——try 块里的行首 skip 必须判**裸**（[2b] 当年形态），
    // if 块里的必须判守卫（r121 前置族形态）。两半各钉一次，坏一头这格就红。
    const inTry = ['(async () => {', '  try {', "    skip('[x] 死臂');", '  } catch { }', '})();'].join('\n').split('\n');
    expect(guardedByBlock(inTry, 2), 'try 块里的行首 skip 必须判裸').toBe(false);
    const inIf = ['if (!ok) {', "  skip('[y] 前置没成');", '}'].join('\n').split('\n');
    expect(guardedByBlock(inIf, 1), 'if 块里的 skip 必须判守卫').toBe(true);

    const bare: string[] = [];
    for (const name of roster) {
      const f = path.join('tests', `${name}.cjs`);
      if (!fs.existsSync(f)) continue;
      const lines = stripLineComments(fs.readFileSync(f, 'utf8')).split(/\r?\n/);
      for (const s of scanSkipSites(lines.join('\n'))) {
        if (!s.direct) continue;
        if (GUARD.test(lines[s.line - 1])) continue;       // 本行自带守卫（if {skip}、三元、forEach…）
        if (guardedByBlock(lines, s.line - 1)) continue;   // 最内层开块行是条件块
        bare.push(`${name}:${s.line} skip('${s.label}')`);
      }
    }
    expect(bare, `发现无条件裸 skip（判据已死的臂要显式退役，⛔ 留恒 skip）：\n${bare.join('\n')}`).toEqual([]);
  });

  it('已退役臂⛔复活（臂标签不许再出现在判定代码里）', () => {
    const revived: string[] = [];
    for (const [name, labels] of Object.entries(RETIRED)) {
      const f = path.join('tests', `${name}.cjs`);
      if (!fs.existsSync(f)) continue;
      const code = stripLineComments(fs.readFileSync(f, 'utf8'));
      for (const lab of labels) {
        if (code.includes(`'${lab}]`) || code.includes(`\`${lab}]`)) revived.push(`${name} ${lab}`);
      }
    }
    expect(revived, `退役臂复活成判定调用（先按头注流程谈复活条件，别直接加回）：\n${revived.join('\n')}`).toEqual([]);
  });

  it('读数清单：每颗名册脚本 实跑判定/条件 skip/已退役（折扣可视化）', () => {
    const retiredTotal = Object.values(RETIRED).reduce((n, a) => n + a.length, 0);
    const skipTotal = Object.values(SKIP_LEDGER).reduce((n, x) => n + x.sites, 0);
    console.log(`\n===== 闸门臂账清单（名册 ${roster.length} 颗；有 skip 点的 ${report.length} 颗；skip 点合计 ${skipTotal}，恒 skip 死臂 0；已退役臂合计 ${retiredTotal}） =====\n${report.join('\n')}`);
    expect(report.length).toBeGreaterThan(0);
  });
});
