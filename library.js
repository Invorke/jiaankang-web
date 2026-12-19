// 本机资料库：文件不进入成员 JSON，也不发给助手。
const libStore = (() => {
  function access(mode, operation, valid = () => true) {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open(namespace+':library', 1);
      let blocked = false;
      open.onblocked = () => { blocked = true; reject(new Error('blocked')); };
      open.onerror = () => reject(open.error);
      open.onupgradeneeded = () => {
        const store = open.result.createObjectStore('files', {keyPath: ['owner', 'id']});
        store.createIndex('owner', 'owner');
      };
      open.onsuccess = () => {
        const db = open.result;
        try {
          if (blocked || !valid()) return reject(new Error("stale"));
          const tx = db.transaction('files', mode);
          const request = operation(tx.objectStore('files'));
          tx.oncomplete = () => resolve(request.result);
          tx.onabort = () => reject(tx.error || request.error);
        } catch (error) { reject(error); }
        finally { db.close(); }
      };
    });
  }
  return {
    list: (owner, valid) => access('readonly', store => store.index('owner').getAll(owner), valid),
    removeAll: (owner, valid = () => true) => access('readwrite', store => {
      const request = store.index('owner').getAllKeys(IDBKeyRange.only(owner));
      request.onsuccess = () => {
        if (!valid()) return store.transaction.abort();
        for (const key of request.result) store.delete(key);
      };
      return request;
    }, valid),
    add: (record, valid) => access('readwrite', store => store.add(record), valid),
    // 在同一事务内读取最新记录再更新；不覆盖其他窗口的备注，也不复活已删除的资料。
    editNote: (row, note, valid) => access('readwrite', store => {
      const request = store.get([row.owner, row.id]);
      request.onsuccess = () => {
        const latest = request.result;
        if (!valid() || !latest || (latest.note ?? '') !== (row.note ?? '')) return store.transaction.abort();
        latest.note = note;
        store.put(latest);
      };
      return request;
    }, valid),
    remove: (owner, id, valid) => access('readwrite', store => store.delete([owner, id]), valid)
  };
})();

function libSamples(member) {
  const e = member?.exam;
  if (!e || member.locked) return [];
  const year = Number(e.date.slice(0, 4));
  return [e.originalLdl, e.prev].map((value, i) => ({
    year: year - i, date: (year - i) + e.date.slice(4), title: '年度体检原单',
    value: Number(value).toFixed(2), cbc: i ? '' : e.cbc, ct: i ? '' : e.ct
  }));
}

function libPreview(title, body, cleanup) {
  const member = cur();
  if (!member || member.locked) return;
  const dialog = document.createElement('dialog');
  dialog.dataset.libPreview = '';
  dialog.setAttribute('aria-label', title);
  dialog.style.cssText = 'width:min(92vw,560px);max-height:86dvh;box-sizing:border-box;overflow:auto;border:1px solid var(--line);border-radius:20px;padding:18px;margin:auto;color:var(--text);background:var(--card);overflow-wrap:anywhere;font-size:14px;line-height:1.65';
  dialog.innerHTML = `<style>dialog[data-lib-preview]::backdrop{background:#0c1a2a88}</style>
    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px"><strong>${esc(title)}</strong><button type="button" style="flex:none;padding:10px 14px;border:0;border-radius:12px;background:var(--soft);color:var(--accent)">关闭</button></div>${body}`;
  dialog.querySelector('button').onclick = () => dialog.close();
  document.body.append(dialog);
  const watcher = new MutationObserver(() => {
    if (cur() !== member || member.locked || !dialog.isConnected) dialog.close();
  });
  watcher.observe(document.body, {childList:true, subtree:true});
  dialog.onclose = () => { watcher.disconnect(); dialog.remove(); cleanup?.(); };
  dialog.showModal();
  return dialog;
}

function libOpenSample(year) {
  const member = cur();
  const row = libSamples(member).find(item => item.year === Number(year));
  if (!row) return toast('当前成员没有可查看的该年原单');
  libPreview(row.year + ' 年度体检原单', `<div style="background:var(--soft);padding:16px;border-radius:14px">
    <small>虚构样例 · 仅供演示</small><p>${esc(member.name)}　${esc(row.date)}</p>
    <hr style="border:0;border-top:1px solid var(--line)"><p>低密度脂蛋白胆固醇（LDL-C）<br><strong style="font-size:23px">${esc(row.value)}</strong> mmol/L<br>参考上限 3.40 mmol/L</p>
    ${row.cbc ? `<p><b>血常规</b><br>${esc(row.cbc)}</p>` : ''}
    ${row.ct ? `<p><b>肝胆 CT</b><br>${esc(row.ct)}</p>` : ''}
    </div><p>此处展示原始示例值，不随摘要修订而改变。</p>`);
}

const libSegmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh', {granularity:'grapheme'}) : null;
function libNoteField() {
  return `<label style="display:block">资料备注（选填）
    <textarea rows="2" name="note" placeholder="例如：空腹复查，第二页有对比结果" style="display:block;width:100%;box-sizing:border-box;font:inherit;font-size:16px;margin:5px 0;padding:10px;border-radius:11px;border:1px solid var(--line);background:var(--bg);color:var(--text);resize:vertical"></textarea>
    <span data-counter aria-live="polite">0/50 字</span></label>`;
}
function libBindNote(form, initial = '') {
  const field = form.elements.note, counter = form.querySelector('[data-counter]');
  field.defaultValue = initial;
  let composing = false;
  function validate() {
    if (composing) return false;
    const text = field.value;
    let count = 0;
    for (const part of libSegmenter ? libSegmenter.segment(text) : text) count++;
    const error = count > 50 ? '备注最多 50 字' : '';
    counter.textContent = `${count}/50 字${error ? ' · '+error : ''}`;
    counter.style.color = error ? 'var(--danger)' : 'var(--muted)';
    field.setCustomValidity(error);
    return !error;
  }
  field.oncompositionstart = () => { composing = true; field.setCustomValidity(''); };
  field.oncompositionend = () => { composing = false; validate(); };
  field.oninput = event => { if (!event.isComposing) validate(); };
  validate();
  return validate;
}

function library() {
  if (!cur() || cur().locked) return '';
  const now = new Date();
  const today = new Date(now.getTime() - now.getTimezoneOffset()*60000).toISOString().slice(0,10);
  return `<section id="lib-v03" data-owner="${esc(s.who)}">
    <style>
    #lib-v03{font-size:14px;color:var(--text);overflow-wrap:anywhere;line-height:1.6}
    #lib-v03 form,#lib-v03 article{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:15px;margin:10px 0}
    #lib-v03 small,#lib-v03 p{color:var(--muted);font-size:13px;margin:5px 0}
    #lib-v03 label{display:block;margin:10px 0;color:var(--text)}
    #lib-v03 input,#lib-v03 select{font:inherit;box-sizing:border-box;color:var(--text);background:var(--bg);padding:9px;border-radius:11px;border:1px solid var(--line);max-width:100%;min-width:0}
    #lib-v03 input{display:block;margin-top:4px;width:100%}
    #lib-v03 button,#lib-v03 input::file-selector-button{font:inherit;border:0;border-radius:11px;padding:9px 13px;cursor:pointer;color:var(--accent);background:var(--soft)}
    #lib-v03 form button[type=submit]{width:100%;font-weight:600;padding:12px;margin-top:12px}
    #lib-v03 button:disabled{opacity:.55}
    #lib-v03 .lib-page{margin-top:10px;padding-top:10px;border-top:1px solid var(--line)}
    #lib-v03 .lib-page button{padding:9px}
    #lib-v03 .lib-page img{width:50px;height:60px;object-fit:contain;vertical-align:middle;margin-right:8px}
    #lib-v03 .lib-page [data-op=preview]{max-width:100%;text-align:left;overflow-wrap:anywhere}
    #lib-v03 .lib-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:9px}
    #lib-v03 .lib-error{color:var(--danger)}
    </style>
    <form>
      <strong>${esc(cur().name)} · 添加本机资料</strong>
      <p>仅导入虚构样例。本机未加密，不上传。清除站点数据会删除资料；已下载的副本需自行删除。</p>
      <label>检查日期<input name="examDate" type="date" required min="1900-01-01" max="${today}" value="${today}"></label>
      <label>资料标题<input name="caption" maxlength="60" required placeholder="例如：年度体检报告"></label>
      ${libNoteField()}
      <label>选择或追加照片，或选一份 PDF<input name="attachment" disabled multiple type="file" accept="application/pdf,image/jpeg,image/png,image/webp,.pdf,.jpg,.jpeg,.png,.webp"></label>
      <p>照片可多选，按顺序合为一份资料。每个文件限 20 MB。离开前请保存。</p>
      <div data-draft></div>
      <button type="submit" disabled>保存到本机</button>
    </form>
    <div role="status" aria-live="polite">正在读取本机资料…</div>
    <div class="lib-row" style="justify-content:space-between"><b data-count>资料库</b><select aria-label="检查年份"><option value="">全部年份</option></select></div>
    <label>搜索资料<input type="search" placeholder="搜索标题、备注、日期或文件名"></label>
    <div data-list></div>
  </section>`;
}

async function libReadFile(file) {
  if (!file?.size) throw new Error('请选择非空文件');
  if (file.size > 20 * 1024 * 1024) throw new Error('文件超过 20 MB，请缩小后再试');
  const bytes = new Uint8Array(await file.slice(0,12).arrayBuffer());
  const head = String.fromCharCode(...bytes);
  let type;
  if (head.startsWith('%PDF-')) type = 'application/pdf';
  else if (head.startsWith('\xff\xd8\xff')) type = 'image/jpeg';
  else if (head.startsWith('\x89PNG\r\n\x1a\n')) type = 'image/png';
  else if (head.startsWith('RIFF') && head.slice(8) === 'WEBP') type = 'image/webp';
  else throw new Error('无法识别文件，请使用 PDF、JPG、PNG 或 WebP');
  return new Blob([await file.arrayBuffer()], {type});
}

// 新记录以一个 IDB 键保存整个有序数组；编辑旧记录备注不改变附件结构。
function libPages(row) {
  return row.attachments || [{blob:row.blob, name:row.name}];
}

async function libAppend(previous, selected) {
  const next = previous.slice();
  for (const file of selected) {
    const blob = await libReadFile(file);
    if (next.length && [blob, next[0].blob].some(b => b.type === 'application/pdf')) {
      throw new Error('PDF 需单独保存，不能与其他文件合并');
    }
    if (blob.type.startsWith('image/')) {
      const img = new Image();
      img.src = URL.createObjectURL(blob);
      try { await img.decode(); }
      catch { throw new Error('照片无法解码，请检查文件是否损坏'); }
      finally { URL.revokeObjectURL(img.src); img.removeAttribute('src'); }
    }
    next.push({blob, name:file.name});
  }
  return next;
}

function libDownload(row, index) {
  const pages = libPages(row), {blob} = pages[index];
  const suffix = pages.length > 1 ? '-' + (index + 1) : '';
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = row.title.replace(/[\\/:*?"<>|]/g, '_') + suffix + '.' + blob.type.split('/')[1];
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

async function libMount() {
  const root = document.getElementById('lib-v03');
  const owner = s.who, member = cur();
  if (!root || root.dataset.owner !== String(owner) || !member || member.locked || root.dataset.ready) return;
  root.dataset.ready = '1';
  const valid = () => root.isConnected && owner === s.who && member === cur() && !member.locked;
  const form = root.querySelector('form'), button = form.querySelector('button');
  const select = root.querySelector('select'), list = root.querySelector('[data-list]');
  const status = root.querySelector('[role=status]');
  const {examDate, caption, attachment, note} = form.elements;
  const validateNote = libBindNote(form), search = root.querySelector('[type=search]');
  const files = libSamples(member);
  const draft = root.querySelector('[data-draft]');
  let pending = [];
  function busy(value) {
    root.toggleAttribute('data-lib-busy', value);
    attachment.disabled = caption.disabled = examDate.disabled = note.disabled = value;
    draft.inert = value;
    button.disabled = value || !pending.length;
  }
  function showDraft() {
    draft.innerHTML = pending.length ? `<strong>待保存 · ${pending.length} 个文件 / 1 份资料</strong>` + pending.map(({blob,name},i) => `
      <div class="lib-page" data-page="${i}">
        <button type="button" data-op="preview">${blob.type.startsWith('image/') ? '<img alt="">' : ''}预览 ${i+1} · ${esc(name)}</button>
        <div class="lib-row">
          <button type="button" data-op="up" ${i===0?'disabled':''}>上移</button>
          <button type="button" data-op="down" ${i===pending.length-1?'disabled':''}>下移</button>
          <button type="button" data-op="remove" class="lib-error">移除</button>
        </div>
      </div>`).join('') : '';
    draft.querySelectorAll('img').forEach(img => {
      const url = URL.createObjectURL(pending[img.closest('[data-page]').dataset.page].blob);
      img.onload = img.onerror = () => URL.revokeObjectURL(url);
      img.src = url;
    });
    busy(false);
  }
  draft.onclick = event => {
    const target = event.target.closest('button[data-op]');
    if (!target || target.disabled || attachment.disabled || !valid()) return;
    const i = Number(target.closest('[data-page]').dataset.page), op = target.dataset.op;
    if (op === 'preview') return openReader(pending.slice(), i);
    if (op === 'remove') {
      if (!confirm(`从待保存资料中移除「${pending[i].name}」？不会删除设备上的原文件。`)) return;
      pending.splice(i,1);
    } else {
      const to = i + (op === 'up' ? -1 : 1);
      [pending[i], pending[to]] = [pending[to], pending[i]];
    }
    showDraft(); notify('');
  };
  function notify(text, error = false) {
    status.textContent = text;
    status.classList.toggle('lib-error', error);
  }
  function editNote(row) {
    const dialog = libPreview('编辑备注 · '+row.title, `<form>${libNoteField()}
      <p role="alert" style="color:var(--danger)"></p>
      <button type="submit" style="width:100%;padding:12px;border:0;border-radius:12px;color:var(--accent);background:var(--soft)">保存备注</button></form>`);
    const editor = dialog.querySelector('form'), field = editor.elements.note;
    const validate = libBindNote(editor, row.note ?? '');
    const close = dialog.querySelector('button');
    const canClose = () => !field.disabled && (field.value === field.defaultValue || confirm('放弃未保存的备注修改？'));
    dialog.oncancel = event => { if (!canClose()) event.preventDefault(); };
    close.onclick = () => { if (canClose()) dialog.close(); };
    field.focus();
    editor.onsubmit = async event => {
      event.preventDefault();
      if (!valid() || field.disabled || !validate()) return;
      const value = field.value.trim();
      close.disabled = field.disabled = editor.querySelector('button').disabled = true;
      try {
        await libStore.editNote(row, value, valid);
        if (!valid()) return;
        row.note = value;
        dialog.close(); draw(); notify('备注已保存');
      } catch {
        editor.querySelector('[role=alert]').textContent = '未保存，请重试。若资料已在其他窗口更改，请复制备注后重新打开资料库。';
        close.disabled = field.disabled = editor.querySelector('button').disabled = false;
      }
    };
  }
  function draw(year = select.value) {
    files.sort((a,b) => b.date.localeCompare(a.date));
    const years = [...new Set(files.map(item => item.date.slice(0,4)))];
    select.replaceChildren(new Option('全部年份',''), ...years.map(y => new Option(y+' 年', y)));
    select.value = years.includes(year) ? year : '';
    const query = search.value.trim().toLowerCase();
    const shown = files.filter(item => item.date.startsWith(select.value) && (!query ||
      [item.title, item.note, item.date, ...(item.year ? [] : libPages(item).map(page => page.name))]
        .some(value => String(value ?? '').toLowerCase().includes(query))));
    root.querySelector('[data-count]').textContent = `资料库 · ${shown.length} 份`;
    list.innerHTML = shown.map((row,i) => `<article data-index="${i}">
      <strong>${esc(row.title)}</strong><p>${esc(row.date)} · ${row.year ? '样例' : libPages(row)[0].blob.type==='application/pdf' ? 'PDF' : `${libPages(row).length} 张照片`}</p>
      ${row.note ? `<div style="white-space:pre-wrap">备注：${esc(row.note)}</div>` : ''}
      <div class="lib-row"><button type="button" data-action="preview">${row.year ? '查看原单' : '预览'}</button>
      ${row.year ? '' : '<button type="button" data-action="edit-note">编辑备注</button>'}
      ${row.year ? '' : '<button type="button" data-action="delete" class="lib-error" style="margin-left:auto">删除</button>'}</div>
      ${row.year ? '' : libPages(row).map(({name,blob},j) => `<div class="lib-row">
        <small style="flex:1;min-width:0">${j+1}. ${esc(name)} · ${Math.ceil(blob.size/1024)} KB</small>
        ${libPages(row).length>1 ? `<button type="button" data-action="preview" data-page="${j}">查看第 ${j+1} 张</button>` : ''}
        <button type="button" data-action="download" data-page="${j}">下载</button></div>`).join('')}
    </article>`).join('') || (query ? '<p>没有匹配资料，请调整关键词或年份。</p>' : '<p>还没有资料，选择一份示例文件开始归档。</p>');
    list.onclick = async event => {
      const target = event.target.closest('button[data-action]');
      if (!target || !valid()) return;
      const row = shown[target.closest('article').dataset.index];
      if (row.year) return libOpenSample(row.year);
      if (target.dataset.action === 'edit-note') return editNote(row);
      const index = Number(target.dataset.page || 0);
      if (target.dataset.action === 'preview') return openReader(libPages(row).slice(), index);
      if (target.dataset.action === 'download') return libDownload(row, index);
      if (target.dataset.action !== 'delete' || !confirm(`确定删除${member.name}的「${row.title}」及全部 ${libPages(row).length} 个附件？此操作无法撤销。`)) return;
      target.disabled = true;
      try {
        await libStore.remove(owner, row.id, valid);
        if (!valid()) return;
        const index = files.indexOf(row);
        if (index >= 0) files.splice(index,1);
        draw(); notify('已从本机删除');
      } catch { if (valid()) { target.disabled = false; notify('删除失败，请刷新后重试', true); } }
    };
  }
  select.onchange = () => draw();
  search.oninput = event => { if (!event.isComposing) draw(); };
  search.oncompositionend = () => draw();
  attachment.onchange = async () => {
    if (attachment.disabled || !valid() || !attachment.files.length) return;
    const selected = Array.from(attachment.files);
    attachment.value = '';
    busy(true); notify('正在检查文件…');
    try {
      const next = await libAppend(pending, selected);
      if (!valid()) return;
      pending = next;
      if (!caption.value.trim()) caption.value = pending[0].name.replace(/\.[^.]+$/, '').slice(0,60);
      showDraft(); notify('');
    } catch (error) {
      if (valid()) notify(`本次选择未添加：${error.constructor === Error ? error.message : '无法读取文件'}`, true);
    } finally { busy(false); }
  };
  form.onsubmit = async event => {
    event.preventDefault();
    if (!valid() || button.disabled || !validateNote()) return;
    const title = caption.value.trim(), date = examDate.value;
    if (!title) return notify('请填写资料标题', true);
    busy(true);
    notify('正在保存…');
    try {
      const row = {owner, id: Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'), title, date, note:note.value.trim(), attachments:pending.slice()};
      await libStore.add(row, valid);
      if (!valid()) return;
      files.unshift(row); pending = []; form.reset(); validateNote(); search.value = ''; showDraft(); draw(date.slice(0,4)); notify('已保存到本机');
    } catch (error) {
      if (valid()) notify(error.name === 'QuotaExceededError' ? '本机存储空间不足，请清理后重试' : error.constructor === Error ? error.message : '保存失败，请检查文件和浏览器存储权限', true);
    } finally { busy(false); }
  };
  draw();
  try {
    const rows = await libStore.list(owner, valid);
    if (!valid()) return;
    files.push(...rows); draw(); notify(''); busy(false);
  } catch {
    if (valid()) notify('无法读取本机资料。请允许浏览器使用 IndexedDB，关闭其他演示页后刷新重试。', true);
  }
}
