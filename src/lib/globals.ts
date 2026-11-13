/**
 * 全局 UMD 脚本的惰性加载主人（R367／#202）。
 *
 * 为什么有这颗文件：digitaljs.js（≈2.4MB）＋ yosys/yosys.browser.js（≈6.2MB）合计 ≈8.6MB，
 * 此前由 index.html 两颗 <script> eager 同步加载——首屏关键路径全被它们占死；而 app.html
 * （dockview 工作台，画布/文档要嵌进去）一颗都不带。加载点从「HTML 引用」搬到「用到才注」：
 * Yosys 在 verilog.ts::initYosys 的进口处拦，digitaljs 在 useHostCompile 的编译成功缝拦。
 * 这里只管「把全局装上 window」：Yosys 实例化仍归 initYosys、Circuit 实例化仍归各消费点，
 * ⛔ 在这里抢它们的活（两层各管一段）。
 *
 * 路径口径：`import.meta.env.BASE_URL + 相对名`——dev（base '/'）拼出 `/digitaljs.js` 与
 * index.html 源码同款；build（base './'）拼出 `./digitaljs.js` 与 index.html 被 Vite 重写后
 * 同款。⛔ 写死绝对 `/yosys/…`：会绕过 VS Code webview 的 <base> 落到 origin 根＝资源协议
 * 404（verilog.ts locateFile 同一条教训，真机实测）。
 *
 * 全局真名（双双实证）：`window.Yosys`＝yosys.browser.js 顶格 `var Yosys = …`（wasm 综合
 * 器工厂，函数）；`window.digitaljs`＝digitaljs.js 的 UMD 尾 `t.digitaljs = n()`（器件/引擎
 * 命名空间对象）——与 src/lib/digitaljs.d.ts 的声明一致。
 */

/** 模块级记忆：在飞的注入共享同一颗 promise（并发调用＝同一次注入）；失败清档可重试（镜像 initYosys 的 catch）。 */
let yosysLoading: Promise<void> | null = null;
let digitaljsLoading: Promise<void> | null = null;

/**
 * 往 <head> 注一颗全局脚本，onload 后再 probe 全局（R367／#202）。
 * 为什么 onload 还要 probe：onerror 只兜网络失败；脚本到了却没把全局装上（构建残缺/被裁）
 * 不许冒充成功——probe 不过照样 reject，why 说清是哪种失败。
 * 重复注入⛔发生：在飞共享（模块级 promise 记忆）＋成功后调用方被 typeof 短路；
 * 失败后清档重试不算重复注入——上一颗 tag 已 onerror 退场。
 */
function injectGlobalScript(src: string, probe: () => boolean, label: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    // R456：扩展壳 webview 的 CSP 是 `script-src 'nonce-…' … cspSource`（extension/src/html.ts）。
    // 动态注入的 <script> 不带 nonce 会被 CSP 拦成「加载失败」——而 index.html/doc.html 删掉
    // eager 引用后，扩展壳正是靠这条注入路拿引擎。页面上任何一颗带 nonce 的 script 都带着
    // 本次装载的 nonce（html.ts 给所有 script 加同一颗），借过来即可；浏览器预览/CSP:null
    // 时取不到＝留空，行为不变。⛔ 用固定字符串或自己编一颗（那等于没有 CSP）。
    const nonce = document.querySelector<HTMLScriptElement>('script[nonce]')?.nonce;
    if (nonce) script.nonce = nonce;
    script.onload = () => {
      if (probe()) { resolve(); return; }
      reject(new Error(`${label} 脚本已载入（${src}）但全局没装上——构建残缺？`));
    };
    script.onerror = () => reject(new Error(`${label} 脚本加载失败：${src}`));
    document.head.appendChild(script);
  });
}

/**
 * 确保 `window.Yosys` 在场上（yosys.browser.js 的 wasm 综合器工厂）。已在场＝立刻 resolve；
 * 否则注入后 resolve。失败 reject 带一句 why。
 */
export function ensureYosys(): Promise<void> {
  if (typeof (window as any).Yosys === 'function') return Promise.resolve();
  yosysLoading ??= injectGlobalScript(
    import.meta.env.BASE_URL + 'yosys/yosys.browser.js',
    () => typeof (window as any).Yosys === 'function',
    'Yosys',
  ).catch((error) => { yosysLoading = null; throw error; });
  return yosysLoading;
}

/**
 * 确保 `window.digitaljs` 在场上（digitaljs.js 的 UMD 全局）。消费点用的是它的 `.Circuit`
 * 构造器，所以成功判据钉在 Circuit 上、不在壳对象上。已在场＝立刻 resolve；否则注入后
 * resolve。失败 reject 带一句 why。
 */
export function ensureDigitalJS(): Promise<void> {
  if (typeof (window as any).digitaljs?.Circuit === 'function') return Promise.resolve();
  digitaljsLoading ??= injectGlobalScript(
    import.meta.env.BASE_URL + 'digitaljs.js',
    () => typeof (window as any).digitaljs?.Circuit === 'function',
    'digitaljs',
  ).catch((error) => { digitaljsLoading = null; throw error; });
  return digitaljsLoading;
}
