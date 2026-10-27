/**
 * R238／#170：「标 B 却数 UTF-16」那一族的自动尺。
 *
 * 故事（现读八处，全在扩展壳）：`capLists256` 那顶"256KB"帽、`compile.hierarchy` 的"64KB"、
 * `sys.selfCheck` 的"128KB"都拿 `JSON.stringify().length`／`str.length` 当字节数——JS 那颗数的是
 * **UTF-16 单位**，中文正文一律最多放到标签的三倍才响；回包里的 `bytes: text.length`（res.parseFile）
 * 与账上的 `bytes: content.length`（doc:edit） likewise 把规模报小（本项目的测试语料本来就是中文）。
 * 而桌面 Rust 的 `String::len()` 数的**是**字节 ⇒ 同一句"单行超 1048576B 帽"两壳两种判法（名册 346 那一族：
 * 同一件事⛔ 两个口径）。同一拍还挖出更坏的一格：两壳的分帧都**每来一块就解码一次**，
 * 一颗中文被两块管道写切开＝两个 U+FFFD，agent 交上来的中文正文被静默改坏而这一枪照记成功。
 *
 * 两头判据：坏形状普查＝0（生产域、抹掉注释）＋正件＝每条谓词都被一颗"旧形状"样本咬到（⛔ 恒真，名册 411／425）。
 * 主人＝`shared/utf8Len.ts`；运行期那一维由 `tests/unit/extensionHost.test.ts`（CJK 夹具真打）与
 * cargo `mcpserver.rs::a_multibyte_char_split_across_reads_survives_framing`（切点逐颗试）各量一头。
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { jsonUtf8Bytes, utf8Bytes } from '../../shared/utf8Len';

const ROOT = join(__dirname, '..', '..');
const read = (rel: string) => readFileSync(join(ROOT, rel.split('/').join(sep)), 'utf8');

/** 抹掉注释：普查只咬**可执行码**那一维（名册 483／866 那一族——我自己写的"旧形如何谎"的说明⛔ 算复发）。 */
function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

/** 生产域：Rust 档切在 `#[cfg(test)]` 之前（台架夹具里那些形状＝我自己写的，⛔ 拿来当复发，名册 913）。 */
function prodFiles(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const name of readdirSync(join(ROOT, d))) {
      if (['node_modules', 'dist', 'target', 'out'].includes(name)) continue;
      const rel = `${d}/${name}`;
      const st = statSync(join(ROOT, rel.split('/').join(sep)));
      if (st.isDirectory()) walk(rel);
      else if (/\.(ts|tsx|rs|cjs)$/.test(name)) out.push(rel);
    }
  };
  walk(dir);
  return out;
}

/** 语料含那颗发进包里的桥脚本正本＋镜像：镜像漂回旧形状＝这一族复发（#164 那一格同法）。 */
const DIRS = ['extension/src', 'extension/mcp', 'mcp', 'src-tauri/src', 'shared', 'src'];
const CORPUS = DIRS.flatMap((d) => prodFiles(d)).map((rel) => ({
  rel,
  src: rel.endsWith('.rs') ? stripComments(read(rel).split('\n#[cfg(test)]')[0]) : stripComments(read(rel)),
}));

/** 谓词：每条配一颗"旧形状"正件——谓词自己也要被咬得住，否则命中 0 只是尺聋了。 */
const PREDATES: Array<{ name: string; re: RegExp; oldShape: string }> = [
  { name: '字段名叫 bytes 却取 .length', re: /bytes:\s*[A-Za-z_$][\w$.]*\.length\b/, oldShape: "return capLists256({ path: rel, kind: 'djs', bytes: text.length });" },
  { name: 'stringify 的 length 当帽', re: /JSON\.stringify\([^)]*\)\.length\s*[<>]/, oldShape: 'if (JSON.stringify(obj).length <= cap) return obj;' },
  { name: '字节帽的字面量配 .length', re: /\.length\s*[<>]=?\s*(262144|131072|65536)\b/, oldShape: 'if (j.length > 131072) { out.verdicts = out.verdicts.slice(0, 100); }' },
  { name: 'MAX_LINE 配 .length（两壳同判那句谎）', re: /\.length\s*[<>]=?\s*MAX_LINE\b/, oldShape: 'if (line.length > MAX_LINE) { sock.write(...); }' },
  { name: 'Rust 每读一块就 lossy 解码', re: /String::from_utf8_lossy\(&buf/, oldShape: 'pending.push_str(&String::from_utf8_lossy(&buf[..n]));' },
  { name: '每来一块就拼进字符串缓冲', re: /\+=\s*[A-Za-z_$][\w$.]*\.toString\('utf8'\)/, oldShape: "buf += d.toString('utf8');" },
  { name: '入站整条流设成 utf8（每块各解一次的另一种脸）', re: /\bprocess\.stdin\.setEncoding\(/, oldShape: "process.stdin.setEncoding('utf8');" },
  { name: '在 data 回调里就地解码整块（#186 那一形）', re: /\.on\('data'.*\.toString\(\)/, oldShape: "child.stdout?.on('data', (d) => flush(d.toString()));" },
  { name: '第二份量长抄本（主人只许一颗）', re: /Buffer\.byteLength\(/, oldShape: "return `string(${Buffer.byteLength(v, 'utf8')}B)`;" },
];

describe('「标 B 却数 UTF-16」那一族（#170・单位只许一颗主人）', () => {
  it('① 射程在场：语料非空・每把谓词各咬得住一颗旧形状（⛔ 拿"命中 0"当绿）', () => {
    expect(CORPUS.length, '生产域读空＝下面每颗普查恒真').toBeGreaterThan(40);
    for (const p of PREDATES) {
      expect(p.re.test(p.oldShape), `谓词「${p.name}」连旧形状都咬不到＝这把尺聋了`).toBe(true);
    }
  });

  it('② 普查＝0：生产域⛔ 再出现"标字节却数单位"的写法', () => {
    const hits: string[] = [];
    for (const file of CORPUS) {
      for (const p of PREDATES) {
        file.src.split('\n').forEach((line, i) => {
          if (p.re.test(line)) hits.push(`${p.name} ｜ ${file.rel}:${i + 1} ｜ ${line.trim().slice(0, 100)}`);
        });
      }
    }
    expect(hits, '这些行的单位又回到 UTF-16 位了：\n' + hits.join('\n')).toEqual([]);
  });

  it('③ 正件：每一顶帽与每一处规模都吃那颗主人（主人被搬走＝② 那一档会一起变聋）', () => {
    const domain = stripComments(read('extension/src/toolsDomain.ts'));
    expect(domain, '绑定表/回包那几顶帽又自己数 length').toContain('jsonUtf8Bytes');
    expect((domain.match(/jsonUtf8Bytes\(/g) ?? []).length, '帽上的主人被搬走＝② 变聋').toBeGreaterThanOrEqual(4);
    const bridge = stripComments(read('extension/src/mcpBridge.ts'));
    expect(bridge, '那句"单行超 NB 帽"又数单位').toContain('utf8Bytes(line) > MAX_LINE');
    expect(bridge, '分帧主人没了＝中文正文又被两块写切开').toContain('frameLines(state, chunk)');
    const editors = stripComments(read('extension/src/customEditors.ts'));
    expect((editors.match(/bytes: utf8Bytes\(content\)/g) ?? []).length, '账上那颗 bytes 又数单位（桌面记的是字节）').toBe(2);
    expect((domain.match(/bytes: raw\.byteLength/g) ?? []).length, 'res.parseFile 的 bytes 又不报盘上那颗数').toBe(2);
    const rust = stripComments(read('src-tauri/src/mcpserver.rs').split('\n#[cfg(test)]')[0]);
    expect(rust, '桌面分帧又回到按块解码').toContain('take_lines(&mut pending, &buf[..n])');
    // R269／#185：那颗发进包里的桥，**入站**这一头也得攒字节（旧形＝`setEncoding('utf8')` 每块各解一次・且⛔ 帽）。
    // ② 那把普查尺只挡得住"写法复发"；这一格挡的是"整条攒字节的进路被搬走"＝② 变聋那一维（同 R238 的正件形状）。
    const shim = stripComments(read('mcp/mcp-server.cjs'));
    expect(shim, '桥的入站分帧又回到按块解码＝中文正文又被两块写切开').toContain('takeInbound(inbound, chunk)');
    expect((shim.match(/\.byteLength\s*>\s*MAX_LINE/g) ?? []).length, '桥那侧的帽又改数单位（`.length` 配 MAX_LINE＝② 那把普查尺钉的谎）').toBeGreaterThanOrEqual(2);
    expect(shim, '桥入站越帽⛔ 再回话＝静默丢行复发').toContain('-32600');
    // 那颗 `argsDigest` 的 `B`（R221／#131 修的第一处）本批也并回同一颗主人＝全仓⛔ 第二份量长抄本
    const audit = stripComments(read('extension/src/apiAudit.ts'));
    expect((audit.match(/utf8Bytes\(/g) ?? []).length, '账上那三颗 `B` 又各数各的').toBeGreaterThanOrEqual(3);
  });

  it('④ 那颗 MAX_LINE 三处同值（分帧主人＋发进包里的桥・同一句话必须同判法）', () => {
    const mul = (re: RegExp, file: string): number => {
      const m = re.exec(read(file));
      return m ? Number(m[1]) * Number(m[2]) : -1;
    };
    // R270／#186：TS 侧那颗帽搬进 `shared/lineFraming.ts`（主人搬家＝针跟着搬，名册 735）；
    // 桌面 Rust 仍数 `String::len()`（字节）⇒ 三副实现（shared 主人／Rust／桥）交回同一个数。
    const ts = mul(/export const MAX_LINE = (\d+) \* (\d+);/, 'shared/lineFraming.ts');
    const rs = mul(/const MAX_LINE: usize = (\d+) \* (\d+);/, 'src-tauri/src/mcpserver.rs');
    const cj = mul(/const MAX_LINE = (\d+) \* (\d+);/, 'mcp/mcp-server.cjs');
    expect(ts, '分帧主人那颗帽抽不到＝尺瞎（或主人被搬走・改名而这座闸没跟着搬）').toBeGreaterThan(0);
    expect(rs, '桌面那颗帽抽不到＝同上').toBeGreaterThan(0);
    expect(cj, '桥那颗帽抽不到＝它又被人摘了（#185 的坏本体＝入站一行⛔ 帽）').toBeGreaterThan(0);
    expect([rs, cj], `单行硬帽三处分家：主人=${ts} Rust=${rs} 桥=${cj}`).toEqual([ts, ts]);
    // 两处扩展壳消费者都必须吃那颗主人（⛔ 各自再实现一遍＝#186 那一族的病根）
    const bridge = stripComments(read('extension/src/mcpBridge.ts'));
    const runtime = stripComments(read('extension/src/agentRuntime.ts'));
    expect(bridge, '命名管道那条不吃主人了＝第二份分帧又长出来').toContain("from '../../shared/lineFraming'");
    expect(runtime, '跑 agent 那条不吃主人了＝中文正文又被两块写切开（#186 的坏本体）').toContain("from '../../shared/lineFraming'");
    expect(runtime, '那条又回到自己攒字符串缓冲').toContain('frameLines(outState, d)');
    // 那句拒单文案逐字同文（⛔ 两处各写一遍措辞，#135 那一族）
    const tsMsg = /`单行超 \$\{MAX_LINE\}B 帽`/.test(read('extension/src/mcpBridge.ts'));
    const rsMsg = /"单行超 \{MAX_LINE\}B 帽"/.test(read('src-tauri/src/mcpserver.rs'));
    const cjMsg = /`单行超 \$\{MAX_LINE\}B 帽/.test(read('mcp/mcp-server.cjs'));
    expect([tsMsg, rsMsg, cjMsg], '那句帽话漂了一处').toEqual([true, true, true]);
  });

  it('⑤ 主人自己按标签的单位数（中文 3 倍・emoji 2 单位对 4 字节）', () => {
    expect(utf8Bytes('电源'), '两颗中文＝六字节').toBe(6);
    expect(utf8Bytes('🔌'), '一颗 emoji＝两单位对四字节').toBe(4);
    expect(JSON.stringify({ a: '电源' }).length, '夹具资格：串的单位⇔字节⛔ 相等，否则下面那格恒真').toBeLessThan(jsonUtf8Bytes({ a: '电源' }));
    expect(jsonUtf8Bytes({ a: '电源' }), '回包按 UTF-8 数（对照=那颗字面串的 Buffer 尺）').toBe(Buffer.byteLength('{"a":"电源"}', 'utf8'));
    expect(jsonUtf8Bytes(undefined), '量不出形状那颗只写 null').toBe(4);
  });
});
