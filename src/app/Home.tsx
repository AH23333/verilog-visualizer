import { useEffect, useState } from 'react';
import { t } from '../i18n';
import { bridgeListDocs, bridgeNewDoc, type DocsList } from '../lib/host/desktop';
import { getVsCodeApiOrNull } from '../lib/host/vscodeHost';

const isTauri = () => !!(window as any).__TAURI__;
function q(rel: string) { return 'doc.html?open=' + encodeURIComponent(rel); }

/**
 * 首页路线（R162 改判）：**工程里的真文件是默认路径**，本地草稿降级并说清代价。
 *
 * 上一版把「沙盒工作台·独立」（`#sb`＝绕过宿主桥，画布存 webview localStorage）标成推荐，
 * 理由是"联集模式下桌面壳是残缺画布"。那颗残缺是真缺陷（文档编辑发 `{vvh:'doc',op:'edit'}`
 * 被 Rust 当成未知 RPC 丢掉 ⇒ 改完即丢，见 `src-tauri/src/protocol.rs` 的 doc 通道），
 * 而绕过它的方式不该是"把用户送去一份 agent 与工程目录都看不见的存储"。
 * 桥补好后：文档卡＝开真 `.djs`；工程里没有文档时给一颗「新建电路文档」（落真文件）；
 * 独立卡留着（浏览器 dev / 快速试验有用），但写明**不写进工程目录**。
 */
export default function Home() {
  const [docs, setDocs] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!isTauri()) { setDocs([]); return; }
    let live = true;
    const poll = setInterval(() => {
      if (!getVsCodeApiOrNull()) return;                       // 垫片等 __TAURI__ 装好
      clearInterval(poll);
      bridgeListDocs().then((r: DocsList) => { if (live) setDocs(r.docs); }).catch(() => { if (live) setDocs([]); });
    }, 120);
    const kill = setTimeout(() => clearInterval(poll), 4000);  // 桥不亮＝回静态卡（桌面壳旧版/异常）
    return () => { live = false; clearInterval(poll); clearTimeout(kill); };
  }, []);
  const card = (href: string, title: string, desc: string, rec?: boolean) => (
    <a key={href} className="card" href={href}>
      <b className="t">{title}{rec && <span className="badge rec">{t('推荐')}</span>}</b>
      <span className="d">{desc}</span>
    </a>
  );
  // 新建＝宿主落一份真文件并把画布装上（成功后宿主推 init，本页导航到 doc.html 即接得住）
  const createDoc = async () => {
    if (busy) return;
    setBusy(true); setErr(null);
    try { const r = await bridgeNewDoc('circuit'); location.href = q(r.opened); }
    catch (e) { setErr(String(e)); setBusy(false); }
  };
  return (
    <div className="home">
      <h1>Verilog Visualizer</h1>
      <div className="sub">{t('数字电路画布 · 仿真 · 沙盒工作台')}</div>
      {docs && (
        <>
          <h2 className="sec">{t('工程文档')}</h2>
          {docs.length === 0 ? (
            <p className="d">
              {t('工程目录里还没有电路文档。')}
              <button className="plain" onClick={createDoc} disabled={busy}>{t('新建电路文档')}</button>
              {err && <span className="d"> {t('失败：')}{err}</span>}
            </p>
          ) : (
            <>
              <div className="grid">{docs.slice(0, 12).map((d) => card(q(d), d, t('打开并编辑此电路文档'), true))}</div>
              <p className="d">
                <button className="plain" onClick={createDoc} disabled={busy}>{t('新建电路文档')}</button>
              </p>
            </>
          )}
        </>
      )}
      <h2 className="sec">{t('工作台')}</h2>
      <div className="grid">
        {card('index.html', t('编译画布 · 联集'), t('宿主通道在线：AI agent 与另存可用；电路文档请走上方卡片'))}
        {card('doc.html#sb', t('本地草稿（独立模式）'), t('不连宿主桥：草稿只存在应用本地，不会写进工程目录，agent 与版本管理看不到它'))}
      </div>
      <footer>{t('文档由宿主通道打开并保存到工程目录；独立模式的草稿不写工程文件。')}</footer>
    </div>
  );
}
