// R247／#129：假宿主的形状⛔ 比真宿主交回的折叠结果瘦。
// 两个方向各一把：①`DEFAULT_CONFIG` 的每一颗键都必须在真 `HostConfig` 接口里在场（假档⛔ 私造字段）；
// ②真宿主"没写任何设置"那一档交回的**瘦档实证键**必须在 `DEFAULT_CONFIG` 在场（在场集＝r195 [11] 厚 fixture
//   与 dispatch.ts getConfig 回包两处交叉实证：sourceKind/sourcePath/sourceError/ignored + languageRaw）。
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const dochost = readFileSync(resolve(here, "../_dochost.cjs"), "utf8");
const hostTs = readFileSync(resolve(here, "../../src/lib/host/host.ts"), "utf8");
const dispatchTs = readFileSync(resolve(here, "../../extension/src/dispatch.ts"), "utf8");

// 抠 DEFAULT_CONFIG 顶层键（从声明行起，配平花括号）
function topKeys(src: string, decl: string): string[] {
  const i = src.indexOf(decl);
  if (i < 0) throw new Error(`声明失踪：${decl}`);
  let depth = 0; let start = -1; let end = -1;
  for (let p = src.indexOf("{", i); p < src.length; p++) {
    const ch = src[p];
    if (ch === "{") { depth++; if (depth === 1) start = p; }
    else if (ch === "}") { depth--; if (depth === 0) { end = p; break; } }
  }
  const body = src.slice(start + 1, end);
  const keys: string[] = [];
  let d = 0;
  let token = "";
  for (const ch of body) {
    if (ch === "{") d++;
    else if (ch === "}") d--;
    if (d === 0 && (ch === "," || ch === "\n")) {
      const m = token.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*:/);
      if (m) keys.push(m[1]);
      token = "";
    } else token += ch;
  }
  return keys;
}

describe("R247／#129 假宿主形状对齐真HostConfig", () => {
  const fake = topKeys(dochost, "const DEFAULT_CONFIG = {");
  const iface = (() => {
    const i = hostTs.indexOf("export interface HostConfig {");
    if (i < 0) throw new Error("HostConfig 接口失踪");
    let d = 0; let start = -1; let end = -1;
    for (let p = hostTs.indexOf("{", i); p < hostTs.length; p++) {
      if (hostTs[p] === "{") { d++; if (d === 1) start = p; }
      else if (hostTs[p] === "}") { d--; if (d === 0) { end = p; break; } }
    }
    return hostTs.slice(start + 1, end);
  })();
  it("①方向：DEFAULT_CONFIG 每一颗键都在 HostConfig 在场（⛔ 私造字段）", () => {
    for (const k of fake) {
      expect(new RegExp(`\\b${k}\\b`).test(iface), `HostConfig ⛔ 认 ${k}`).toBe(true);
    }
  });
  it("②方向：真宿主瘦档回包的实证键全在 DEFAULT_CONFIG 在场", () => {
    // 在场证据：dispatch.ts getConfig 回包现算 languageRaw；r195 厚 fixture 与 R199/#116 口径带四颗出处键。
    expect(dispatchTs.includes("languageRaw:")).toBe(true);
    for (const k of ["sourceKind", "sourcePath", "sourceError", "ignored", "languageRaw"]) {
      expect(fake.includes(k), `DEFAULT_CONFIG 缺 ${k}`).toBe(true);
    }
  });
  it("③未设语言的假档念 null 而⛔ 编 auto（未设≠说过）", () => {
    expect(/languageRaw: null/.test(dochost)).toBe(true);
  });
});
