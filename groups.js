// Load after members and metrics. Fold and manual order persist inside s.groups.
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
  const active = id => known(id) && !s.members[id].locked;
  window.groupActor = () => actor;
  // Neither joining a group nor sharing task counts (legacy shared) grants access.
  window.canViewHealth = id => {
    if (!active(actor) || !active(id)) return false;
    const m = s.members[id];
    return actor === id || (actor === 'me' && ['proxy', 'private'].includes(m.kind)) ||
      (Array.isArray(m.healthViewers) && m.healthViewers.includes(actor));
  };
  window.manageGroups = id => {
    if (s.page !== 'family') return;
    const root = appRoot.querySelector('.gm');
    if (!root) return;
    // Locate the relevant group without changing the simulated operator.
    const group = valid(list()) && list().find(g => g.members.includes(id) && g.members.includes(actor));
    if (group?.collapsed) change('toggle', group.id, actor);
    const panel = appRoot.querySelector('.gm');
    const target = Array.from(panel.querySelectorAll('[data-gm]')).find(el => el.dataset.gm === id);
    (target || panel).scrollIntoView({block: target ? 'center' : 'start'});
  };
  const rank = (g, id) => g.owner === id ? 0 : g.admins.includes(id) ? 1 : 2;
  const ageOf = id => window.canViewHealth(id) ? memberAge(s.members[id]) : null;
  // Stable sort preserves insertion order for ties and any manual order within roles.
  const ordered = g => [...g.members].sort((a, b) => rank(g, a) - rank(g, b) ||
    (g.manualOrder === true ? 0 : (ageOf(b) ?? -1) - (ageOf(a) ?? -1)));
  const manages = g => g.owner === actor || g.admins.includes(actor);
  const removable = (g, id) => g.members.includes(id) && id !== g.owner &&
    (id === actor || g.owner === actor || (g.admins.includes(actor) && !g.admins.includes(id)));
  const canMove = (from, to, id) => active(id) && from !== to && removable(from, id) &&
    (actor === id || manages(to)) && !to.members.includes(id);
  function detach(g, id) {
    g.members = g.members.filter(x => x !== id);
    g.admins = g.admins.filter(x => x !== id);
  }
  function change(action, groupId, id, value = '') {
    if (s.page !== 'family' || !active(actor) || !valid(list())) return;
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
        case 'toggle':
          g.collapsed = !g.collapsed;
          break;
        case 'up':
        case 'down': {
          if (!manages(g)) return denied();
          const ids = ordered(g), i = ids.indexOf(id), j = i + (action === 'up' ? -1 : 1);
          if (i < 0 || !ids[j] || rank(g, id) !== rank(g, ids[j])) return denied();
          [ids[i], ids[j]] = [ids[j], ids[i]];
          g.members = ids;
          g.manualOrder = true;
          message = '已调整同角色顺序';
          break;
        }
        case 'reset':
          if (!manages(g)) return denied();
          g.manualOrder = false;
          message = '已恢复同角色按年龄排序';
          break;
        case 'join':
        case 'add':
          if (!active(id) || g.members.includes(id) || (action === 'join' ? id !== actor : !manages(g))) return denied();
          g.members.push(id);
          message = `${target}已加入${title}`;
          break;
        case 'promote':
        case 'demote': {
          const promote = action === 'promote';
          if (!owner || id === actor || !g.members.includes(id) || g.admins.includes(id) === promote) return denied();
          if (promote && !active(id)) return denied();
          if (promote) g.admins.push(id);
          else {
            question = `确认撤销${target}在${title}的管理员权限？`;
            g.admins = g.admins.filter(x => x !== id);
          }
          message = promote ? '已设为管理员' : '已撤销管理员权限';
          break;
        }
        case 'transfer':
          if (!owner || id === actor || !active(id) || !g.members.includes(id)) return denied();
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
    if (message) toast(message);
  }

  const button = (action, label, danger = false) => `<button type="button" data-ga="${action}" class="${danger ? 'danger' : ''}">${label}</button>`;
  const option = (id, label, selected = false) => `<option value="${esc(id)}"${selected ? ' selected' : ''}>${esc(label)}</option>`;
  function member(g, id, index, ids) {
    const self = actor === id, owner = g.owner === id, admin = g.admins.includes(id);
    const remove = removable(g, id);
    const destinations = remove ? list().filter(to => canMove(g, to, id)) : [];
    const actions = [];
    const allowed = window.canViewHealth(id);
    if (manages(g)) {
      if (index && rank(g, ids[index - 1]) === rank(g, id)) actions.push(button('up', '↑ 上移'));
      if (index + 1 < ids.length && rank(g, ids[index + 1]) === rank(g, id)) actions.push(button('down', '↓ 下移'));
    }
    if (actor === g.owner && !owner && active(id)) {
      actions.push(admin ? button('demote', '撤销管理员', true) : button('promote', '设为管理员'), button('transfer', '转让群主'));
    }
    if (remove) actions.push(self ? button('leave', '退出群组', true) : button('remove', '移出群组', true));
    return `<div class="gm-person" data-gm="${esc(id)}">
      <div class="row">${memberAvatar(s.members[id])}<div class="grow gm-name" ${remove && !self ? 'data-hold' : ''}>${esc(name(id))}${self ? '（操作者）' : ''}<div class="small">${owner ? '群主' : admin ? '管理员' : '普通成员'}${allowed ? '' : active(id) ? ' · 概览未授权' : ' · 已锁定'}</div></div>
      ${destinations.length ? `<span class="gm-grip" data-grip aria-hidden="true">⠿ 拖动</span>` : ''}</div>
      ${allowed ? healthCard(id) : ''}
      ${actions.length ? `<div class="row">${actions.join('')}</div>` : ''}
      ${destinations.length ? `<form data-gform="move" class="row"><select name="choice" aria-label="移动${esc(name(id))}到群组">${destinations.map(to => option(to.id, to.name)).join('')}</select><button>移动到该群</button></form>` : ''}
    </div>`;
  }
  function group(g) {
    const joined = g.members.includes(actor), owner = actor === g.owner;
    const header = `<section data-group="${esc(g.id)}">
      <button class="row gm-toggle" type="button" data-ga="toggle" aria-expanded="${!g.collapsed}"><b class="grow">${esc(g.name)} · ${g.members.length} 人</b><span>${g.collapsed ? '展开 ▾' : '收起 ▴'}</span></button>`;
    if (g.collapsed) return header + '</section>';
    const available = manages(g) ? Object.keys(s.members).filter(id => active(id) && !g.members.includes(id)) : [];
    return `${header}
      ${joined ? `<div class="row"><span class="small grow">${owner ? '我是群主' : g.admins.includes(actor) ? '我是管理员' : '已加入'} · 同角色${g.manualOrder ? '手动排序' : '按可见年龄从大到小'}</span>${g.manualOrder && manages(g) ? button('reset', '恢复默认排序') : ''}</div>` + ordered(g).map((id, i, ids) => member(g, id, i, ids)).join('') : `<div class="row"><span class="small grow">群主：${esc(name(g.owner))} · 加入后可查看成员</span>${button('join', '加入群组')}</div>`}
      ${available.length ? `<form class="row gm-add" data-gform="add"><select name="choice" aria-label="选择加入${esc(g.name)}的家人">${available.map(id => option(id, name(id))).join('')}</select><button>添加成员</button></form>` : ''}
      ${owner ? `<div class="row gm-end"><span class="grow small">群主退出前须先转让群主，或解散此群。</span>${button('dissolve', '解散群组', true)}</div>` : ''}
    </section>`;
  }
  function panel() {
    if (!valid(list())) return '<div class="care"><section>无法读取群组，已保留原数据。家庭档案仍可使用。</section></div>';
    if (!active(actor)) actor = '';
    return `<style>
      .gm select{flex:1;min-width:0;max-width:100%;font:inherit;font-size:16px;padding:9px;color:var(--text);background:var(--card);border:1px solid var(--line);border-radius:12px;min-height:44px}
      .gm .gm-person,.gm .gm-add,.gm .gm-end{border-top:1px solid var(--line);margin-top:10px;padding-top:10px}
      .gm .gm-toggle{width:100%;text-align:left;background:transparent;padding:0;color:var(--text)}.gm .gm-toggle span{color:var(--accent)}
      .gm .gm-person>.row{flex-wrap:wrap}.gm .gm-name,.gm .gm-toggle b{overflow-wrap:anywhere;min-width:0}
      .gm .gm-name{padding:4px 0}.gm [data-hold],.gm-grip{-webkit-touch-callout:none;-webkit-user-select:none;user-select:none}
      .gm .gm-grip{touch-action:none;padding:12px;color:var(--accent);cursor:grab;background:var(--soft);border-radius:12px}
      .gm form{margin-top:8px}.gm button{min-height:44px}.gm .gm-over{outline:3px solid var(--accent);background:var(--soft)}
      .gm-float{pointer-events:none;position:fixed;z-index:20;transform:translate(-50%,-125%);color:white;background:#235768;border-radius:10px;padding:8px 14px;max-width:70vw;overflow-wrap:anywhere}
    </style><div class="care gm"><section><b>家庭群组 · ${list().length}</b>
      <label class="row">群组操作者（模拟）<select data-actor>${!actor ? option('', '请选择操作者', true) : ''}${Object.keys(s.members).filter(active).map(id => option(id, name(id), id === actor)).join('')}</select></label>
      <div class="small">切换身份仅预览群组权限，不会切换档案。加入或移动不会共享健康资料。选回本人即可返回档案。</div>
      ${!actor ? '</section></div>' : `
      <form class="row" data-gform="create"><input class="grow" aria-label="新群名称" name="choice" required maxlength="20" placeholder="如：爸妈照护群"><button class="main">创建群组</button></form>
      ${list().length ? '<div class="small">长按成员姓名可移出。拖动手柄至其他群卡片，或选择目标群移动。管理他人移动需有两群管理权限。</div>' : ''}
    </section>${list().map(group).join('')}</div>`}`;
  }

  const groupOf = el => el.closest('[data-group]')?.dataset.group;
  const memberOf = el => el.closest('[data-gm]')?.dataset.gm;
  appRoot.addEventListener('change', e => {
    if (!e.target.matches('.gm [data-actor]') || !active(e.target.value)) return;
    actor = e.target.value;
    toast('');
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
    const groups = panel();
    return originalFamily() + groups;
  };
  render(false);
})();
