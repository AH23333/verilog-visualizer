/**
 * `.vscode/settings.json` 那颗档的**格式主人是编辑器**——VS Code 天天往里面写注释、尾逗号，BOM 也来自别的工具。
 * 桌面侧早已有这颗规矩（Rust `protocol.rs::strip_jsonc`，R200／#147：拿严格 JSON 读它就会"带注释⇒整份回落默认"，
 * 而扩展壳照生效＝同一份档两壳两套真值）。本文件＝**扩展壳那一侧的同一条规矩**，两壳的语义由
 * `shared/jsoncFixtures.json` 成对判（法同 `hostConfigFixtures.json`／`pathFixtures.json`）：
 * 同一批输入，TS 与 Rust 必须交回同一颗值——所以这里的循环结构**逐颗对着 Rust 那颗写**，
 * ⛔ "看起来等价"（起始两颗斜杠夹一颗星号那一臂就是这样漂的：一侧当它是没关的注释吃掉整档，另一侧当它已关）。
 *
 * ⚠ 按状态机走而⛔ 正则替换：值里那两颗连续斜杠（HTTP 冒号后那种）一旦被当注释咬掉，交回的就不是用户写的那颗值。
 * ⚠ 块注释跨行时要把**换行留在原处**——那句 `expected value at line N` 是用户去看哪一行的唯一线索
 *   （全折成一颗空格＝报错指着文件末尾说"这里坏了"，#141 那一族：诊断出口要说得出行号）。
 */

/** 去注释／尾逗号（BOM 由调用方先剥——与 Rust 那颗同分工）。 */
export function stripJsonc(src: string): string {
  let out = '';
  let inStr = false;
  let escaped = false;
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    i += 1;
    if (inStr) {
      out += c;
      if (escaped) escaped = false;
      else if (c === '\\') escaped = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') { inStr = true; out += c; continue; }
    if (c === '/') {
      const next = i < n ? src[i] : undefined;
      if (next === '/') {
        i += 1;                                              // 吃掉第二颗 /
        while (i < n) {
          const d = src[i];
          i += 1;
          if (d === '\n') { out += '\n'; break; }             // 留换行＝报错行号对得上
        }
        continue;
      }
      if (next === '*') {
        i += 1;                                              // 吃掉 `*`：`/*/` 因此是**没关的**注释（吃掉整档）
        let prev = '\0';
        let newlines = 0;
        while (i < n) {
          const d = src[i];
          i += 1;
          if (prev === '*' && d === '/') break;
          if (d === '\n') newlines++;
          prev = d;
        }
        if (newlines === 0) out += ' ';
        else out += '\n'.repeat(newlines);
        continue;
      }
      out += c;
      continue;
    }
    if (c === '}' || c === ']') {
      // ⚠ 只摘那颗逗号，**它后面的空白留在原处**：旧形状（本仓 Rust 那颗一直这样）先 trimEnd 再退一颗，
      //   于是 `{\n "a": 1,\n}` 里那颗换行被一起吃掉——报错的行号从此漂一格，正是上面那条"留换行"要防的事
      //   （R262／#158 配尺同一拍量到：TS 复刻后夹具的换行不变量当场红）。
      let j = out.length;
      while (j > 0 && /\s/.test(out[j - 1])) j--;
      if (j > 0 && out[j - 1] === ',') out = out.slice(0, j - 1) + out.slice(j);
      out += c;
      continue;
    }
    out += c;
  }
  return out;
}

/**
 * 折成 JS 值。交回的是**三态**而⛔ 一颗异常：
 * `ok`＝读到了；`empty`／`syntax` 由调用方决定怎么退（扩展壳 `getConfig` 退到"只问宿主那批键"那条旧路，
 * 而两者⛔ 同一张脸：`empty`＝那份档里没写东西（整份是注释也算），`syntax`＝写了而解不开——
 * 后者才欠用户一句"读不成"，前者什么都不欠）。
 */
export function parseJsonc(src: string):
  { ok: true; value: unknown } | { ok: false; why: 'empty' } | { ok: false; why: 'syntax'; message: string } {
  let text = src;
  while (text.charCodeAt(0) === 0xfeff) text = text.slice(1);   // BOM（Rust 那侧＝`trim_start_matches`，多颗也全剥）
  const body = stripJsonc(text);                                // ⚠ 先剥注释再问"空不空"：只问原文＝把"没写"报成"读不成"
  if (!body.trim()) return { ok: false, why: 'empty' };
  try {
    return { ok: true, value: JSON.parse(body) };
  } catch (e) {
    // 那句原话里的 `line N` 由**这颗**保真：位置是解析器在 `body` 上算的，而 `body` 的行号与用户那份档逐行对齐。
    return { ok: false, why: 'syntax', message: String((e as Error)?.message ?? e) };
  }
}
