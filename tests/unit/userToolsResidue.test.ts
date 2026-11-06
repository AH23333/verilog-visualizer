/**
 * user.* 工程级落盘的**半截写炸砖死**格（2026-11-07 扩展壳深挖发现）：
 * installProjectTool 旧形三写串行——tool.mjs 落成后 tool.json 写炸 ⇒ 抛出去且名册没进（设计正确），
 * 但 vdir/tool.mjs 留在盘上 ⇒ 重装撞版校验见它就 ALREADY_EXISTS（同 sha＝幂等拒），
 * 而 uninstallTool 走名册查无此册 ⇒ 这版**永远装不上**（只能手删 .vv/tools）。
 * 修复：三写任一炸＝尽力摘净 vdir 再抛（写炸也零残留，与 selfTest 不过同纪律）。
 * 反向自证：摘掉 catch 里的清场那行 ⇒ 「写炸后重装」案当场 ALREADY_EXISTS＝红。
 */
// @vitest-environment node
import { describe, it, expect, beforeEach } from 'vitest';
import { installProjectTool, lookupUserTool, __resetUserTools, UserToolFault, type UserToolsFs } from '../../extension/src/userTools';

const GOOD_SCRIPT = `export function run(input) { return { ok: true, nets: ((input.graph && input.graph.nets) || []).length, echo: (input.params && input.params.echo) || null }; }`;
const GOOD_MANIFEST = {
  name: 'netcount', title: '数 net', version: 'v1.0.0', inputSchema: { type: 'object' }, returns: '{ok,nets,echo}',
  selfTest: { input: {}, expectShape: { ok: true, nets: 0, echo: null } },
};
const BUILTIN = ['graph.read', 'sys.listTools'];

/** 内存假 fs（与 userTools.test.ts 的台架同族）：files=路径→字节，dirs=已知目录集；failOn 的路径写即炸。 */
function memFs(failOn: string[] = []): UserToolsFs & { files: Map<string, Uint8Array> } {
  const files = new Map<string, Uint8Array>();
  const dirs = new Set<string>();
  const norm = (p: string) => p.replace(/\\/g, '/').replace(/\/+$/, '');
  return {
    files,
    async readFile(p) { const b = files.get(norm(p)); if (!b) throw new Error('ENOENT'); return b; },
    async writeFile(p, c) {
      const n = norm(p);
      if (failOn.some((f) => n.endsWith(f))) throw new Error('EIO: 磁盘写炸（台架注入）');
      files.set(n, c);
    },
    async createDirectory(p) { dirs.add(norm(p)); },
    async readDirectory(p) {
      const n = norm(p) + '/';
      const seen = new Map<string, number>();
      for (const d of dirs) if (d.startsWith(n)) { const seg = d.slice(n.length).split('/')[0]; seen.set(seg, 2); }
      for (const k of files.keys()) if (k.startsWith(n)) { const seg = k.slice(n.length).split('/')[0]; if (!seen.has(seg)) seen.set(seg, 1); }
      return [...seen.entries()];
    },
    async delete(p, opts) {
      const n = norm(p);
      if (opts.recursive) {
        for (const k of [...files.keys()]) if (k === n || k.startsWith(n + '/')) files.delete(k);
        for (const d of [...dirs]) if (d === n || d.startsWith(n + '/')) dirs.delete(d);
      } else { files.delete(n); }
    },
    async stat(p) { const b = files.get(norm(p)); if (!b) throw new Error('ENOENT'); return { mtimeMs: 1 }; },
  };
}

describe('user.* 工程级落盘：写炸零残留（半截 vdir ⛔ 砖死版本号）', () => {
  beforeEach(() => __resetUserTools());
  const root = 'D:/p';

  it('tool.json 写炸 ⇒ 抛错且名册没进＋vdir 摘净 ⇒ 同版重装直过（旧形＝ALREADY_EXISTS 砖死）', async () => {
    const bad = memFs(['/tool.json']);   // tool.mjs 能落，tool.json 必炸＝半截注入点
    await expect(installProjectTool({ script: GOOD_SCRIPT, manifest: GOOD_MANIFEST }, BUILTIN, {}, { fs: bad, root }))
      .rejects.toThrowError(/磁盘写炸/);
    expect(lookupUserTool('user.netcount'), '写炸⛔ 进册').toBeNull();
    expect(bad.files.size, `半截残留没摘净（vdir 里的 tool.mjs 会砖死这版）: ${[...bad.files.keys()]}`).toBe(0);
    // 重装（换健康的 fs 但同一颗根——生产等价＝盘上那次失败后的下一次安装）
    const good = memFs();
    const entry = await installProjectTool({ script: GOOD_SCRIPT, manifest: GOOD_MANIFEST }, BUILTIN, {}, { fs: good, root });
    expect(entry.source).toBe('project');
    expect(lookupUserTool('user.netcount')?.version).toBe('v1.0.0');
  });

  it('current 写炸（最后一写）＝同样零残留可重装；清场自己炸了⛔ 盖过原错（原错如实递出）', async () => {
    const bad = memFs(['/current']);
    await expect(installProjectTool({ script: GOOD_SCRIPT, manifest: GOOD_MANIFEST }, BUILTIN, {}, { fs: bad, root }))
      .rejects.toThrowError(/磁盘写炸/);
    expect(bad.files.size, 'current 写炸的半截也要摘净').toBe(0);
    // 清场 delete 也炸的形：failOn 同时卡 delete——原错仍如实递（catch 吞的是清场错，⛔ 是安装错）
    const stubborn = memFs(['/current']);
    const origDelete = stubborn.delete.bind(stubborn);
    stubborn.delete = async (p, o) => { if (String(p).endsWith(manifest_vdir())) throw new Error('清场也炸'); return origDelete(p, o); };
    function manifest_vdir() { return '/.vv/tools/netcount/v1.0.0'; }
    await expect(installProjectTool({ script: GOOD_SCRIPT, manifest: GOOD_MANIFEST }, BUILTIN, {}, { fs: stubborn, root }))
      .rejects.toThrowError(/磁盘写炸/);
    expect(lookupUserTool('user.netcount')).toBeNull();
  });

  it('正向对照：健康安装三写全落＋在册＋current 指这版（清场逻辑没误伤正常路径）', async () => {
    const fs = memFs();
    const entry = await installProjectTool({ script: GOOD_SCRIPT, manifest: GOOD_MANIFEST }, BUILTIN, {}, { fs, root });
    expect(entry.versions).toEqual(['v1.0.0']);
    expect(new TextDecoder().decode(fs.files.get('D:/p/.vv/tools/netcount/current'))).toBe('v1.0.0');
    expect(fs.files.has('D:/p/.vv/tools/netcount/v1.0.0/tool.mjs')).toBe(true);
    expect(fs.files.has('D:/p/.vv/tools/netcount/v1.0.0/tool.json')).toBe(true);
  });

  it('换工程清场（P1-① 同族）：resetProjectTools 只摘工程级、会话级留册（生命周期是窗口⛔ 是工程）', async () => {
    // 工程级一颗（旧根的盘上装来的）
    const fs = memFs();
    await installProjectTool({ script: GOOD_SCRIPT, manifest: GOOD_MANIFEST }, BUILTIN, {}, { fs, root });
    // 会话级一颗（agent 在窗口里装的——换工程不关窗口）
    const { installSessionTool } = await import('../../extension/src/userTools');
    installSessionTool({ script: GOOD_SCRIPT, manifest: { ...GOOD_MANIFEST, name: 'sessiontool' } }, BUILTIN, {});
    const { resetProjectTools } = await import('../../extension/src/userTools');
    resetProjectTools();
    expect(lookupUserTool('user.netcount'), '工程级留册＝新根 agent 调到旧根的脚本').toBeNull();
    expect(lookupUserTool('user.sessiontool'), '会话级被连坐＝生命周期本是窗口').not.toBeNull();
    // 幂等：再清一次⛔ 炸（零工程级时静默过）
    resetProjectTools();
    expect(lookupUserTool('user.sessiontool')).not.toBeNull();
  });

  it('接线钉：换工程钩真吃两颗清场＋按新根重装（钩里的调用被摘＝清场函数成死码＝泄漏回来无人知）', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync('extension/src/extension.ts', 'utf8');
    const hook = src.split('onDidChangeWorkspaceFolders')[1] ?? '';
    expect(hook, '换工程钩没调 resetProjectTools＝工程级工具跨工程留册').toContain('resetProjectTools()');
    expect(hook, '换工程钩没调 compilePanel 清场＝旧根编译单元数据漏到新根查询臂').toContain('resetCompilePanelForRootSwitch()');
    expect(hook, '清完没按新根重装＝换工程后 .vv/tools 全灭（该在的也不装回）').toContain('loadUserToolsAtStartup(projectRoot(context).fsPath');
  });
});
