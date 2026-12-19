// 只有本窗口明确确认、且仍无编辑时，才在更新完成后重载。
let availability = '准备离线资源…';
let pwaRegistration, pendingWorker, pwaTimer, pwaChecking = false, pwaRefresh = false;
const pwaWatched = new WeakSet();
function pwaControls(){
  const ready = pendingWorker || pwaRefresh;
  return `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:13px;border-radius:12px;padding:3px 12px;${ready?'background:var(--accent);color:white;font-weight:600':'background:var(--soft);color:var(--accent)'}">
    <span role="status">${ready?'发现新版本 · ':''}${availability}</span>
    <button type="button" style="min-height:44px;font-weight:700;${ready?'color:var(--accent);background:var(--card);border-radius:10px;padding:0 12px':''}" ${pwaTimer||pwaChecking?'disabled':''} ${ready?'id="applyUpdate" onclick="applyUpdate()"':'id="checkUpdate" onclick="checkUpdate()"'}>${pwaTimer?'更新中…':ready?(pwaRefresh?'刷新使用':'立即更新'):availability.includes('失败')?'重新检查':'检查更新'}</button>
  </div>`;
}
function phoneTips(){
  return `<div id="pwaControls" style="margin:6px 16px 0">${pwaControls()}</div>
    <details id="tips"><summary>仅用模拟数据 · 本机未加密 · 查看说明</summary>
    <p>请勿输入或导入真实健康资料。记录与文件仅存本机，不上传。能使用此设备或同源网站的人可能读取数据。清除网站数据会丢失记录和文件。Safari 与主屏幕应用的存储可能分开。</p>
    <p>助手、共享与提醒均为模拟，不发系统通知。仅导入可信的虚构 PDF、JPG、PNG 或 WebP，单个文件不超过 20 MB。</p>
    <p>在 iPhone 的 Safari 打开 HTTPS 网址，轻点「分享」→「添加到主屏幕」。若出现「作为网页 App 打开」，请开启它。</p>
    <p>首次从主屏幕启动请联网，等待「离线就绪」。系统清理网站数据后需重新联网。更新前请先保存修改，无需清除数据。</p></details>`;
}
function pwaStatus(text){
  availability = text;
  const el = document.getElementById('pwaControls');
  if(el) el.innerHTML = pwaControls();
}
function pwaEditing(){
  if(document.querySelector('dialog[open], [data-lib-busy], [data-draft] .lib-page, #care-draft form, [aria-busy="true"], [data-update-block]')) return true;
  return Array.from(document.querySelectorAll('input, textarea, form select')).some(field => {
    if(field.type === 'search' || field.type === 'hidden') return false;
    if(field.type === 'checkbox' || field.type === 'radio') return field.checked !== field.defaultChecked;
    if(field.options) {
      const selected = Array.from(field.options).findIndex(opt => opt.defaultSelected);
      return field.selectedIndex !== Math.max(0,selected);
    }
    return field.value !== field.defaultValue;
  });
}
function applyUpdate(){
  if(pwaTimer || (!pendingWorker && !pwaRefresh)) return;
  if(pwaEditing()) return alert('还有编辑或导入未完成。请先保存或取消修改，等待文件处理完成后再更新。');
  if(!confirm('将重新加载页面，保留已保存的本机数据。请确认已保存所有编辑，且头像、资料和记录均已处理完毕。现在更新？')) return;
  if(pwaRefresh) return location.reload();
  function failed(){
    clearTimeout(pwaTimer); pwaTimer = null;
    pendingWorker = pwaRegistration.waiting;
    pwaStatus('更新失败，请重试');
  }
  pwaTimer = setTimeout(failed,15000);
  pwaStatus('正在切换版本…');
  try { pendingWorker.postMessage('APPLY_UPDATE'); } catch { failed(); }
}
function pwaSync(){
  const reg = pwaRegistration;
  if(!reg || pwaTimer) return;
  pendingWorker = reg.active && reg.waiting?.state === 'installed' ? reg.waiting : null;
  if(pwaRefresh) return pwaStatus('保存后刷新');
  if(pendingWorker) return pwaStatus('请先保存修改');
  if(reg.installing || reg.waiting || reg.active?.state === 'activating') return pwaStatus('正在准备离线资源…');
  pwaStatus(reg.active?.state === 'activated' ? '离线就绪 · 已是最新版' : '离线准备失败');
}
function pwaWatch(){
  const reg = pwaRegistration;
  for(const worker of [reg.installing,reg.waiting,reg.active]){
    if(!worker || pwaWatched.has(worker)) continue;
    pwaWatched.add(worker);
    worker.addEventListener('statechange',()=>{
      if(worker.state === 'redundant' && !reg.installing && !reg.waiting && !pwaTimer && !pwaRefresh){
        pendingWorker = null;
        pwaStatus('更新失败，请联网重试');
      } else pwaSync();
    });
  }
  pwaSync();
}
async function checkUpdate(){
  if(pwaChecking || pwaTimer) return;
  if(!window.isSecureContext || !('serviceWorker' in navigator) || location.protocol==='file:') return pwaStatus('离线与更新需安全网址');
  pwaChecking = true;
  pwaStatus('正在检查更新…');
  try {
    const sw = navigator.serviceWorker;
    if(!pwaRegistration || !(pwaRegistration.active || pwaRegistration.installing || pwaRegistration.waiting)){
      pwaRegistration = await sw.register('./sw.js',{scope:'./',updateViaCache:'none'});
      pwaRegistration.addEventListener('updatefound',pwaWatch);
    }
    pwaWatch();
    if(!pwaRegistration.installing && !pwaRegistration.waiting) await pwaRegistration.update();
    pwaChecking = false;
    pwaWatch();
  } catch {
    pwaChecking = false;
    if(pendingWorker || pwaRefresh) pwaSync();
    else pwaStatus('检查失败，请联网重试');
  }
}
window.addEventListener('load',()=>{
  const sw = navigator.serviceWorker;
  let controlled = !!sw?.controller;
  sw?.addEventListener('controllerchange',()=>{
    const requested = !!pwaTimer;
    clearTimeout(pwaTimer); pwaTimer = null;
    if(requested && !pwaEditing()) return location.reload();
    if(controlled || requested) pwaRefresh = true;
    controlled = !!sw.controller;
    pwaSync();
  });
  document.addEventListener('visibilitychange',()=>{ if(!document.hidden) checkUpdate(); });
  window.addEventListener('online',checkUpdate);
  checkUpdate();
});
