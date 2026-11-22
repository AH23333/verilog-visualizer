/**
 * 体验走查卷五 U1 的防复发尺：src 消费面 `var(--vscode-*)` ⊆ VSCODE_ALIASES 在册（＋豁免名单）。
 * 病根复盘：桌面壳不注入 --vscode-* 真值（那是扩展宿主 webview 的机制），全靠别名层映射到 --vv-*；
 * 消费面写了个**不在册**的名字＝静默吃深色兜底——浅色主题白底白字（设置页整面看不见那张截图）。
 * 本尺把「消费 ⊆ 在册」钉成硬闸：新增消费忘入册即红（豁免名单只准收非颜色变量，⛔ 收色值）。
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { VSCODE_ALIASES } from '../../src/app/themeTokens';

const SRC = join(__dirname, '..', '..', 'src');
/** 非颜色/机制豁免：字号族两档同值无白底白字风险；入豁免须带原因注释。 */
const EXEMPT = new Set([
  '--vscode-font-size', // 字号（13px 两档同值）——色值一律⛔ 豁免
]);

const walk = (dir: string, out: string[] = []): string[] => {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|css)$/.test(f)) out.push(p);
  }
  return out;
};

describe('U1 防复发尺：--vscode-* 消费面必须全数在册', () => {
  it('src 内每个 var(--vscode-*) 名字都在 VSCODE_ALIASES（或豁免名单）——缺表即浅色白字雷', () => {
    const missing = new Map<string, string[]>();
    for (const file of walk(SRC)) {
      const text = readFileSync(file, 'utf8');
      for (const m of text.matchAll(/var\((--vscode-[a-zA-Z-]+)[,)]/g)) {
        const name = m[1];
        if (!name || EXEMPT.has(name)) continue;
        if (!(name in VSCODE_ALIASES)) {
          const rel = file.slice(SRC.length + 1).replace(/\\/g, '/');
          missing.set(name, [...(missing.get(name) ?? []), rel]);
        }
      }
    }
    expect(
      [...missing.entries()].map(([n, fs]) => `${n}（${fs.slice(0, 3).join(',')}）`).join(' | '),
      '发现未入别名表的 --vscode-* 消费——浅色主题会吃深色兜底（U1 同款白底白字）；修法：进 themeTokens.ts VSCODE_ALIASES 映射对应 --vv-* token',
    ).toBe('');
  });
});
