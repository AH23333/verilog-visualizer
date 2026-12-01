/**
 * 浏览器宿主（`pnpm dev` 与无头闸门跑在这里）。
 *
 * ⚠ 这一档的形状全部是"**抛 HostUnsupported**"，⛔ 改成"返回空结果"：
 *   调用方 `.catch(console.warn)` 靠 rejection 区分"宿主没有"与"宿主说没有"，
 *   返回空结果会把失败伪装成成功（当年 fileStore 拿空表删光用户文件那族教训）。
 *
 * 唯二真的实现了的能力：
 *   · 导出＝`<a download>`（saveExport 的老浏览器回退路径原样搬过来）
 *   · Problems/Output＝no-op（浏览器无 workbench UI 可挂，resolve 掉让调用方无感）
 *   · getConfig＝默认值（浏览器没有 Settings UI，回默认让画布能起）
 *   · 其余一律 reject：浏览器没有"项目目录"这个概念，⛔ 拿空结果糊弄调用方
 */
import { HostUnsupported, type HostConfig, type ProjectHost } from './host';

/**
 * ⛔ `throw`（同步炸）：接口声明的是 Promise，同步抛会让 `h.x().catch(...)` 这种写法在**调用点**炸开，
 * 而不是走到它自己的 catch 里——这条是这批单测第一次跑就抓到的形状错（类型在骗人）。
 */
const nope = (method: string): Promise<never> => Promise.reject(new HostUnsupported(method, 'browser'));

/** 浏览器档的默认配置（R203 起可被 updateConfig 原地改——dev 预览要能演束2 那张设置脸） */
const browserCfg: HostConfig = {
  compile: { noFlatten: false, noOpt: false, autoRecompile: true, timeoutMs: 120000 },
  sandbox: {
    gridSize: 16, showGrid: true, snapToGrid: true, wireStyle: 'metro',
    defaultBits: 1, autoStartSim: true, simSpeedMs: 10, foldConstants: true,
  },
  editorFontSize: 16,
};

export const browserHost: ProjectHost = {
  id: 'browser',

  getConfig: async () => browserCfg,

  /* R203/#155：浏览器档没有 Settings UI 也没有盘——内存里改一颗、交回新鲜全量。
     ⛔ 假持久化：刷新即回默认，这句只写在注释里（⛔ 偷偷落 localStorage 装成真店）。 */
  updateConfig: async (key, value) => {
    const parts = key.split('.');
    let node: Record<string, unknown> = browserCfg as unknown as Record<string, unknown>;
    for (let i = 0; i + 1 < parts.length; i++) {
      if (typeof node[parts[i]] !== 'object' || node[parts[i]] === null) node[parts[i]] = {};
      node = node[parts[i]] as Record<string, unknown>;
    }
    const leaf = parts[parts.length - 1];
    if (value === '') delete node[leaf];   // blankMeansUnset：两颗字符串键空串＝没说
    else node[leaf] = value;
    return browserCfg;
  },

  saveExportFile: async (bytes, defaultName, mime) => {
    const blob = new Blob([bytes], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = defaultName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    // 交回**我们递给浏览器的那颗名**（R166 口径：写面说它动了什么）。⚠ 浏览器自己的下载目录
    // 与重名后缀（`foo (1).svg`）JS 读不到 ⇒ 这一档的落点只有名、没有目录；宿主档位才有全路径。
    // R299：`snapshot` 在这一档恒 `null`＝**真话**（浏览器把字节交给下载管理器，程序既⛔ 知道落在哪、
    // 也⛔ 知道有没有盖掉谁的档）——⛔ 为了形状齐就编一颗 0。`cancelled` 同理恒 false：没有对话框可取消。
    return { savedAs: defaultName, cancelled: false, snapshot: null };
  },

  /* browser 档无 workbench UI 可挂——no-op（调用方 hostFire 吞掉，无副作用） */
  publishProblems: async () => {},
  appendOutput: async () => {},

  copyToSandbox: () => nope('copyToSandbox'),
  importLegacyData: () => nope('importLegacyData'),
  getAllBindings: () => nope('getAllBindings'),
  setDocBindings: () => nope('setDocBindings'),
  jumpToSource: () => nope('jumpToSource'),
  // R212·§4#2 收尾（一键开目录）：浏览器没有系统文件管理器可亮（界面也不长这颗钮，这颗是防御位）
  revealLastExport: () => nope('revealLastExport'),
  // R289／#191：浏览器那扇窗⛔ 有工程根的盘可退（防御位——界面也不长这两颗钮）
  listSnapshots: () => nope('listSnapshots'),
  restoreSnapshot: () => nope('restoreSnapshot'),
};
