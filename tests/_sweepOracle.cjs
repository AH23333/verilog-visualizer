// 扫台三谓词的唯一主人（在册闸 tests/r-ux-sweep-gate.cjs 与它的诚实性臂共用这一颗）・R557 自纠版。
// ⚠ 这颗档是**唯一一份**判据：任何一侧⛔ 再本地写一遍命中判定（卷七 §四 那把 B 尺洗掉 129 颗／组合，
//   起点就是"闸里抄一份、探针里再抄一份"）。
//
// B 面口径（R557 定案・卷七 前置②「按可点主人判」）：中心那一发点**交给谁**＝事件沿 hit→parent 链 bubbles 到的可点件。
//   desc   ＝ hit 落在 el 自己或它的子孙里 ⇒ bubbles 到 el（「行中心命中同族单元格」正是这一档：单元格是子孙・主人是行）。
//   owner  ＝ hit 落在 el 的祖先上，而那位祖先（或更上的祖先）自己可点 ⇒ 同一颗主人接管，⛔ 算遮挡。
//   byDesign＝ ① hit 站在一颗可见模态层里而 el 不在（遮罩吃 chrome）；② 屏上有可见模态开着・el 在外面・
//              而 el 这条链的 pointer-events 被置成 none（命令面板那一档：整窗置灰・命中一路掉到 HTML 根）。
//   covered＝ 上面三档都不是 ⇒ 看得见却点不动（真缺陷・含「命中者＝el 的祖先而那位祖先⛔ 可点」这颗死区）。
//   ⚠ 旧口径是 `!hit.contains(el)`＝拿 element 身份把「祖先命中」整族洗成 self，
//     实测洗掉 palette 面 39~47 颗/组合（分类读数＝R557 那把一次性命中分类探针・台架产物见当日巡检报告）。
//     反钉＝r-ux-sweep 的 H-B1 臂（那颗夹具的 covered 记录里 anc 必须为真・旧口径下整臂不点名）。
const CLICK = 'button, a, [role="button"], [role="menuitem"], input[type="checkbox"], .ide-node, a.card';
const MODAL = '[role="dialog"], [data-quick-pick], .ide-settings-overlay, .ide-settings-shell, .vv-palette, [data-context-menu], [data-vv-agent-menu]';

// 交进页面执行的判据（函数体⛔ 引用本模块外层——page.evaluate 只序列化函数自己，选择器一律由 opts 递进来）。
module.exports = function vvSweepOracle(opts) {
  var O = opts || {};
  var CLICK = O.click;
  var MODAL = O.modal;
  var rgb = function (s) { var m = /rgba?\(([^)]+)\)/.exec(s || ''); if (!m) return null; var p = m[1].split(',').map(function (x) { return parseFloat(x.trim()); }); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  var lum = function (c) { var f = function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.2); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  var effBg = function (el) { var n = el; while (n) { var c = rgb(getComputedStyle(n).backgroundColor); if (c && c.a > 0.05) return c; n = n.parentElement; } return { r: 255, g: 255, b: 255, a: 1 }; };
  var nameOf = function (el) { return (el.getAttribute && (el.getAttribute('aria-label') || el.title) || el.textContent || '').trim().slice(0, 34); };
  var tagOf = function (el) { return el.tagName + '.' + String(el.className || '').split(' ').filter(Boolean).slice(0, 2).join('.').slice(0, 50); };
  var shown = function (el) { var cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  var out = { invisible: [], covered: [], overflow: [], counts: { texts: 0, total: 0, self: 0, desc: 0, owner: 0, byDesign: 0, fold: 0, off: 0, noHit: 0 } };

  // ── A 面・隐形文字（前景≈有效背景，或对比度 <1.5）
  var texts = [];
  document.querySelectorAll('*').forEach(function (el) {
    var cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return;
    var own = Array.prototype.slice.call(el.childNodes).some(function (n) { return n.nodeType === 3 && n.textContent.trim(); }); if (!own) return;
    var r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return;
    texts.push({ el: el, r: r, cs: cs });
  });
  out.counts.texts = texts.length;
  for (var i = 0; i < texts.length; i++) {
    var t = texts[i], fg = rgb(t.cs.color), bg = effBg(t.el); if (!fg) continue;
    var same = Math.abs(fg.r - bg.r) < 6 && Math.abs(fg.g - bg.g) < 6 && Math.abs(fg.b - bg.b) < 6;
    var l1 = lum(fg), l2 = lum(bg), ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    if (same || ratio < 1.5) out.invisible.push({ txt: t.el.textContent.trim().slice(0, 40), sel: t.el.className && String(t.el.className).slice(0, 60), color: t.cs.color, bg: 'rgb(' + bg.r + ',' + bg.g + ',' + bg.b + ')', ratio: +ratio.toFixed(2), x: Math.round(t.r.left), y: Math.round(t.r.top), arm: (t.el.getAttribute && t.el.getAttribute('data-vv-arm')) || '' });
  }

  // ── B 面・被遮挡（按可点主人判）
  var ownerOf = function (node) { var n = node; while (n && n !== document.documentElement) { if (n.matches && n.matches(CLICK)) return n; n = n.parentElement; } return null; };
  var inert = function (el) { var n = el; while (n && n !== document.documentElement) { if (getComputedStyle(n).pointerEvents === 'none') return n; n = n.parentElement; } return null; };
  var openModals = Array.prototype.slice.call(document.querySelectorAll(MODAL)).filter(shown);
  // 被滚动祖先折在折叠线外的元素压根不在屏幕上，⛔ 算「被遮挡」（occ 探针实测 .vv-welcome sh=680/ch=415）。
  var inFold = function (el, r) {
    var n = el.parentElement;
    while (n && n !== document.body) {
      var cs = getComputedStyle(n);
      if (/auto|scroll|hidden/.test(cs.overflowY + ' ' + cs.overflowX)) {
        var b = n.getBoundingClientRect();
        if (r.bottom < b.top - 2 || r.top > b.bottom + 2 || r.right < b.left - 2 || r.left > b.right + 2) return true;
        if (n.scrollHeight > n.clientHeight + 2 || n.scrollWidth > n.clientWidth + 2) return r.right > b.right - 1 || r.bottom > b.bottom - 1;
      }
      n = n.parentElement;
    }
    return false;
  };
  function judge(el, hit) {
    if (hit === el || el.contains(hit)) return 'desc';                        // 落在自己身上＝这一发 bubbles 得到 el
    var pt = ownerOf(hit);
    if (pt && pt !== el && pt.contains(el)) return 'owner';                   // 主人是 el 的祖先可点件＝同一颗主人接管
    var hm = hit.closest ? hit.closest(MODAL) : null;
    if (hm && !hm.contains(el)) return 'byDesign';                             // 机制一：命中者自己站在模态层里
    if (inert(el) && openModals.some(function (m) { return !m.contains(el); })) return 'byDesign'; // 机制二：模态把整窗置灰
    return 'covered';
  }
  var byDesign = 0;
  document.querySelectorAll(CLICK).forEach(function (el) {
    var cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') return;
    var r = el.getBoundingClientRect(); if (r.width < 10 || r.height < 10) return;
    out.counts.total++;
    if (inFold(el, r)) { out.counts.fold++; return; }
    var x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2);
    if (x < 0 || y < 0 || x > innerWidth - 1 || y > innerHeight - 1) { out.counts.off++; return; }
    var hit = document.elementFromPoint(x, y);
    if (!hit) { out.counts.noHit++; return; }
    var cls = judge(el, hit);
    if (cls === 'covered') out.covered.push({ txt: nameOf(el), at: x + ',' + y, by: tagOf(hit), anc: hit.contains(el), arm: el.getAttribute('data-vv-arm') || '' });
    else if (cls === 'byDesign') byDesign++;
    else if (cls === 'owner') out.counts.owner++;
    else { out.counts.desc++; if (hit === el) out.counts.self++; }
  });
  out.counts.byDesign = byDesign;
  out.byDesign = byDesign;

  // ── C 面・截半/横向溢出
  // R624（UX4 幕证）：ellipsis 截断＝有意的设计截尾（⛔ 冒充「隐形文字」——那归 invisible/covered 面管），
  // 与 B 面 inFold 的 hidden 豁免对称化：祖先 overflowX:hidden 且 text-overflow:ellipsis ⇒ 放行。
  // ⛔ 裸 hidden clip（无 ellipsis）仍报——那种是内容被无声切掉（状态栏右簇溢出案的真形）。
  var se = document.scrollingElement || document.documentElement;
  if (se.scrollWidth > se.clientWidth + 2) out.overflow.push({ kind: '整页横向溢出', sw: se.scrollWidth, cw: se.clientWidth, arm: '' });
  texts.forEach(function (o) {
    var r = o.r;
    if (r.right > innerWidth + 1) { var n = o.el.parentElement, scroll = false; while (n) { var c = getComputedStyle(n); if (/auto|scroll/.test(c.overflowX + ' ' + c.overflow)) { scroll = true; break; } if (c.textOverflow.indexOf('ellipsis') >= 0 && /hidden|clip/.test(c.overflowX + ' ' + c.overflow)) { scroll = true; break; } n = n.parentElement; } if (!scroll) out.overflow.push({ txt: o.el.textContent.trim().slice(0, 34), right: Math.round(r.right), vw: innerWidth, sel: String(o.el.className || '').slice(0, 50), arm: (o.el.getAttribute && o.el.getAttribute('data-vv-arm')) || '' }); }
  });
  out.folded = out.counts.fold;
  return out;
};
module.exports.CLICK = CLICK;
module.exports.MODAL = MODAL;
module.exports.OPTS = { click: CLICK, modal: MODAL };
