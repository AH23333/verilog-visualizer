import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * R222／#127：本仓同时用**三套**圈号编号——① 调用层的四道闸（`闸①`–`闸④`，含 `②′` 实参那一支）、
 * ② 分层账的「第①–⑬层」、③ 漂移闸 `⑤`–`⑬`。歧义出在第三套被**裸写**成「闸⑩」，读者无从分清
 * 那是第十层、第十颗漂移闸、还是不存在的"第十道闸"（#127 原登记只说到前两套共用写法，**说少了**）。
 *
 * 本批的口径：漂移闸⛔ 裸写，必须带「漂移」两颗字；正本两份档（`GATE_LAYERS.md`・`CONFIG_PROTOCOL.md`）
 * 由这颗尺钉。⚠ **CHANGELOG 与交接档故意⛔ 纳入**：那里的多数是**历史叙述**（名册 867：⛔ 追改），
 * 且并行会话正在写它们——把尺伸进去＝明天凭空一片红。
 */
// R231／#166：字符类从 ⑬ 放宽到 ㉔——漂移闸**早已越过十三颗**（⑭⑮⑯ 都在册），旧谓词那种"闸⑯"就漏网了。
// ⚠ 放宽要连**总体**一起放宽才不自欺：`docs/DEVELOPMENT.md` 同批纳入（现读它里面有「由闸⑬对账」与
//   「**闸⑮ 钉假宿主…**」两颗裸写），另加一颗非空正件钉"⑭+ 那一维真在被人写"。
const BARE = /(?<!漂移)闸\s*[⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳㉑㉒㉓㉔]/;   // ⚠ 允许 `闸 ⑩` 那种带空格的写法（⛔ 容得下＝尺能被空格绕过）

describe('R222／#127：三套圈号编号各写各的，漂移闸⛔ 裸写', () => {
  it('①正本档里⛔ 再出现裸写的「闸⑤+」（要写「漂移闸⑤+」）', () => {
    for (const f of ['docs/GATE_LAYERS.md', 'docs/CONFIG_PROTOCOL.md', 'docs/DEVELOPMENT.md']) {
      const t = readFileSync(f, 'utf8');
      const bad = t.split('\n').map((l, i) => [i + 1, l] as const).filter(([, l]) => BARE.test(l));
      expect(bad, `${f} 还有 ${bad.length} 处裸写：${bad.slice(0, 3).map(([n, l]) => `${n}:${l.trim().slice(0, 60)}`).join(' ⎮ ')}`).toEqual([]);
    }
  });

  it('②这条判据⛔ 空转：正本确实在用「漂移闸<⑤+>」那种带限定的写法', () => {
    const t = readFileSync('docs/GATE_LAYERS.md', 'utf8');
    expect(/漂移闸[⑤⑥⑦⑧⑨⑩⑪⑫⑬]/.test(t), '一颗漂移闸都没写＝①那条是恒真断言（名册 411/483 那一族）').toBe(true);
    // R231：放宽到 ㉔ 之后，那颗新轴也得有正件（否则"类宽了、总体⛔ 宽"＝我的尺自己骗自己）。
    expect(/漂移闸[⑭⑮⑯⑰⑱⑲⑳㉑㉒㉓㉔]/.test(t),
      '⑭+ 那一维在册档里一次都没出现＝本批放宽的字符类⛔ 有人写（要么把类收窄回 ⑬，要么那几颗漂移闸没入册）').toBe(true);
  });

  it('③「闸①–④」那套词的边界由生成物钉：闸序只列四道（含 ②′），⛔ 混进第五道', () => {
    const line = readFileSync('docs/API_REFERENCE.md', 'utf8').split('\n').find((l) => l.includes('**闸序'));
    expect(line, 'API_REFERENCE 里那句「闸序」不见了（生成器改了＝这颗该红）').toBeTruthy();
    const s = line as string;
    for (const k of ['① 登记', '② surfaces', '③ 档案', '④']) expect(s, `闸序少了一道：${k} → ${s.slice(0, 220)}`).toContain(k);
    expect(s).toContain('②′');                       // 实参那一支挂在 ②′（⛔ 升成第五道＝两套编号又混）
    expect(s).not.toMatch(/[⑤⑥⑦⑧⑨]/);
  });

  it('④同一条口径在源码里也照写：注释里提漂移闸要带限定词', () => {
    for (const f of ['src-tauri/src/gates.rs', 'src-tauri/src/audit.rs', 'extension/src/toolRegistry.ts']) {
      const t = readFileSync(f, 'utf8');
      const bad = t.split('\n').map((l, i) => [i + 1, l] as const).filter(([, l]) => BARE.test(l));
      expect(bad, `${f}: ${bad.map(([n, l]) => `${n}:${l.trim().slice(0, 50)}`).join(' ⎮ ')}`).toEqual([]);
    }
  });

  // R228／#127 后半：同一颗**端点闸**在 CONFIG_PROTOCOL 一份档里有两个号（说明书串号里它＝②，
  // 而 `surfacesGlobal` 那颗总闸的注释写成了 `闸①`＝①在串号里是「登记」）。歧义不是难看，是**会误导行动**：
  // 照着"闸①＝端点"去读 `blockers`／审批回包的人，会把拒因归错到登记那一档（agent 查无那颗工具 vs 端点没开是两回事）。
  // 口径（第一版按"同一行"判被自己否掉：串号那句「① 登记 → ② surfaces → …」把四颗号都写在一条行里＝假红）：
  // 按**每一次出现**取 ±30 字窗口，窗口里要出现端点那一族的词（`端点`／`总闸`／`surfaces*`），
  // 且⛔ 出现别道闸自己的名字（`登记`／`档案`／`审批`／`实参`）——那说明这颗号讲的是别道闸，不算进总体。
  // ⚠ 窗口法的已知边界：两颗号挤在同一行且分别讲的是别道闸时会串（`API_REFERENCE.md` 卷首那句就是一颗反例），
  //   所以本尺**只吃 §9.4 那颗串号刚重写过的 `CONFIG_PROTOCOL.md`**；说明书那句由③钉、②贴 surfaces 那颗由⑥钉。
  const EP_WORDS = /端点|总闸|surface/i;
  const OTHER_GATE = /登记|档案|审批|实参/;
  function epGateNumbers(file: string) {
    const out: Array<{ line: number; num: string; ctx: string }> = [];
    readFileSync(file, 'utf8').split('\n').forEach((l, i) => {
      for (const m of l.matchAll(/闸\s*([①②③④])/g)) {
        const at = m.index ?? 0;
        const ctx = l.slice(Math.max(0, at - 30), at + m[0].length + 30).trim();
        if (EP_WORDS.test(ctx) && !OTHER_GATE.test(ctx)) out.push({ line: i + 1, num: m[1], ctx });
      }
    });
    return out;
  }
  it('⑤端点闸在 `CONFIG_PROTOCOL.md` 一份档里只许一个号（＝说明书那颗 ②；`闸①` 是「登记」）', () => {
    const hits = epGateNumbers('docs/CONFIG_PROTOCOL.md');
    expect(hits.length, '总体为空＝本尺瞎了（端点那颗闸换了写法，射程要重数；名册 485）').toBeGreaterThan(0);
    const nums = [...new Set(hits.map((h) => h.num))];
    expect(nums, `第 ${hits.map((h) => h.line).join('/')} 行给同一颗端点闸报了两个号：${hits.map((h) => `${h.line}:${h.num}:${h.ctx.slice(0, 40)}`).join(' ⎮ ')}`).toEqual(['②']);
  });
  it('⑥这颗尺⛔ 空转：被比的那颗串号正本确实在册（`闸序` 那句里 ②＝surfaces）', () => {
    const line = readFileSync('docs/API_REFERENCE.md', 'utf8').split('\n').find((l) => l.includes('**闸序')) as string;
    expect(/②\s*surfaces/.test(line), `串号正本里 ② 不再贴着 surfaces＝⑤那条的期望要跟着改：${line.slice(0, 200)}`).toBe(true);
  });
});
