// Load after the app and before groups.js. Member IDs also own IndexedDB files.
(() => {
  'use strict';
  const today = () => {
    const d = new Date();
    return [d.getFullYear(), d.getMonth()+1, d.getDate()].map(n => String(n).padStart(2,'0')).join('-');
  };
  function memberAge(m) {
    const birth = m?.birthDate, now = today();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birth) || birth > now || birth < '0001-01-01') return null;
    const d = new Date(birth+'T00:00:00Z');
    if (!Number.isFinite(+d) || d.toISOString().slice(0,10) !== birth) return null;
    return Number(now.slice(0,4))-Number(birth.slice(0,4))-(now.slice(5)<birth.slice(5) ? 1 : 0);
  }
  const mine = () => (!window.groupActor || window.groupActor()==='me') && s.members.me?.kind==='self' && !s.members.me.locked;
  const known = id => Object.hasOwn(s.members,id);
  const managed = m => m && !m.locked && ['proxy','private'].includes(m.kind);
  const editable = id => mine() && known(id) && (id==='me' || managed(s.members[id]));
  const groups = () => s.groups ?? [];
  const groupNames = id => groups().filter(g=>g.members.includes(id)).map(g=>esc(g.name)).join('、') || '未加入群组';
  const owner = id => groups().some(g=>g.owner===id);
  const viewers = m => Array.isArray(m.healthViewers) ? m.healthViewers : [];
  const duplicate = (name,id) => Object.entries(s.members).some(([k,m])=>k!==id && m.name===name);
  const btn = (act,id,text,cls='',viewer='') => `<button type="button" class="${cls}" data-ma="${act}" data-mid="${esc(id)}" data-viewer="${esc(viewer)}">${text}</button>`;
  const icons = ['🌱','🌻','🍀','🐱','🐶','👩','👨','👵','👴'];
  const photo = a => typeof a==='string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(a);
  function memberAvatar(m) {
    const a=mine() && !m.locked ? m.avatar : '';
    return `<span class="avatar" style="flex:none;overflow:hidden">${photo(a)?`<img width="40" height="40" alt="" src="${a}">`:esc(icons.includes(a)?a:Array.from(m.name)[0])}</span>`;
  }
  function memberProfile(id) {
    if (!editable(id)) return '';
    const m=s.members[id], age=memberAge(m);
    return `<section><div class="rec-row">${memberAvatar(m)}<strong>${esc(m.name)} · 个人资料</strong>${btn('edit',id,'编辑资料')}</div>
      <div>姓名：${esc(m.realName||'未填写')} · ${esc(m.gender||'性别未填写')}</div>
      <div>生日：${age===null?'未填写':`${esc(m.birthDate)} · ${age} 岁`}</div>
      <div>所属群组：${groupNames(id)}</div><div>备注：${esc(m.note||'未填写')}</div></section>`;
  }
  const measures = [['height','身高 cm',300],['weight','体重 kg',700],['waist','腰围 cm',400]];
  function editor(id) {
    const m=id?s.members[id]:{}, field=(key,label,attrs='')=>`<label>${label}<input name="${key}" value="${esc(m[key])}" ${attrs}></label>`;
    const options=(items,value)=>items.map(([v,label])=>`<option value="${v}"${v===value?' selected':''}>${label}</option>`).join('');
    return `<details data-editor="${esc(id)}"><summary>${id?'编辑资料':'＋ 新增成员'}</summary>
      <form data-member-form="profile" data-mid="${esc(id)}">
      ${id?'':'<p class="small">家人无需注册。由我管理，仅保存在本机，默认不共享。</p>'}
      ${field('name','称呼','required maxlength="12" placeholder="如：外婆"')}
      <label>头像<select name="avatar">${options([...(photo(m.avatar)?[['keep','保留当前照片']]:[]),['','称呼首字'],...icons.map(i=>[i,i])],m.avatar)}</select></label>
      <label>或选择本机照片<input type="file" name="picture" accept="image/jpeg,image/png,image/webp"></label>
      ${field('realName','姓名','maxlength="32"')}
      <label>性别<select name="gender">${options([['','未填写'],['男','男'],['女','女']],m.gender)}</select></label>
      ${field('birthDate','生日',`type="date" min="0001-01-01" max="${today()}"`)}
      <div class="memberMeasures">${measures.map(([k,label,max])=>field(k,label,`type="number" step="0.1" inputmode="decimal" min="0.1" max="${max}"`)).join('')}</div>
      ${field('note','备注','maxlength="50" placeholder="最多 50 字"')}
      ${id?`<p class="small">所属群组：${groupNames(id)}。请先保存修改，再${btn('groups',id,'管理群组')}。</p>`:'<label><input name="consent" type="checkbox" required> 已征得本人同意，允许我代记和管理资料</label>'}
      <div class="row">${btn('cancel',id,'取消','grow')}<button class="main grow">${id?'保存资料':'确认新增'}</button></div></form></details>`;
  }
  function permissions(id,m) {
    const tasks=s.tasks.filter(t=>t.who===id), done=tasks.filter(t=>t.done).length;
    const count=`待完成 ${tasks.length-done} 项 · 已完成 ${done} 项`;
    const choices=Object.entries(s.members).filter(([k,p])=>k!==id && k!=='me' && !p.locked);
    const form=(action,label,description,consent)=>`<details><summary>${label}</summary><form data-member-form="${action}" data-mid="${esc(id)}"><p class="small">${description}</p>${consent?`<label><input type="checkbox" name="consent" required> ${consent}</label>`:''}<div class="row">${btn('cancel',id,'取消','grow')}<button class="main grow">确认${label}</button></div></form></details>`;
    return `<details><summary>授权管理 · 健康概览与待办</summary>
      <p class="small">本人和代管人可查看档案。向其他成员授权后，对方可在共同群组中查看年龄、身高、体重、BMI、最近检查日期、异常指标及复查日期，不含对话、备注或原件。离群不会撤销授权。仅在本机模拟。</p>
      ${choices.map(([k,p])=>`<div class="row"><span class="grow">${esc(p.name)}</span>${viewers(m).includes(k)?btn('ungrant',id,'撤销授权','danger',k):btn('grant',id,'授权查看','',k)}</div>`).join('') || '<p>暂无其他成员</p>'}
      <p class="small">家人小安（模拟）仅可查看待办统计：${m.shared?count:'尚未授权'}。不包含健康概览。</p>
      ${m.shared?form('revoke','撤销共享','撤销后对方不能再查看统计。'):form('share','共享待办统计',count,'已获本人同意共享上述统计')}
      </details>`;
  }
  function recycleBin() {
    const entries=Object.entries(s.trash??{}).filter(([id,item])=>id!=='me' && !known(id) && managed(item?.member) && !owner(id));
    return `<section><details id="memberBin"><summary>回收站 · ${entries.length}</summary>
      <p class="small">恢复档案和待办，保留原附件。群组和授权需重新设置。</p>
      ${entries.map(([id,item])=>`<div class="row"><span class="grow">${esc(item.member.name)}<small style="display:block">${esc(item.deletedAt?.slice(0,10))}</small></span>${item.purging?'删除未完成':btn('restore',id,'恢复')}${btn('purge',id,item.purging?'继续永久删除':'永久删除','danger')}</div>`).join('')||'回收站为空'}</details></section>`;
  }
  function familyPage() {
    if (!mine()) return `${careStyle()}<div class="care"><section>当前为模拟身份，请切换回本人管理家庭成员。</section></div>`;
    const id=s.who, m=s.members[id];
    const people=Object.entries(s.members).map(([k,p])=>`<div class="memberEntry"><button type="button" class="row person" data-ma="pick" data-mid="${esc(k)}">${memberAvatar(p)}<span class="grow">${esc(p.name)}<span class="small" style="display:block">${!editable(k)?'无访问权':k==='me'?'本人':p.kind==='proxy'?'由我管理 · 已授权':'由我管理'}</span></span><span class="flag">${k===id?'当前':'切换 ›'}</span></button>${editable(k)?healthCard(k):''}</div>`).join('');
    return `${careStyle()}<style>.care.members select{display:block;width:100%;padding:10px;font:inherit;color:var(--text);border-radius:12px;border:1px solid var(--line);background:var(--card)}.members details{margin-top:10px}.members .memberEntry{padding-bottom:8px;border-bottom:1px solid var(--line)}.memberMeasures{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;font-size:13px}</style>
      <div class="care members"><section><b>家庭成员</b>${editor('')}${people}</section>
      <section id="memberCurrent"><b>${esc(m.name)} · 成员管理</b>${editable(id)?`
      <p class="small">所属群组：${groupNames(id)}</p>${editor(id)}${permissions(id,m)}
      ${id==='me'?'':`<details><summary>代记管理</summary><form data-member-form="claim" data-mid="${esc(id)}"><p class="small">模拟本人认领后撤销共享，原代记人将无法访问档案、资料和对话。不可单独撤回。</p><label><input name="consent" type="checkbox" required> 本人已核对档案并同意认领</label><div class="row">${btn('cancel',id,'取消')}<button class="danger">确认移交</button></div></form></details>
      <p>${owner(id)?'请先转让群主或解散所属群组，再删除成员。':btn('trash',id,'删除成员 · 移入回收站','danger')}</p>`}`:'<p>已移交本人，原代记人无权访问。</p>'}</section>${recycleBin()}</div>`;
  }

  // Persist first: a quota error must not leave the UI ahead of localStorage.
  function commit(next,message) {
    try {
      if (saveDisabled) throw Error();
      localStorage.setItem(stateKey,JSON.stringify(next));
    } catch { toast('未保存，请检查本机存储权限和剩余空间'); return false; }
    Object.assign(s,next); render(false); toast(message); return true;
  }
  function disconnect(next,id) {
    for (const [k,p] of Object.entries(next.members)) p.healthViewers=k===id?[]:viewers(p).filter(v=>v!==id);
    next.members[id].shared=false;
  }
  async function thumbnail(file) {
    if (!['image/jpeg','image/webp','image/png'].includes(file.type) || file.size>16*1024*1024) throw Error();
    const img=new Image(), url=URL.createObjectURL(file);
    try {
      img.src=url; await img.decode();
      const w=img.naturalWidth,h=img.naturalHeight,edge=Math.min(w,h);
      if (!edge) throw Error();
      const canvas=document.createElement('canvas');canvas.width=canvas.height=96;
      const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,96,96);
      ctx.drawImage(img,(w-edge)/2,(h-edge)/2,edge,edge,0,0,96,96);
      const result=canvas.toDataURL('image/jpeg',.78);
      if (!photo(result)) throw Error();
      return result;
    } finally {URL.revokeObjectURL(url);}
  }
  const clone = () => JSON.parse(JSON.stringify(s));
  const active = (node,id) => node.isConnected && mine() && s.page==='family' && (!id || (s.who===id && editable(id)));
  appRoot.addEventListener('submit',async e=>{
    const form=e.target, action=form.dataset.memberForm;
    if (!action) return;
    e.preventDefault();
    const id=form.dataset.mid, f=form.elements;
    if (!active(form,id) || form.hasAttribute('data-update-block') || !form.reportValidity()) return;
    if (action==='profile') {
      if (!id && !f.consent.checked) return toast('请确认已获得本人同意');
      const data={name:f.name.value.trim(),realName:f.realName.value.trim(),gender:f.gender.value,birthDate:f.birthDate.value,note:f.note.value.trim(),avatar:f.avatar.value};
      if (!data.name || data.name.length>12 || duplicate(data.name,id)) return toast('请填写不重复的称呼，最多 12 字');
      if (data.birthDate && memberAge(data)===null) return toast('请检查生日');
      if (data.note.length>50 || data.realName.length>32 || !['','男','女'].includes(data.gender)) return toast('请检查姓名、性别和备注');
      for (const [k,label,max] of measures) {
        data[k]=f[k].value===''?null:Number(f[k].value);
        if (data[k]!==null && (!(data[k]>=.1 && data[k]<=max) || !Number.isInteger(data[k]*10))) return toast(`请检查${label}`);
      }
      if (data.avatar==='keep') data.avatar=s.members[id]?.avatar;
      const file=f.picture.files[0];
      if (file) {
        form.setAttribute('data-update-block','');
        try {data.avatar=await thumbnail(file);}
        catch {return toast('头像读取失败，请选择 16 MB 以内的 JPG、PNG 或 WebP 图片');}
        finally {form.removeAttribute('data-update-block');}
        if (!active(form,id) || f.picture.files[0]!==file || (!id && !f.consent.checked) || duplicate(data.name,id)) return;
      }
      const key=id || 'p'+crypto.getRandomValues(new Uint32Array(4)).join('-');
      if (!id && (known(key)||Object.hasOwn(s.trash??{},key))) return toast('请重新新增成员');
      const next=clone(); next.who=key;
      next.members[key]={...(id?next.members[id]:makeMember(data.name,'private')),...data};
      commit(next,id?'资料已同步至个人档案':'已新增成员，默认不共享');
      return;
    }
    if (!id || (action!=='revoke' && !f.consent?.checked)) return;
    const next=clone(), m=next.members[id];
    if (action==='claim' && managed(m) && id!=='me') {
      if(owner(id))return toast('请先转让群主或解散群组');
      disconnect(next,id);m.locked=true;commit(next,'已模拟移交，代记访问已关闭');
    } else if (['share','revoke'].includes(action)) {
      m.shared=action==='share';commit(next,m.shared?'已授权共享待办统计':'已撤销共享');
    }
  });

  // Keep the original file owner ID while archived. Persist a non-restorable
  // tombstone before purging files so interrupted deletes can be retried safely.
  let busy=false;
  async function recycle(node,action,id) {
    const moving=action==='trash', item=s.trash?.[id], m=moving?s.members[id]:item?.member;
    const valid=()=>mine() && id && id!=='me' && managed(m) && !owner(id) && (moving?
      active(node,id) && s.members[id]===m && !Object.hasOwn(s.trash??{},id):
      node.isConnected && s.page==='family' && !known(id) && s.trash?.[id]===item &&
      !groups().some(g=>g.members.includes(id)||g.admins.includes(id)) &&
      Array.isArray(item.tasks) && item.tasks.every(t=>t.who===id) && (!item.purging || action==='purge'));
    if (busy || !valid()) return;
    if (action==='restore' && duplicate(m.name)) return toast('已有相同称呼，请先修改现有成员称呼');
    const prompt=moving?'移入回收站？将退出全部群组并撤销双向授权，档案、待办及附件可恢复。':action==='restore'?'恢复档案、待办和附件？不会恢复群组和授权。':'永久删除档案、对话、待办和全部附件？此操作无法撤销。';
    if (!confirm(`「${m.name}」${prompt}`) || !valid()) return;
    busy=true;appRoot.setAttribute('data-update-block','');
    try {
      const raw=localStorage.getItem(stateKey);
      const fresh=()=>valid() && localStorage.getItem(stateKey)===raw;
      const rows=await libStore.list(id,fresh);
      if (!fresh() || rows.some(r=>r.owner!==id)) return toast('成员或附件已变化，请刷新后重试');
      const files=rows.map(r=>r.id).sort(), next=clone();next.trash??={};
      if (moving) {
        disconnect(next,id);
        for (const g of next.groups??[]) {
          g.members=g.members.filter(k=>k!==id);g.admins=g.admins.filter(k=>k!==id);
        }
        next.trash[id]={member:next.members[id],tasks:next.tasks.filter(t=>t.who===id),files,deletedAt:new Date().toISOString()};
        next.tasks=next.tasks.filter(t=>t.who!==id);delete next.members[id];next.who='me';
        commit(next,'已移入回收站');
      } else if (action==='restore') {
        if (JSON.stringify(files)!==JSON.stringify(item.files)) return toast('附件与回收时不一致，已停止恢复');
        next.members[id]=next.trash[id].member;disconnect(next,id);next.tasks.push(...item.tasks);
        delete next.trash[id];next.who=id;commit(next,'已恢复成员，群组及授权需重新设置');
      } else {
        next.trash[id].purging=true;
        if (!commit(next,'正在删除附件…')) return;
        const stamp=JSON.stringify(next);
        const pending=()=>mine() && !known(id) && !owner(id) && managed(s.trash?.[id]?.member) && s.trash[id].purging && localStorage.getItem(stateKey)===stamp;
        try {await libStore.removeAll(id,pending);}
        catch (error) {
          // A rejected IDB transaction did not delete any files. Roll back
          // this attempt only; retries may follow an earlier committed purge.
          if (!item.purging && pending()) {
            const rollback=clone();delete rollback.trash[id].purging;
            commit(rollback,'附件删除失败，档案仍在回收站');return;
          }
          throw error;
        }
        if (!pending() || (await libStore.list(id,pending)).length || !pending()) return toast('删除未完成，请在回收站继续永久删除');
        const finalState=clone();delete finalState.trash[id];commit(finalState,'已永久删除成员及附件');
      }
    } catch {toast('无法完成附件核对或删除，请在回收站或成员页重试');}
    finally {busy=false;appRoot.removeAttribute('data-update-block');}
  }
  appRoot.addEventListener('click',e=>{
    const node=e.target.closest('button[data-ma]');
    if (!node?.isConnected || !mine()) return;
    const {ma:action,mid:id,viewer}=node.dataset;
    if (action==='edit' && editable(id) && s.who===id) {
      go('family');const panel=document.querySelector('#memberCurrent [data-editor]');
      if (panel) {panel.open=true;panel.scrollIntoView({block:'start'});}return;
    }
    if (s.page!=='family') return;
    if (action==='cancel') {node.form.reset();node.closest('details').open=false;return;}
    if (action==='pick' && known(id)) {pick(id);document.getElementById('memberCurrent')?.scrollIntoView();return;}
    if (['trash','restore','purge'].includes(action)) return recycle(node,action,id);
    if (!active(node,id)) return;
    if (action==='groups') return window.manageGroups(id);
    if (!['grant','ungrant'].includes(action) || !known(viewer) || viewer===id || s.members[viewer].locked) return;
    const grant=action==='grant', target=s.members[viewer].name;
    if (!confirm(grant?`已获得「${s.members[id].name}」本人同意，授权「${target}」在共同群组查看年龄和健康指标摘要，直至撤销？`:`撤销「${target}」的健康概览查看权限？`) || !active(node,id)) return;
    const next=clone(), ids=new Set(viewers(next.members[id]));
    if (grant) ids.add(viewer);else ids.delete(viewer);
    next.members[id].healthViewers=[...ids];commit(next,grant?'已授权查看健康概览':'已撤销健康概览授权');
  });
  Object.assign(window,{memberAge,memberAvatar,memberProfile});
  pages.family=familyPage;
})();
