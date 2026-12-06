import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { IDE_COMMANDS } from '../../src/app/commands/definitions';

describe('R1023：窄档状态栏藏掉的三颗读数有命令面板替代入口', () => {
  const defs = readFileSync(resolve(process.cwd(), 'src/app/commands/definitions.ts'), 'utf8').replace(/\r\n/g, '\n');
  const shell = readFileSync(resolve(process.cwd(), 'src/app/IdeShell.tsx'), 'utf8').replace(/\r\n/g, '\n');
  const en = readFileSync(resolve(process.cwd(), 'src/i18n/en.ts'), 'utf8').replace(/\r\n/g, '\n');

  it('命令面板注册缩进宽度/行尾/编码三条命令', () => {
    const ids = IDE_COMMANDS.map((c) => c.id);
    expect(ids).toContain('editor.changeTabSize');
    expect(ids).toContain('editor.changeEol');
    expect(ids).toContain('editor.changeEncoding');
    expect(defs).toContain("run: (ctx) => ctx.changeTabSize()");
    expect(defs).toContain("run: (ctx) => ctx.changeEol()");
    expect(defs).toContain("run: (ctx) => ctx.changeEncoding()");
  });

  it('三条命令都接到既有的 editorPrefs 快选流程', () => {
    expect(shell).toContain('changeTabSize: () => { void pickTabSizeInteractive(); }');
    expect(shell).toContain('changeEol: () => { void pickEolInteractive(); }');
    expect(shell).toContain('changeEncoding: () => { void pickEncodingInteractive(); }');
    expect(shell).toContain('pickTabSizeInteractive, pickEolInteractive, pickEncodingInteractive');
  });

  it('英文界面有对应标题，不退成中文', () => {
    expect(en).toContain("'更改缩进宽度…': 'Change Indentation Width…'");
    expect(en).toContain("'更改行尾序列…': 'Change End of Line Sequence…'");
    expect(en).toContain("'更改文件编码…': 'Change File Encoding…'");
  });
});
