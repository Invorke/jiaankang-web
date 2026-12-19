// Load as a classic script after the app. Include this file in the offline cache.
// Sync s.groups = data.groups alongside s.tasks on storage events. No file migration.
(() => {
  'use strict';
  const originalFamily = pages.family;
  const known = id => typeof id === 'string' && Object.hasOwn(s.members, id);
  const name = id => s.members[id].name;
  const list = () => s.groups ?? [];
  const unique = ids => Array.isArray(ids) && new Set(ids).size === ids.length;
  function valid(groups) {
    return Array.isArray(groups) && groups.every(g => g && typeof g.id === 'string' && g.id &&
      typeof g.name === 'string' && g.name.trim() && unique(g.members) && g.members.every(known) &&
      g.members.includes(g.owner) && unique(g.admins) && g.admins.every(id => id !== g.owner && g.members.includes(id))) &&
      unique(groups.map(g => g.id));
  }
  // Actor is a temporary role-play identity, never the active health profile.
  let actor = 'me';
  const manages = g => g.owner === actor || g.admins.includes(actor);
  const removable = (g, id) => g.members.includes(id) && id !== g.owner &&
    (id === actor || g.owner === actor || (g.admins.includes(actor) && !g.admins.includes(id)));
  const canMove = (from, to, id) => from !== to && removable(from, id) &&
    (actor === id || manages(to)) && !to.members.includes(id);
  function detach(g, id) {
    g.members = g.members.filter(x => x !== id);
    g.admins = g.admins.filter(x => x !== id);
  }
  function change(action, groupId, id, value = '') {
    if (s.page !== 'family' || !known(actor) || !valid(list())) return;
    const denied = () => toast('权限不足或群组已变化，请重新选择');
    const groups = list().map(g => ({ ...g, members: [...g.members], admins: [...g.admins] }));
    const g = groups.find(x => x.id === groupId);
    let message, question;
    if (action === 'create') {
      const title = value.trim();
      if (!title || title.length > 20) return toast('请填写 1 至 20 字的群名');
      if (groups.some(x => x.name === title)) return toast('群名已存在，请换一个');
      groups.unshift({ id: 'g' + crypto.getRandomValues(new Uint32Array(4)).join('-'), name: title, owner: actor, members: [actor], admins: [] });
      message = `已创建「${title}」`;
    } else {
      if (!g || !known(id)) return denied();
      const owner = actor === g.owner, target = `「${name(id)}」`, title = `「${g.name}」`;
      switch (action) {
        case 'join':
        case 'add':
          if (g.members.includes(id) || (action === 'join' ? id !== actor : !manages(g))) return denied();
          g.members.push(id);
          message = `${target}已加入${title}`;
          break;
        case 'promote':
        case 'demote': {
          const promote = action === 'promote';
          if (!owner || id === actor || !g.members.includes(id) || g.admins.includes(id) === promote) return denied();
          if (promote) g.admins.push(id);
          else {
            question = `确认撤销${target}在${title}的管理员权限？`;
            g.admins = g.admins.filter(x => x !== id);
          }
          message = promote ? '已设为管理员' : '已撤销管理员权限';
          break;
        }
        case 'transfer':
          if (!owner || id === actor || !g.members.includes(id)) return denied();
          question = `确认将${title}转让给${target}？你将成为普通成员。`;
          g.owner = id;
          g.admins = g.admins.filter(x => x !== id);
          message = '已转让群主，现在可以退出';
          break;
        case 'dissolve':
          if (!owner) return denied();
          question = `确认解散${title}？全部 ${g.members.length} 人将离开该群，此操作不可撤销。`;
          groups.splice(groups.indexOf(g), 1);
          message = '群组已解散';
          break;
        case 'leave':
        case 'remove':
          if (!removable(g, id) || (action === 'leave') !== (id === actor)) return denied();
          question = id === actor ? `确认以${target}退出${title}？` : `确认将${target}移出${title}？`;
          detach(g, id);
          message = `${target}已离开${title}`;
          break;
        case 'move': {
          const to = groups.find(x => x.id === value);
          if (!to || !canMove(g, to, id)) return denied();
          question = `确认让${target}退出${title}并移至「${to.name}」？在新群中为普通成员。`;
          detach(g, id);
          to.members.push(id);
          message = `已移至「${to.name}」`;
          break;
        }
        default: return denied();
      }
    }
    if (!valid(groups)) return denied();
    if (question && !confirm(question + '\n本机档案、既有授权及其他群组不变。')) return;
    s.groups = groups;
    render();
    toast(message);
  }

  const button = (action, label, danger = false) => `<button type="button" data-ga="${action}" class="${danger ? 'danger' : ''}">${label}</button>`;
  const option = (id, label, selected = false) => `<option value="${esc(id)}"${selected ? ' selected' : ''}>${esc(label)}</option>`;
  function member(g, id) {
    const self = actor === id, owner = g.owner === id, admin = g.admins.includes(id);
    const remove = removable(g, id);
    const destinations = remove ? list().filter(to => canMove(g, to, id)) : [];
    const actions = [];
    if (actor === g.owner && !owner) {
      actions.push(admin ? button('demote', '撤销管理员', true) : button('promote', '设为管理员'), button('transfer', '转让群主'));
    }
    if (remove) actions.push(self ? button('leave', '退出群组', true) : button('remove', '移出群组', true));
    return `<div class="gm-person" data-gm="${esc(id)}">
      <div class="row"><div class="grow gm-name" ${remove && !self ? 'data-hold' : ''}>${esc(name(id))}${self ? '（操作者）' : ''}<div class="small">${owner ? '群主' : admin ? '管理员' : '成员'}</div></div>
      ${destinations.length ? `<span class="gm-grip" data-grip aria-hidden="true">⠿ 拖动</span>` : ''}</div>
      ${actions.length ? `<div class="row">${actions.join('')}</div>` : ''}
      ${destinations.length ? `<form data-gform="move" class="row"><select name="choice" aria-label="移动${esc(name(id))}到群组">${destinations.map(to => option(to.id, to.name)).join('')}</select><button>移动到该群</button></form>` : ''}
    </div>`;
  }
  function group(g) {
    const joined = g.members.includes(actor), owner = actor === g.owner;
    const available = manages(g) ? Object.keys(s.members).filter(id => !g.members.includes(id)) : [];
    return `<section data-group="${esc(g.id)}">
      <div class="row"><b class="grow">${esc(g.name)} · ${g.members.length} 人</b>${joined ? `<span class="small">${owner ? '我是群主' : g.admins.includes(actor) ? '我是管理员' : '已加入'}</span>` : button('join', '加入群组')}</div>
      ${joined ? g.members.map(id => member(g, id)).join('') : `<div class="small">群主：${esc(name(g.owner))} · 加入后可查看成员</div>`}
      ${available.length ? `<form class="row gm-add" data-gform="add"><select name="choice" aria-label="选择加入${esc(g.name)}的家人">${available.map(id => option(id, name(id))).join('')}</select><button>添加成员</button></form>` : ''}
      ${owner ? `<div class="row gm-end"><span class="grow small">群主退出前须先转让群主，或解散此群。</span>${button('dissolve', '解散群组', true)}</div>` : ''}
    </section>`;
  }
  function panel() {
    if (!valid(list())) return '<div class="care"><section>无法读取群组，已保留原数据。家庭档案仍可使用。</section></div>';
    if (!known(actor)) actor = Object.keys(s.members).find(id => s.members[id].kind === 'self') || s.who;
    return `<style>
      .gm select{flex:1;min-width:0;max-width:100%;font:inherit;font-size:16px;padding:9px;color:var(--text);background:var(--card);border:1px solid var(--line);border-radius:12px;min-height:44px}
      .gm .gm-person,.gm .gm-add,.gm .gm-end{border-top:1px solid var(--line);margin-top:10px;padding-top:10px}
      .gm .gm-name{padding:4px 0}.gm [data-hold],.gm-grip{-webkit-touch-callout:none;-webkit-user-select:none;user-select:none}
      .gm .gm-grip{touch-action:none;padding:12px;color:var(--accent);cursor:grab;background:var(--soft);border-radius:12px}
      .gm form{margin-top:8px}.gm button{min-height:44px}.gm .gm-over{outline:3px solid var(--accent);background:var(--soft)}
      .gm-float{pointer-events:none;position:fixed;z-index:20;transform:translate(-50%,-125%);color:white;background:#235768;border-radius:10px;padding:8px 14px;max-width:70vw;overflow-wrap:anywhere}
    </style><div class="care gm"><section><b>家庭群组 · ${list().length}</b>
      <label class="row">群组操作者（模拟）<select data-actor>${Object.keys(s.members).map(id => option(id, name(id), id === actor)).join('')}</select></label>
      <div class="small">这里只切换群组身份，不切换档案。可加入多个群，加入或移动不会共享健康资料。</div>
      <form class="row" data-gform="create"><input class="grow" aria-label="新群名称" name="choice" required maxlength="20" placeholder="如：爸妈照护群"><button class="main">创建群组</button></form>
      ${list().length ? '<div class="small">长按成员姓名可移出。拖动手柄至其他群卡片，或选择目标群移动。管理他人移动需有两群管理权限。</div>' : ''}
    </section>${list().map(group).join('')}</div>`;
  }

  const groupOf = el => el.closest('[data-group]')?.dataset.group;
  const memberOf = el => el.closest('[data-gm]')?.dataset.gm;
  appRoot.addEventListener('change', e => {
    if (!e.target.matches('.gm [data-actor]') || !known(e.target.value)) return;
    actor = e.target.value;
    render(false);
  });
  appRoot.addEventListener('click', e => {
    const b = e.target.closest('.gm [data-ga]');
    if (b) change(b.dataset.ga, groupOf(b), memberOf(b) ?? actor);
  });
  appRoot.addEventListener('submit', e => {
    const form = e.target;
    if (!form.matches('.gm [data-gform]')) return;
    e.preventDefault();
    const action = form.dataset.gform, value = form.elements.choice.value;
    change(action, groupOf(form), action === 'add' ? value : memberOf(form), value);
  });

  // Use pointer capture only on the handle or name. A swipe over a name still scrolls.
  let gesture;
  function cancel() {
    if (!gesture) return;
    clearTimeout(gesture.timer);
    cancelAnimationFrame(gesture.frame);
    gesture.badge?.remove();
    gesture.over?.classList.remove('gm-over');
    gesture = null;
  }
  function locate(p) {
    const card = document.elementFromPoint(p.x, p.y)?.closest('.gm [data-group]');
    const from = list().find(g => g.id === p.group), to = list().find(g => g.id === card?.dataset.group);
    p.over?.classList.remove('gm-over');
    p.over = from && to && canMove(from, to, p.id) ? card : null;
    p.over?.classList.add('gm-over');
  }
  function track(p) {
    if (!p.el.isConnected) return cancel();
    const bottom = appRoot.querySelector('.uiNav')?.getBoundingClientRect().top ?? innerHeight;
    if (p.y < 60 || p.y > bottom - 50) window.scrollBy(0, p.y < 60 ? -7 : 7);
    locate(p);
    p.frame = requestAnimationFrame(() => track(p));
  }
  appRoot.addEventListener('contextmenu', e => {
    if (e.target.closest('.gm [data-hold], .gm [data-grip]')) e.preventDefault();
  });
  appRoot.addEventListener('pointerdown', e => {
    cancel();
    const el = e.target.closest('.gm [data-hold], .gm [data-grip]');
    if (!el || e.button !== 0 || !e.isPrimary) return;
    el.setPointerCapture(e.pointerId);
    const p = gesture = { el, pointer: e.pointerId, group: groupOf(el), id: memberOf(el), x: e.clientX, y: e.clientY };
    if (el.hasAttribute('data-hold')) {
      p.timer = setTimeout(() => {
        cancel();
        if (el.isConnected) change('remove', p.group, p.id);
      }, 650);
    }
  });
  appRoot.addEventListener('pointermove', e => {
    const p = gesture;
    if (!p || p.pointer !== e.pointerId) return;
    if (!p.badge && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 9) return;
    if (p.timer) return cancel();
    p.x = e.clientX; p.y = e.clientY;
    if (!p.badge) {
      p.badge = document.createElement('span');
      p.badge.className = 'gm-float';
      p.badge.textContent = name(p.id);
      document.body.append(p.badge);
      track(p);
    }
    p.badge.style.left = `${p.x}px`;
    p.badge.style.top = `${p.y}px`;
  });
  appRoot.addEventListener('pointerup', e => {
    const p = gesture;
    if (!p || p.pointer !== e.pointerId) return;
    if (p.badge && p.el.isConnected) {
      p.x = e.clientX; p.y = e.clientY;
      locate(p);
      const target = p.over?.dataset.group;
      cancel();
      if (target) change('move', p.group, p.id, target);
      else toast('未移动，请拖至可加入的其他群');
    } else cancel();
  });
  for (const event of ['pointercancel', 'lostpointercapture']) appRoot.addEventListener(event, cancel);
  window.addEventListener('blur', cancel);
  pages.family = () => {
    cancel();
    return panel() + originalFamily();
  };
  if (s.page === 'family') render(false);
})();
