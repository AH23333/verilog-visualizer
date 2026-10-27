// R262／#158：`.vscode/settings.json` 那颗档的**格式规矩**在 TS 这一侧的第一颗主人。
//
// 缺陷形状（R261 现读改口的 #158 真身）：扩展壳 `getConfig` 只遍历 `VV_SPECS` 那批上屏键去问宿主，
// 于是「用户写了而程序认不下」那一档（`ignored` 里的 `why:'unknown'`）在扩展壳**永远不会响**——
// 桌面读盘、答得出，扩展壳读宿主、答不出＝同一份工程两壳两张脸。要补这一档就得读那份档的**原文**
// （宿主的设置 API 只登记在册的键，拼错的那颗它根本不说），而读原文就绕不开编辑器的规矩：
// 注释、尾逗号、BOM、CRLF。桌面那颗规矩住 Rust（`protocol.rs::strip_jsonc`，R200／#147），
// TS 这边此前**一颗都没有**——所以这里既是新主人，也是成对判据的 TS 半颗（Rust 那半颗＝
// `protocol.rs` 的 `jsonc_matches_shared_fixtures`，两头吃 `shared/jsoncFixtures.json`）。
//
// ① 逐字对夹具＋换行颗数不变量（那句 `expected value at line N` 的唯一线索）
// ② `parseJsonc` 交回三态而⛔ 抛异常（读不成时调用方要能续走并如实说）
// ③ 反件：两族"看着能用"的旧修法在这批夹具上当场交回另一颗值（＝① 咬得到东西，⛔ 聋）
// ④ 生产域只许这一颗主人（负普查，每条谓词配一颗旧形状正件）＋扩展壳那颗真读者在场
// @vitest-environment node
import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { stripJsonc, parseJsonc } from '../../shared/jsonc';

const ROOT = path.resolve(__dirname, '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const fx = JSON.parse(read('shared/jsoncFixtures.json'));
const cases = fx.cases as Array<{ name: string; src: string; strip: string; jsonOk: boolean }>;

/** 抹注释（负普查⛔ 把我自己写的说明当复发，名册 886 那一族：判"禁 X"要读代码而⛔ 读原文）。 */
function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}
const nl = (s: string) => (s.match(/\n/g) ?? []).length;

/** 旧修法 A：按正则抹注释（⛔ 认字符串——③ 拿它当反件、④ 拿它的**函数原文**当正件）。 */
const legacyRegex = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, '');
/** 旧修法 B：剥注释时把**换行一起带走**（值仍然解得开，而报错从此指着错的那一行——① 那颗换行不变量就是为它设的）。 */
const legacyEatLines = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*\n?/g, '');

describe('① 成对判据的 TS 半颗（shared/jsoncFixtures.json）', () => {
  it('夹具档非空（空了＝这把尺聋，⛔ 把"两壳同一颗值"当结论）', () => {
    expect(cases.length, '夹具颗数').toBeGreaterThanOrEqual(15);
    expect(cases.filter((c) => c.jsonOk).length, '能解析的案⛔ 是零').toBeGreaterThanOrEqual(8);
    expect(cases.filter((c) => !c.jsonOk).length, '收不下的案⛔ 是零（坏下落也得两壳对齐）').toBeGreaterThanOrEqual(1);
  });

  for (const c of cases) {
    it(c.name, () => {
      const got = stripJsonc(c.src);
      expect(got, 'strip 逐字').toBe(c.strip);
      let ok = true;
      try { JSON.parse(got); } catch { ok = false; }
      expect(ok, '折完的串严格 JSON 收不收下').toBe(c.jsonOk);
    });
  }

  it('换行颗数一颗不少（报错说第几行，用户才去看第几行）', () => {
    const drift = cases.filter((c) => nl(stripJsonc(c.src)) !== nl(c.src));
    expect(drift.map((c) => c.name), `吃掉换行的案：${drift.map((c) => c.name).join(' / ')}`).toEqual([]);
  });
});

describe('② parseJsonc 交回三态而⛔ 抛', () => {
  it('编辑器写的那份（注释＋尾逗号＋CRLF）读到值', () => {
    const got = parseJsonc('{\r\n  // 网格\r\n  "verilogViz.sandbox.gridSize": 16,\r\n}\r\n');
    expect(got.ok).toBe(true);
    if (got.ok) expect(got.value).toEqual({ 'verilogViz.sandbox.gridSize': 16 });
  });

  it('空档／只注释的档＝empty（与"语法坏"⛔ 折成同一颗：那是两种退法）', () => {
    expect(parseJsonc(''), '空串').toEqual({ ok: false, why: 'empty' });
    expect(parseJsonc('   \n  \t\n'), '只有空白').toEqual({ ok: false, why: 'empty' });
    expect(parseJsonc('// 只有说明\n'), '只有注释').toEqual({ ok: false, why: 'empty' });
    expect(parseJsonc('{  }'), '空对象＝读到了，⛔ 是"没档"').toEqual({ ok: true, value: {} });
  });

  it('真语法坏＝syntax 而⛔ 把异常递给调用方（读不成时要能退到问宿主那条旧路）', () => {
    const got = parseJsonc('{ "a": 1 "b": }');
    expect(got.ok, JSON.stringify(got)).toBe(false);
    if (!got.ok) expect(got.why).toBe('syntax');
    expect(() => parseJsonc('{')).not.toThrow();
  });

  it('BOM 由这颗剥掉才认（Rust 那侧同分工：get_config 先 trim_start_matches）', () => {
    const got = parseJsonc('\uFEFF{"a":1}');
    expect(got.ok, '带 BOM 的档该读到').toBe(true);
    if (got.ok) expect(got.value).toEqual({ a: 1 });
    expect(parseJsonc('\uFEFF\uFEFF{"a":1}').ok, '多颗 BOM 也全剥（对着 Rust 那颗 trim_start_matches）').toBe(true);
  });

  it('值原样交回：串里那两颗斜杠⛔ 被当注释咬掉', () => {
    const got = parseJsonc('{"u":"http://x/y"} // 说明\n');
    expect(got.ok).toBe(true);
    if (got.ok) expect((got.value as { u: string }).u).toBe('http://x/y');
  });

  it('坏行号说得出**第几行**，而那句全靠"剥注释时把换行留在原处"', () => {
    // 这颗档：跨行块注释占第 2~3 行，缺逗号那颗真坏在第 5 行。旧修法把注释整段抹平＝同一句话把用户支到第 4 行。
    const src = '{\n  /* 说明\n     两行 */\n  "a": 1\n  "b": 2\n}';
    const got = parseJsonc(src);
    expect(got.ok, '这份该判成坏档').toBe(false);
    if (!got.ok && got.why === 'syntax') {
      const m = /line (\d+)/.exec(got.message);
      expect(m, `那句没说得出第几行：${got.message}`).not.toBeNull();
      expect(Number(m?.[1]), '报错指的行（用户去看那一行得真看见坏的那颗）').toBe(5);
    }
    const legacy = parseJsonc(legacyEatLines(src));             // 旧修法 B 的产物再喂解析器＝同一颗坏档的另一句
    if (!legacy.ok && legacy.why === 'syntax') {
      expect(Number(/line (\d+)/.exec(legacy.message)?.[1]), '旧修法 B 指的行').not.toBe(5);
    }
  });
});

describe('③ 这批夹具⛔ 聋：两族"看着能用"的旧修法当场交回另一颗值', () => {
  const inStr = cases.find((c) => c.src.includes('"http://x"'));
  const block = cases.find((c) => c.src.includes('/*x\ny*/'));

  it('夹具里那两案的在场自己先证（拿不到的话本 describe 会整档恒真）', () => {
    expect(inStr, '夹具缺"串里的 //"那一案').toBeDefined();
    expect(block, '夹具缺"跨行块注释"那一案').toBeDefined();
  });

  it('旧修法 A 在串值上就交回另一颗（① 的那批针咬得到正则替换那一族）', () => {
    expect(legacyRegex(inStr!.src), '旧修法 A 该与正本不等').not.toBe(inStr!.strip);
    expect(stripJsonc(inStr!.src), '正本必须真等于夹具（否则上一条的"不等"是比了两颗野值）').toBe(inStr!.strip);
  });

  it('旧修法 B 交回**同样的值**而行号漂了（＝"值对"⛔ 够，① 那颗换行不变量才看得见它）', () => {
    const legacy = legacyEatLines(block!.src);
    expect(legacy, '旧修法 B 该与正本逐字不等').not.toBe(block!.strip);
    expect(nl(legacy), '旧修法 B 吃了换行').toBeLessThan(nl(block!.src));
    expect(nl(stripJsonc(block!.src)), '正本把换行留在原处').toBe(nl(block!.src));
    // 这一句是本格的要点：旧修法 B 的值与正本**完全一样**——只比"解出来是什么"的尺永远看不见这一族
    expect(JSON.parse(legacy), '旧修法 B 的值照样解得开而⛔ 行号对').toEqual(JSON.parse(block!.strip));
  });
});

describe('④ 生产域只许这一颗主人', () => {
  const prodTs: string[] = [];
  for (const dir of ['shared', 'src', 'extension/src']) {
    const walk = (d: string) => {
      for (const name of fs.readdirSync(path.join(ROOT, d))) {
        if (name === 'node_modules' || name.startsWith('.')) continue;
        const p = path.join(d, name);
        if (fs.statSync(path.join(ROOT, p)).isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(name)) prodTs.push(p);
      }
    };
    walk(dir);
  }

  it('TS 生产域里剥 JSONC 的主人只有一颗', () => {
    const defs = prodTs.filter((rel) => stripComments(read(rel)).includes('export function stripJsonc'));
    expect(defs.map((d) => d.split(path.sep).join('/')), `第二颗主人：${defs.join(', ')}`).toEqual(['shared/jsonc.ts']);
    // ⚠ 本格⛔ 写成"生产域不许出现剥注释的正则"：`shared/verilogParse*.ts` 按正则剥的是 **Verilog 正文**的注释，
    //   那是另一件事——按形状发禁令会把自己的邻居抓成复发（名册 864 那一族：按那一维修，⛔ 放宽形状）。
  });

  it('真去读那份档原文的落点都吃这颗主人（主人配好了没人吃＝名册 814 那一族）', () => {
    const readers = prodTs.filter((rel) => {
      const code = stripComments(read(rel));
      return code.includes('settings.json') && code.includes('readFile');
    });
    expect(readers.length, 'TS 生产域里⛔ 有人读那份档的原文＝这一档整格恒真').toBeGreaterThan(0);
    const stray = readers.filter((rel) => !stripComments(read(rel)).includes('parseJsonc('));
    expect(stray, `读了原文却没吃主人：${stray.join(' / ')}`).toEqual([]);
  });

  it('扩展壳那颗真读者在场：getConfig 真吃 parseJsonc（主人配好了没人吃＝名册 814 那一族）', () => {
    const code = stripComments(read('extension/src/dispatch.ts'));
    expect(code, 'getConfig 没吃这颗主人').toContain('parseJsonc(');
    expect(code, '读的是那颗编辑器拥有的档').toContain('.vscode');
  });
});
