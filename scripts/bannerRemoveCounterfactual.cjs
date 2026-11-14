#!/usr/bin/env node
/**
 * R479 · 真机反事实自证：构建遮罩成功路径 remove 是真证人（可复现，⛔ 靠源码推理猜）。
 *
 * 前置：真壳 app.html 已编译出电路（有 [title*=重新读取并编译] 按钮）+ CDP 9222。
 * 做法：**不改产品源码**，仅在运行时把 Element.prototype.remove 对
 * `[data-vv-build-banner]` 打桩成 no-op，再真点「重新编译」触发构建。
 * 若横幅残留 ⇒ 证明 R478 修的那行 `buildBanner.remove()` 是关键证人；
 * 屏蔽了多少次调用＝成功路径/catch/cleanup 三处 remove 都在生效。
 * 用完立即恢复原型并清掉实验残留（⛔ 给下一棒留脏现场），见 stdout 的 restored 字段。
 *
 * 用法：node scripts/bannerRemoveCounterfactual.cjs [--cdp http://127.0.0.1:9222]
 * 产物：.tmpbuild/r479-counterfactual.json
 */
'use strict';
const fs=require('fs'); const {chromium}=require('playwright-core');
(async()=>{
 const out={at:new Date().toISOString()};
 try{
  const b=await chromium.connectOverCDP((process.argv.find(a=>/^https?:\/\//.test(a))||'http://127.0.0.1:9222'));
  const main=b.contexts()[0].pages().find(p=>/app\.html/.test(p.url()));
  // ① 打桩：把 buildBanner 的 remove 屏蔽（仅运行时，不改产品源码，用完恢复）
  await main.evaluate(()=>{
   const w=window; w.__cf={orig:Element.prototype.remove, calls:0};
   Element.prototype.remove=function(){
    if(this?.hasAttribute?.('data-vv-build-banner')){ w.__cf.calls++; return; }  // 屏蔽这一颗
    return w.__cf.orig.call(this);
   };
  });
  // ② 真点「重新编译」触发构建
  const btn=main.locator('button[title*="重新读取并编译"], button[title*="重新编译"]').first();
  out.btnCount=await btn.count();
  if(out.btnCount===0){ out.skipped='无重新编译按钮'; }
  else{
   await btn.click({timeout:10000});
   await new Promise(r=>setTimeout(r,6000));  // 等构建 + 本该摘除的那一拍过去
   out.blocked=await main.evaluate(()=>({
     banners:document.querySelectorAll('[data-vv-build-banner]').length,
     texts:[...document.querySelectorAll('[data-vv-build-banner]')].map(e=>(e.textContent||'').slice(0,50)),
     removeBlockedCalls:window.__cf.calls,
     djs:typeof window.__djsDebug==='object',
     cells:(()=>{try{return window.__djsDebug?.cells?.()?.length??null}catch{return null}})(),
   }));
  }
  // ③ 恢复原型 + 手动清掉这颗实验残留（把页面还原，⛔ 给下一棒留脏现场）
  out.restored=await main.evaluate(()=>{
   Element.prototype.remove=window.__cf.orig;
   const n=document.querySelectorAll('[data-vv-build-banner]').length;
   document.querySelectorAll('[data-vv-build-banner]').forEach(e=>e.remove());
   return {protoRestored:Element.prototype.remove===window.__cf.orig, cleaned:n,
     bannersAfter:document.querySelectorAll('[data-vv-build-banner]').length};
  });
  out.verdict=(()=>{
   if(out.blocked && out.blocked.removeBlockedCalls>0 && out.blocked.banners>0)
     return 'PASS 反事实：屏蔽成功路径 remove 后横幅残留 ⇒ R478 那行 remove 是真证人（修复前正是这个 bug）';
   if(out.blocked && out.blocked.removeBlockedCalls===0)
     return 'INCONCLUSIVE：本次构建没走到成功路径（可能没触发），⛔ 当通过';
   return 'FAIL/INCONCLUSIVE';
  })();
 }catch(e){out.error=String((e&&e.stack)||e).slice(0,500);}
 fs.writeFileSync('.tmpbuild/r479-counterfactual.json',JSON.stringify(out,null,2)+'\n');
 console.log(JSON.stringify(out,null,2));
 process.exit(0);
})();
