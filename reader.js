// Local-only attachment viewer. PDF.js legacy build is loaded only for PDFs.
(() => {
  'use strict';
  const base = new URL('./pdfjs/', document.currentScript?.src || document.baseURI).href;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
  let closeCurrent;

  window.openReader = function openReader(files, startIndex = 0) {
    if (!files?.length) return;
    closeCurrent?.();
    const dialog = document.createElement('dialog');
    dialog.id = 'attachmentReader';
    dialog.setAttribute('aria-label', '资料阅读器');
    dialog.innerHTML = `<style>
      #attachmentReader{box-sizing:border-box;position:fixed;inset:0;width:100%;height:100%;height:100dvh;max-width:none;max-height:none;margin:0;border:none;overflow:hidden;background:#101924;color:white;z-index:2147483647;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);font:15px/1.35 system-ui,sans-serif;font-variant-numeric:tabular-nums;overscroll-behavior:none}
      #attachmentReader[open]{display:flex;flex-direction:column}
      #attachmentReader::backdrop{background:#101924}
      #attachmentReader .arBar{display:flex;align-items:center;justify-content:center;gap:8px;padding:5px 8px;flex:none;white-space:nowrap}
      #attachmentReader .arName{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis}
      #attachmentReader button{margin:0;background:#2b3949;color:white;font:inherit;font-weight:600;min-width:44px;min-height:44px;border:none;padding:0 10px;border-radius:12px;cursor:pointer}
      #attachmentReader button:disabled{opacity:.38;cursor:default}
      #attachmentReader .arClose{background:#c2f2e6;color:#103c37}
      #attachmentReader .arView{position:relative;overflow:hidden;flex:1;min-height:0;background:#080e16;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;display:grid;place-items:center;text-align:center}
      #attachmentReader .arView>*{position:absolute;max-width:none;max-height:none;pointer-events:none;transform-origin:center}
      #attachmentReader .arCount{text-align:center;min-width:62px}
      #attachmentReader [hidden]{display:none}
      @media(max-height:480px) and (min-width:560px){#attachmentReader .arTools{display:flex;justify-content:space-evenly}}
    </style>
    <div class="arBar"><strong class="arName"></strong><button class="arClose" autofocus>关闭</button></div>
    <div class="arView"></div>
    <div class="arTools">
      <div class="arBar"><button class="arPrev"></button><span class="arCount" aria-live="polite"></span><button class="arNext"></button></div>
      <div class="arBar"><button class="arMinus" aria-label="缩小">−</button><span class="arCount"></span><button class="arPlus" aria-label="放大">＋</button><button class="arFit">复位</button></div>
    </div>`;
    const find = suffix => dialog.querySelector('.ar' + suffix);
    const view = find('View'), prev = find('Prev'), next = find('Next');
    const minus = find('Minus'), plus = find('Plus'), fit = find('Fit');
    const [count, percent] = dialog.querySelectorAll('.arCount');
    const root = document.documentElement, body = document.body;
    const origin = { left: window.scrollX, top: window.scrollY, behavior: 'instant' };
    const focus = document.activeElement;
    const saved = [root.style.overflow, body.style.position, body.style.top, body.style.width];
    root.style.overflow = 'hidden';
    Object.assign(body.style, {position:'fixed', top:`${-origin.top}px`, width:'100%'});
    body.append(dialog);
    if (dialog.showModal) dialog.showModal();
    else dialog.setAttribute('open', '');

    let index = clamp(Math.trunc(startIndex) || 0, 0, files.length - 1);
    let pdf, loading, rendering, url, media, aspect, width, height;
    let generation = 0, page = 1, scale = 1, x = 0, y = 0;
    const points = new Map();
    const isPdf = file => file.blob?.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    const allPhotos = !files.some(isPdf);
    function updateNav() {
      const total = pdf?.numPages || 1;
      const label = allPhotos ? '张' : '份';
      const fileNo = `${index + 1} / ${files.length} ${label}`;
      const name = files[index].name || '资料';
      find('Name').textContent = pdf && files.length > 1 ? `${fileNo} · ${name}` : name;
      count.textContent = pdf ? `${page} / ${total} 页` : fileNo;
      prev.textContent = '上一' + (page > 1 ? '页' : label);
      next.textContent = '下一' + (page < total ? '页' : label);
      prev.disabled = index === 0 && page === 1;
      next.disabled = index === files.length - 1 && page === total;
      if (pdf && prev.disabled) prev.textContent = '上一页';
      if (pdf && next.disabled) next.textContent = '下一页';
      count.parentElement.hidden = !pdf && files.length === 1 && !isPdf(files[index]);
    }
    function paint() {
      minus.disabled = fit.disabled = !media || scale === 1;
      plus.disabled = !media || scale === 6;
      percent.textContent = `${Math.round(scale * 100)}%`;
      if (!media) return;
      const dx = Math.max(0, (width * scale - view.clientWidth) / 2);
      const dy = Math.max(0, (height * scale - view.clientHeight) / 2);
      x = clamp(x, -dx, dx);
      y = clamp(y, -dy, dy);
      media.style.transform = `translate(${x}px,${y}px) scale(${scale})`;
    }
    function reset() {
      points.clear();
      scale = 1; x = y = 0;
      if (media) {
        width = Math.min(view.clientWidth, view.clientHeight * aspect);
        height = width / aspect;
        Object.assign(media.style, {width:`${width}px`, height:`${height}px`, left:`${(view.clientWidth-width)/2}px`, top:`${(view.clientHeight-height)/2}px`});
      }
      paint();
    }
    const observer = new ResizeObserver(reset);
    observer.observe(view);
    function zoom(value, from = {x:0,y:0}, to = from) {
      const target = clamp(value, 1, 6);
      x = to.x + (x - from.x) * target / scale;
      y = to.y + (y - from.y) * target / scale;
      scale = target;
      paint();
    }
    fit.onclick = reset;
    plus.onclick = () => zoom(scale * 1.5);
    minus.onclick = () => zoom(scale / 1.5);
    const center = e => {
      const r = view.getBoundingClientRect();
      return {x:e.clientX-r.left-r.width/2, y:e.clientY-r.top-r.height/2};
    };
    function gesture() {
      const [a,b] = points.values();
      if (!b) return {...a, distance:1};
      return {x:(a.x+b.x)/2, y:(a.y+b.y)/2, distance:Math.max(1, Math.hypot(a.x-b.x, a.y-b.y))};
    }
    view.onpointerdown = e => {
      if (!media || points.size >= 2 || e.button !== 0) return;
      view.setPointerCapture(e.pointerId);
      points.set(e.pointerId, center(e));
    };
    view.onpointermove = e => {
      if (!points.has(e.pointerId)) return;
      const before = gesture();
      points.set(e.pointerId, center(e));
      const after = gesture();
      zoom(scale * after.distance / before.distance, before, after);
    };
    view.onpointerup = view.onpointercancel = view.onlostpointercapture = e => points.delete(e.pointerId);
    for (const event of ['gesturestart','gesturechange','touchmove']) {
      view.addEventListener(event, e => e.preventDefault(), {passive:false});
    }
    view.addEventListener('wheel', e => {
      e.preventDefault();
      if (media) zoom(scale * Math.exp(-e.deltaY / 400), center(e));
    }, {passive:false});

    function clearPage() {
      generation++;
      rendering?.cancel();
      rendering = null;
      if (media?.tagName === 'CANVAS') media.width = media.height = 0;
      media = null;
      if (url) URL.revokeObjectURL(url);
      url = null;
      view.textContent = '正在读取…';
      reset();
    }
    function clearFile() {
      clearPage();
      loading?.destroy().catch(() => {});
      loading = pdf = null;
    }
    async function show(newFile, target = 1) {
      if (newFile) clearFile(); else clearPage();
      const token = generation;
      page = Math.max(1, target);
      updateNav();
      const file = files[index];
      try {
        let node;
        if (!isPdf(file)) {
          node = new Image();
          node.alt = file.name || '照片';
          url = URL.createObjectURL(file.blob);
          node.src = url;
          await node.decode();
          if (token !== generation) return;
          aspect = node.naturalWidth / node.naturalHeight;
        } else {
          if (!pdf) {
            const lib = await import(base + 'pdf.min.mjs');
            if (token !== generation) return;
            lib.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs';
            const data = await file.blob.arrayBuffer();
            if (token !== generation) return;
            loading = lib.getDocument({data, isEvalSupported:false, disableFontFace:true,
              cMapUrl:base+'cmaps/', cMapPacked:true, standardFontDataUrl:base+'standard_fonts/'});
            const doc = await loading.promise;
            if (token !== generation) return;
            pdf = doc;
            if (target < 0) page = pdf.numPages;
            updateNav();
          }
          const sheet = await pdf.getPage(page);
          if (token !== generation) return;
          const size = sheet.getViewport({scale:1});
          aspect = size.width / size.height;
          // Keep a single bounded backing canvas, including on high-DPI iPhones.
          const resolution = Math.min(2600 / Math.max(size.width,size.height), Math.sqrt(4200000 / (size.width * size.height)));
          const viewport = sheet.getViewport({scale:resolution});
          node = document.createElement('canvas');
          node.width = Math.ceil(viewport.width);
          node.height = Math.ceil(viewport.height);
          node.setAttribute('aria-label', `第 ${page} 页`);
          rendering = sheet.render({canvasContext:node.getContext('2d'), viewport});
          try { await rendering.promise; } finally { sheet.cleanup(); }
          if (token !== generation) return;
          rendering = null;
        }
        media = node;
        view.replaceChildren(media);
        reset();
      } catch (error) {
        if (token !== generation) return;
        rendering = null;
        if (!pdf) page = 1;
        updateNav();
        view.textContent = error.name === 'PasswordException' ? '此 PDF 已加密，请先解除密码保护。' : '无法读取，请检查文件格式或文件是否完整。';
      }
    }
    function turn(step) {
      if (pdf && page + step >= 1 && page + step <= pdf.numPages) return show(false, page + step);
      if (index + step < 0 || index + step >= files.length) return;
      index += step;
      show(true, step < 0 && isPdf(files[index]) ? -1 : 1);
    }
    prev.onclick = () => turn(-1);
    next.onclick = () => turn(1);
    dialog.onkeydown = e => {
      if (e.key === 'ArrowLeft') prev.click();
      if (e.key === 'ArrowRight') next.click();
    };
    function close() {
      if (closeCurrent !== close) return;
      closeCurrent = null;
      observer.disconnect();
      clearFile();
      dialog.close?.();
      dialog.remove();
      [root.style.overflow, body.style.position, body.style.top, body.style.width] = saved;
      focus?.focus({preventScroll:true});
      window.scrollTo(origin);
    }
    closeCurrent = find('Close').onclick = close;
    dialog.oncancel = e => { e.preventDefault(); close(); };
    dialog.onclose = close;
    show(true);
  };
})();
