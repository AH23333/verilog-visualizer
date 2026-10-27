// ============================================================================
// 协议 v0.3.1 §3/§12.5 · .vv/ 工程骨架初始化（命令 `verilogViz.initProject`）
// 幂等：已存在的文件一颗不覆（手编内容神圣）；只补缺。生成两件：
//   .vv/project.json（#148 裁决＝声明档：两壳运行期零读者，接线随首个真消费者（compileProfiles/阶段二）；
//     resolution 在**顶层**＝CONFIG_PROTOCOL §5 条5 那条设计规则（⛔ 藏进 bindings.*——2026-10-25 起与规则对齐，
//     老档 bindings.defaults.resolution 兼容照验）。maxDepth:8 是声明值——该维度今日无运行期实现，
//     ⛔ 再写「对齐实现/对齐常量」那类镜像句）
//   .vv/.gitignore（§12.5 规则表：本机/易失不提交，结构化共识提交）
// 后续阶段文件（env.json/api.grants.json/branch-B 目录）⛔ 提前创建——出现即 CONFIG_STAGE_SKIPPED 的思路，
// 在这里的等价物就是"不生成"。
// ============================================================================
import * as vscode from 'vscode';
import { writeWithSnapshotFs } from './snapshots';   // R280／#179
import { projectRoot } from './dispatch';

const PROJECT_JSON = {
  schemaVersion: '0.3.1',
  kind: 'project',
  $schema: '../schemas/vv-project.schema.json',
  meta: { name: '', description: '' },
  paths: { outDir: 'build', cacheDir: '.vv/cache' },
  resolution: { searchOrder: ['sameFolder', 'root', 'global'], maxDepth: 8, allowSelfReference: false },
};
const GITIGNORE = [
  '# verilog-visualizer 本机/易失配置（CONFIG_PROTOCOL §12.5）——结构化共识保持提交',
  'env.json',
  'runtime.json',
  'cache/',
  'agent/',
  'audit/',
  '',
].join('\n');

function then<T>(t: { then(onOk: (v: T) => void, onErr?: (e: unknown) => void): void }): Promise<T> {
  return new Promise<T>((res, rej) => t.then(res, (e) => rej(e)));
}
async function exists(uri: vscode.Uri): Promise<boolean> {
  return then(vscode.workspace.fs.stat(uri)).then(() => true, () => false);
}

/**
 * 初始化 .vv/ 骨架。返回 { created: [...], kept: [...] }（幂等报告）。
 */
export async function initProject(context: vscode.ExtensionContext): Promise<{ created: string[]; kept: string[] }> {
  const root = projectRoot(context);
  const vv = vscode.Uri.joinPath(root, '.vv');
  const targets: Array<[vscode.Uri, string]> = [
    [vscode.Uri.joinPath(vv, 'project.json'), JSON.stringify(PROJECT_JSON, null, 2) + '\n'],
    [vscode.Uri.joinPath(vv, '.gitignore'), GITIGNORE],
  ];
  const created: string[] = []; const kept: string[] = [];
  await then(vscode.workspace.fs.createDirectory(vv)).catch(() => undefined);
  for (const [uri, text] of targets) {
    if (await exists(uri)) { kept.push(uri.path); continue; }
    await writeWithSnapshotFs(uri, new TextEncoder().encode(text));   // R280／#179
    created.push(uri.path);
  }
  return { created, kept };
}
