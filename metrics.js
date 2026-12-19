// Classic script. Only demo() calls metricDemo; existing profiles are read lazily.
(() => {
  'use strict';
  const categories = {
    血脂: {tg:['甘油三酯','mmol/L'],tc:['总胆固醇','mmol/L'],ldl:['低密度脂蛋白胆固醇 LDL-C','mmol/L'],hdl:['高密度脂蛋白胆固醇 HDL-C','mmol/L']},
    血压: {sbp:['收缩压','mmHg'],dbp:['舒张压','mmHg'],pulse:['脉搏','次/分']},
    血糖: {fast:['空腹血糖','mmol/L'],post:['餐后 2 小时血糖','mmol/L'],random:['随机血糖','mmol/L'],a1c:['糖化血红蛋白','%']},
    肝功能: {alt:['谷丙转氨酶 ALT','U/L'],ast:['谷草转氨酶 AST','U/L'],ggt:['谷氨酰转肽酶 GGT','U/L'],alb:['白蛋白','g/L'],tbil:['总胆红素','μmol/L']},
    肾功能: {cr:['肌酐','μmol/L'],ua:['尿酸','μmol/L'],urea:['尿素','mmol/L'],egfr:['估算肾小球滤过率','mL/min/1.73m²']},
    血常规: {wbc:['白细胞','×10⁹/L'],rbc:['红细胞','×10¹²/L'],hb:['血红蛋白','g/L'],plt:['血小板','×10⁹/L'],neut:['中性粒细胞百分比','%']},
    影像文字: {ct:['CT 结论',''],us:['超声结论',''],mr:['磁共振结论',''],xray:['X 线结论','']}
  };
  const types = Object.assign({},...Object.values(categories));
  const marks = {auto:'按报告上下限',high:'偏高 ↑',low:'偏低 ↓',flag:'异常（未注明方向）',none:'报告未标异常'};
  const today = () => {
    const d = new Date();
    return [d.getFullYear(),d.getMonth()+1,d.getDate()].map(n=>String(n).padStart(2,'0')).join('-');
  };
  window.metricDemo = () => [{key:'tg',value:'5.0',unit:'mmol/L',lo:'',hi:'1.70',date:'2026-12-15',mark:'auto',confirmed:true,sample:true}];
  const allowed = id => !!(Object.hasOwn(s.members,id) && s.members[id] && !s.members[id].locked && window.canViewHealth?.(id));
  const editable = m => m && m===cur() && allowed(s.who) && window.groupActor?.()==='me' && (s.who==='me'||['private','proxy'].includes(m.kind));
  const entries = m => m.metrics ?? [];
  const newest = (a,b) => b.date.localeCompare(a.date);
  const abnormal = status => ['high','low','flag'].includes(status);
  function compare(r) {
    if (r.hi!=='' && Number(r.value)>Number(r.hi)) return 'high';
    if (r.lo!=='' && Number(r.value)<Number(r.lo)) return 'low';
    return r.lo!=='' || r.hi!=='' ? 'within' : 'unknown';
  }
  const status = r => r.mark==='auto' || (r.mark==='flag' && abnormal(compare(r))) ? compare(r) : r.mark;
  function result(r,compact=false,highlight=true) {
    const state=status(r), warn=highlight && abnormal(state), text=!types[r.key][1];
    const label=types[r.key][0], arrow={high:' ↑',low:' ↓',flag:' 异常'}[state] || '';
    const value=text && compact ? '' : ` ${esc(r.value)}${text?'':` ${esc(r.unit)}`}`;
    const note=state==='unknown' ? (text?'仅记录文字':'无参考值，未判定') : state==='within' ? '未超所填界限' : state==='none' ? marks.none : '';
    return `<div style="overflow-wrap:anywhere;white-space:pre-wrap;${warn?'color:#be1935;font-weight:700':''}">${warn?'! ':''}${label}${value}${arrow}${compact?` · ${esc(r.date)}`:note?` · ${note}`:''}</div>`;
  }
  function latestConfirmed(m) {
    // Entries are prepended on save, so equal exam dates favor the last confirmation.
    const rows=entries(m).filter(r=>r.confirmed===true);
    const e=m.exam;
    if (e?.saved && Number.isFinite(e.ldl)) rows.push({key:'ldl',value:e.ldl.toFixed(2),unit:'mmol/L',date:e.date,lo:'',hi:'3.40',mark:'auto'});
    const latest=new Map();
    for (const row of rows.sort(newest)) if (!latest.has(row.key)) latest.set(row.key,row);
    return latest;
  }
  function summary(m) {
    const latest=latestConfirmed(m);
    const warnings=[...latest.values()].filter(r=>abnormal(status(r))).map(r=>result(r,true));
    return `<div>最近确认的检查日期：${esc(latest.values().next().value?.date || '暂无')}</div>${warnings.slice(0,3).join('')}${warnings.length>3?`<details><summary>更多异常（${warnings.length-3}）</summary>${warnings.slice(3).join('')}</details>`:''}`;
  }
  window.healthCard = id => {
    if (!allowed(id)) return '';
    const m=s.members[id], age=memberAge(m);
    const bmi=m.height>0 && m.weight>0 ? (m.weight/(m.height/100)**2).toFixed(1) : '—';
    const reminder=s.tasks.filter(t=>t.who===id && !t.done && /复查|复诊|随访/.test(t.title)).sort((a,b)=>a.date.localeCompare(b.date))[0];
    return `<div class="health-card" style="font-size:13px;line-height:1.75;padding:6px 0;overflow-wrap:anywhere"><div>${age==null?'年龄未填':`${age} 岁`} · ${esc(m.height??'—')} cm · ${esc(m.weight??'—')} kg · BMI ${bmi}</div>${summary(m)}<div>复查提醒：${reminder?esc(reminder.date):'暂无'}</div></div>`;
  };
  const options = key => Object.entries(categories).map(([category,items])=>`<optgroup label="${category}">${Object.keys(items).map(k=>`<option value="${k}" ${k===key?'selected':''}>${types[k][0]}</option>`).join('')}</optgroup>`).join('');
  function inputs(r) {
    const text=!types[r.key][1];
    const input=(name,label,required=false)=>`<label>${label}<input name="${name}" ${required?'required':''} ${name==='unit'?'':'inputmode="decimal"'} maxlength="24" value="${esc(r[name])}"></label>`;
    return `${text?`<label>影像结论（照录原文）<textarea rows="3" name="value" required maxlength="1000">${esc(r.value)}</textarea></label>`:
      `<div class="metric-pair">${input('value','结果',true)}${input('unit','报告单位',true)}${input('lo','下限（选填）')}${input('hi','上限（选填）')}</div>`}
      <label>报告标记<select name="mark">${Object.keys(marks).filter(k=>!text||!['high','low'].includes(k)).map(k=>`<option value="${k}" ${r.mark===k?'selected':''}>${text&&k==='auto'?'不判定':marks[k]}</option>`).join('')}</select></label>`;
  }
  window.metricChange = select => {
    const key=select.value;
    select.form.querySelector('.metric-fields').innerHTML=inputs({key,unit:types[key][1],mark:'auto',value:'',lo:'',hi:''});
  };
  function form(r={key:'tg',unit:'mmol/L',mark:'auto',date:today(),lo:'',hi:'',value:''},index=-1) {
    return `<details><summary>${index<0?'＋ 手动录入检查':r.confirmed?'编辑并重新确认':'编辑与确认'}</summary>
      <form data-owner="${esc(s.who)}" data-index="${index}" autocomplete="off" onsubmit="return metricSave(this,event.submitter?.value)">
        <label>检查日期<input type="date" required name="date" min="1900-01-01" max="${today()}" value="${esc(r.date)}"></label>
        <label>检查项目<select name="key" onchange="metricChange(this)">${options(r.key)}</select></label>
        <div class="metric-fields">${inputs(r)}</div>
        <small>切换项目会清空结果。请核对单位和同单位参考界限；无参考值可按报告手动标记，不自动判断。仅确认结果进入概览。</small>
        ${r.confirmed?'':'<div><button type="submit" value="draft">保存待核对</button></div>'}
        <button type="submit" value="confirm" class="rec-main">确认无误，入档</button></form></details>`;
  }
  function detail(r,highlight=false) {
    const range=types[r.key][1]?`下限 ${esc(r.lo||'—')} · 上限 ${esc(r.hi||'—')} ${esc(r.unit)}`:'';
    return `<time>${esc(r.date)}</time> · ${r.sample?'虚构样例':'手动录入'} · ${r.confirmed?'已确认':'待核对'}${result(r,false,highlight)}<small>${range}${r.mark!=='auto'?` 手动标记：${marks[r.mark]}`:''}</small>`;
  }
  window.metricPanel = m => {
    if (!editable(m)) return '';
    const latest=latestConfirmed(m);
    const rows=entries(m).map((r,i)=>({r,i})).sort((a,b)=>newest(a.r,b.r));
    return `<section class="metric-panel"><style>.metric-panel select{display:block;width:100%;border:1px solid var(--line);background:var(--bg);color:inherit;font:inherit;font-size:16px;border-radius:11px;padding:10px 5px;margin:5px 0}.metric-pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px 10px}</style>
      <strong>常用检查</strong>${summary(m)}${form()}<div class="rec-rule">检查记录 · ${rows.length} 条</div>
      ${rows.map(({r,i})=>`<div class="rec-rule">${detail(r,latest.get(r.key)===r)}${form(r,i)}${r.history?.length?`<details><summary>修改前记录（${r.history.length}）</summary>${r.history.map(h=>`<div class="rec-rule">${detail(h)}</div>`).join('')}</details>`:''}</div>`).join('')}
      <small>以原始报告为准，不替代医生诊疗。下方年度趋势仅对应原样例报告。</small></section>`;
  };
  window.metricSave = (form,action) => {
    const m=cur();
    if (!form.isConnected || form.dataset.owner!==s.who || !editable(m) || !form.reportValidity()) return false;
    const rows=entries(m), i=Number(form.dataset.index), old=rows[i];
    if (!Number.isInteger(i) || (i!==-1&&!old) || (action!=='confirm' && (action!=='draft'||old?.confirmed))) return false;
    const read=name=>form.elements[name]?.value.trim()??'';
    const key=read('key'),date=read('date'),value=read('value'),mark=read('mark');
    const fail=message=>{toast(message);return false;};
    if (!Object.hasOwn(types,key)||!Object.hasOwn(marks,mark)||!value||date>today()||!date) return fail('请核对项目、日期与结果');
    const r={key,date,value,mark,confirmed:action==='confirm',unit:'',lo:'',hi:''};
    if (types[key][1]) {
      Object.assign(r,{unit:read('unit'),lo:read('lo'),hi:read('hi')});
      if (!r.unit) return fail('请填写报告单位');
      if (![value,r.lo,r.hi].filter(Boolean).every(v=>/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(v)&&Number.isFinite(+v))) return fail('结果与界限请填写非负数字');
      if (r.lo && r.hi && +r.lo>+r.hi) return fail('下限不能大于上限');
      const computed=compare(r);
      if (abnormal(computed) && !['auto','flag',computed].includes(mark)) return fail('标记与所填界限冲突，请核对报告');
    }
    if (old) {
      const {history=[],...prior}=old;
      r.history=[prior,...history];
      rows.splice(i,1);
    }
    rows.unshift(r); m.metrics=rows;
    render();toast(r.confirmed?'已确认入档':'已保存，待核对');return false;
  };
})();
