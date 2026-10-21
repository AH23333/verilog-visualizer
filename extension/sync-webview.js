// vsce 只打包扩展目录 ⇒ 打包前把 Vite 产物复制成 extension/webview/。
// 开发态不需要它（extension.ts 会直接认 ../dist），所以这颗只在 package 前跑。
const fs = require('fs');
const path = require('path');
const src = path.resolve(__dirname, '..', 'dist');
const dst = path.join(__dirname, 'webview');
if (!fs.existsSync(path.join(src, 'index.html'))) {
  console.error('没有 ../dist/index.html：先跑 pnpm build（Vite 构建前端）');
  process.exit(1);
}
fs.rmSync(dst, { recursive: true, force: true });
fs.cpSync(src, dst, { recursive: true });
console.log('已同步 dist → extension/webview');
// R161 批次七（agent 走 MCP 桥）：claude 后端的 --mcp-config 指向随扩展分发的 mcp-server——
// 它是纯 node 标准库自含件（net/os/path/crypto），拷一份进 extension/ 才进得了 vsix。
const mcpSrc = path.resolve(__dirname, '..', 'mcp', 'mcp-server.cjs');
const mcpDst = path.join(__dirname, 'mcp');
fs.mkdirSync(mcpDst, { recursive: true });
fs.copyFileSync(mcpSrc, path.join(mcpDst, 'mcp-server.cjs'));
console.log('已同步 mcp/mcp-server.cjs → extension/mcp/');
