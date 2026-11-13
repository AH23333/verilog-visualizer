// vsce 只打包扩展目录 ⇒ 打包前把 Vite 产物同步成 extension/webview/。
// 开发态不需要它（extension.ts 会直接认 ../dist），所以这颗只在 package 前跑。
//
// 打包链收口（本次）：
//  · ⛔ 旧版整目录递归删目标树——受限环境（CI 只读挂载／带批量删除保护的沙箱）会当场抛错；
//    改为「逐文件覆盖 + 删多余」，同步过程不删任何目录。
//  · 新增 --verify：只比对、不落笔。前置到 extension/package.json 的 `package` 脚本，
//    防「直接跑单包命令把过期的 extension/webview 打进 .vsix 且不报错」＝静默旧前端包。
//    正式发版链 pnpm ext:package 是 build → webview:sync → package(verify)，天然通过。
const fs = require('fs');
const path = require('path');

const SRC = path.resolve(__dirname, '..', 'dist');
const DST = path.join(__dirname, 'webview');

/** 递归列文件，返回 posix 风格相对路径（两端同一函数生成 ⇒ 可直接做集合差）。 */
function walkFiles(root) {
  const out = [];
  if (!fs.existsSync(root)) return out;
  for (const ent of fs.readdirSync(root, { withFileTypes: true })) {
    const abs = path.join(root, ent.name);
    if (ent.isDirectory()) {
      for (const child of walkFiles(abs)) out.push(`${ent.name}/${child}`);
    } else if (ent.isFile()) {
      out.push(ent.name);
    }
  }
  return out;
}

/** 从入口 HTML 抽出本地脚本/样式引用（只认 src/href，忽略外链）。 */
function localRefs(html) {
  const refs = [];
  for (const m of html.matchAll(/(?:src|href)="(?!https?:|data:|blob:)([^"]+)"/g)) {
    const rel = m[1].replace(/^\/+/, '').replace(/^\.\/+/, '').split('?')[0];
    if (rel) refs.push(rel);
  }
  return refs;
}

/**
 * 纯判据（可被单测真跑）：dist 的入口 HTML 与 webview 的入口 HTML 必须逐字相同，
 * 且入口引用的每颗本地资源在 webview 里都在场。返回人话错误；null＝一致。
 * 参数是目录根（默认仓库内两颗），便于单测拿临时目录做变异自证。
 */
function parityIssue(srcRoot = SRC, dstRoot = DST) {
  const srcIndex = path.join(srcRoot, 'index.html');
  const dstIndex = path.join(dstRoot, 'index.html');
  if (!fs.existsSync(srcIndex)) return `缺 ${srcIndex}：先跑 pnpm build（Vite 构建前端）`;
  if (!fs.existsSync(dstIndex)) return `缺 ${dstIndex}：先跑 pnpm -C extension webview:sync`;
  const a = fs.readFileSync(srcIndex);
  const b = fs.readFileSync(dstIndex);
  if (!a.equals(b)) {
    const ra = localRefs(a.toString('utf8')).slice(0, 4);
    const rb = localRefs(b.toString('utf8')).slice(0, 4);
    return `extension/webview 的前端不是当前 dist 的产物：\n` +
      `  dist/index.html    → ${ra.join(', ')}\n` +
      `  webview/index.html → ${rb.join(', ')}\n` +
      `  修法：pnpm build && pnpm -C extension webview:sync（或直接 pnpm ext:package）`;
  }
  const missing = localRefs(a.toString('utf8')).filter((rel) => !fs.existsSync(path.join(dstRoot, rel)));
  if (missing.length) return `webview 缺入口引用的资源：${missing.slice(0, 6).join(', ')}（重跑 webview:sync）`;
  return null;
}

function syncWebview(srcRoot = SRC, dstRoot = DST) {
  const srcFiles = walkFiles(srcRoot);
  if (!srcFiles.includes('index.html')) {
    console.error('没有 ../dist/index.html：先跑 pnpm build（Vite 构建前端）');
    process.exit(1);
  }
  fs.mkdirSync(dstRoot, { recursive: true });
  for (const rel of srcFiles) {
    const to = path.join(dstRoot, rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(path.join(srcRoot, rel), to);
  }
  // 删掉目标里已经不在 dist 的旧产物（逐文件，⛔ 整目录 rmSync）。
  // 删不掉不致命：旧 assets 会一起进包但入口 HTML 不引用它们；如实说破比静默留垃圾好。
  const keep = new Set(srcFiles);
  let removed = 0;
  const stale = [];
  for (const rel of walkFiles(dstRoot)) {
    if (keep.has(rel)) continue;
    try { fs.unlinkSync(path.join(dstRoot, rel)); removed += 1; }
    catch { stale.push(rel); }
  }
  console.log(`已同步 dist → extension/webview（${srcFiles.length} 文件，清掉 ${removed} 颗旧产物）`);
  if (stale.length) {
    console.warn(`[webview-sync] ${stale.length} 颗旧产物删不掉（不影响运行，但会进包）：${stale.slice(0, 6).join(', ')}${stale.length > 6 ? '…' : ''}`);
  }
  return { copied: srcFiles.length, removed, stale };
}

module.exports = { parityIssue, localRefs, walkFiles, syncWebview };

if (require.main === module) {
  if (process.argv.includes('--verify')) {
    const issue = parityIssue();
    if (issue) {
      console.error(`[vsix-parity] ${issue}`);
      process.exit(1);
    }
    console.log('[vsix-parity] extension/webview 与当前 dist 一致');
    process.exit(0);
  }
  syncWebview();
  // R161 批次七（agent 走 MCP 桥）：claude 后端的 --mcp-config 指向随扩展分发的 mcp-server——
  // 它是纯 node 标准库自含件（net/os/path/crypto），拷一份进 extension/ 才进得了 vsix。
  // 同步步收成一颗主人（sync-mcp.js）：esbuild.js 每次构建也跑它，开发态⛔ 起上一版镜像那颗桥。
  const { syncMcp } = require('./sync-mcp');
  const mcp = syncMcp();
  console.log(mcp.changed ? '已同步 mcp/mcp-server.cjs → extension/mcp/' : 'extension/mcp/mcp-server.cjs 已是最新');
}
