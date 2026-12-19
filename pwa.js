let availability = '准备离线资源…';
let pendingWorker;
function phoneTips(){
  return `<details id="tips"><summary>仅用模拟数据 · 本机未加密 · <span id="availability">${availability}</span></summary>
    <p>请勿输入或导入真实健康资料。记录与文件仅存本机，不上传。能使用此设备或同源网站的人可能读取数据。清除网站数据会丢失记录和文件。Safari 与主屏幕应用的存储可能分开。</p>
    <p>助手、共享与提醒均为模拟，不发系统通知。仅导入可信的虚构 PDF、JPG、PNG 或 WebP，单个文件不超过 20 MB。</p>
    <p>在 iPhone 的 Safari 打开 HTTPS 网址，轻点「分享」→「添加到主屏幕」。若出现「作为网页 App 打开」，请开启它。</p>
    <p>首次从主屏幕启动请联网，等待「离线就绪」。系统清理网站数据后需重新联网。</p>
    <button id="applyUpdate" onclick="applyUpdate()" ${pendingWorker?'':'hidden'}>更新并重启体验版</button></details>`;
}
function statusText(text){
  availability=text;
  const el=document.getElementById('availability');
  if(el)el.textContent=text;
}
function applyUpdate(){
  if(!pendingWorker || !confirm('更新将重新加载页面，请先保存修改并等待导入结束。现在更新？'))return;
  navigator.serviceWorker.addEventListener('controllerchange',()=>location.reload(),{once:true});
  pendingWorker.postMessage('APPLY_UPDATE');
}
window.addEventListener('load',async()=>{
  if(!window.isSecureContext || !('serviceWorker' in navigator) || location.protocol==='file:'){
    statusText('离线需安全网址');return;
  }
  try{
    const sw=navigator.serviceWorker;
    const reg=await sw.register('./sw.js',{scope:'./',updateViaCache:'none'});
    function check(){
      pendingWorker=reg.waiting && reg.active ? reg.waiting : null;
      document.getElementById('applyUpdate').hidden=!pendingWorker;
      if(pendingWorker)statusText('有新版本');
      else if(reg.active?.state==='activated')statusText('离线就绪');
      else if(!reg.installing && !reg.waiting && !reg.active)statusText('离线未就绪');
    }
    function watch(){reg.installing?.addEventListener('statechange',check);check()}
    reg.addEventListener('updatefound',watch);
    sw.addEventListener('controllerchange',check);
    sw.ready.then(check);
    watch();
    document.addEventListener('visibilitychange',()=>{
      if(!document.hidden){check();reg.update().catch(()=>{});}
    });
  }catch{statusText('离线不可用')}
});
