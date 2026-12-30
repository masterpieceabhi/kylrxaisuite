/* Employee inner pages: gives each action button an icon from its label (English or Spanish).
   Loaded only by pages with <body class="emp">. Looks at buttons again when the page changes, so buttons added later also get icons.
   The icon is shown by employee-pages.css through the data-ic attribute. Text is never changed. */
(function () {
  // Inside the home sheet: mark the page, and let a link back to Home close the sheet instead of loading Home inside it
  if (new URLSearchParams(location.search).get('embed') === '1') {
    document.documentElement.classList.add('embedded');
    // Report this page's height so the sheet fits it (pages without the shared nav script, such as Help)
    const sendHeight = () => window.parent.postMessage({ type: 'onn-sheet-height', height: Math.ceil(document.documentElement.scrollHeight) }, location.origin);
    if (window.ResizeObserver) new ResizeObserver(sendHeight).observe(document.body);
    window.addEventListener('load', sendHeight);
    sendHeight();
    // No clock-in links inside the sheet: keep the words, drop the link
    document.querySelectorAll('a[href="punch.html"]').forEach((a) => { if (a.classList.contains('back')) { a.remove(); return; } const t = document.createElement('span'); t.textContent = a.textContent; a.replaceWith(t); });
    document.addEventListener('click', (e) => {
      const a = e.target.closest && e.target.closest('a[href]');
      if (a && a.getAttribute('href') === 'us-home.html') {
        e.preventDefault();
        window.parent.postMessage({ type: 'onn-close-sheet' }, location.origin);
      }
    });
  }
  const RULES = [
    [/cancel|cancelar|no, |not now|close|cerrar|dismiss/i, '✕'],
    [/delete|remove|eliminar|quitar|borrar|trash/i, '🗑'],
    [/download|descargar/i, '⬇'],
    [/upload|subir|attach|adjunt|choose file|elegir/i, '⬆'],
    [/print|imprimir/i, '🖨'],
    [/save|guardar/i, '💾'],
    [/edit|change|cambiar|editar/i, '✎'],
    [/add|new|nuevo|agregar|añadir|create|crear/i, '＋'],
    [/sign out|log out|salir|cerrar sesión/i, '⎋'],
    [/send|submit|enviar|request|solicitar|sign|firm/i, '➤'],
    [/password|contraseña|clave/i, '🔑'],
    [/search|buscar|find|look up/i, '⌕'],
    [/load|refresh|cargar|actualizar|reload|retry|reintentar/i, '↻'],
    [/back|volver|return|regresar/i, '‹'],
    [/next|continue|siguiente|continuar|continue/i, '›'],
    [/yes|confirm|approve|accept|aprobar|confirmar|aceptar|done|listo/i, '✓'],
    [/view|ver|open|abrir|see/i, '👁'],
    [/copy|copiar/i, '⧉'],
    [/call|llamar|phone|teléfono/i, '✆'],
    [/clock|punch|reloj|fichar/i, '⏱'],
  ];
  function iconFor(text) {
    for (const [re, icon] of RULES) if (re.test(text)) return icon;
    return '•';
  }
  function mark(root) {
    root.querySelectorAll('button').forEach((b) => {
      if (b.closest('.lang, .onn-bar, .tabbar')) return;
      const label = (b.textContent || b.getAttribute('aria-label') || '').trim();
      if (!label) return;
      // Arrow-only buttons (‹ ›) already show their own symbol: leave them alone.
      if (label.length <= 2 && !/[a-zA-Z\u00C0-\u024F]/.test(label)) { delete b.dataset.ic; return; }
      const icon = iconFor(label);
      if (b.dataset.ic !== icon) b.dataset.ic = icon;
    });
  }
  let queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; mark(document); });
  }
  function start() {
    mark(document);
    new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
