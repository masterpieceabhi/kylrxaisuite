/**
 * English / Spanish for the self-employed pages (signup-self.html, se-payments.html).
 * Language: the choice saved as kylrx_lang (same key as the rest of the app); otherwise Spanish if the phone or
 * browser is set to Spanish, else English. The page text is translated on load and as the page changes.
 * Switching language saves the choice and reloads the page.
 */
(function () {
  var stored = null;
  try { stored = localStorage.getItem('kylrx_lang'); } catch (_) { /* private mode */ }
  var nav = (navigator.language || '').toLowerCase();
  var lang = stored === 'es' || stored === 'en' ? stored : (nav.indexOf('es') === 0 ? 'es' : 'en');
  document.documentElement.lang = lang;
  if (lang !== 'es') { addSwitch(); return; }

  // English -> Spanish. Whole-text matches for short labels; phrases (12+ characters) also match inside longer text.
  var EXACT = {
    'Home': 'Inicio', 'Sign in': 'Iniciar sesión', 'Sign out': 'Cerrar sesión', 'Back': 'Atrás', 'Onn HR': 'Onn HR',
    'Privacy': 'Privacidad', 'Terms': 'Términos', 'Help': 'Ayuda', 'and': 'y', 'Important:': 'Importante:',
    'Terms of Service': 'Términos de servicio', 'Privacy Policy': 'Política de privacidad',
    'Email': 'Correo electrónico', 'Your full name': 'Su nombre completo', 'Choose a PIN (4 to 6 digits)': 'Elija un PIN (de 4 a 6 dígitos)',
    'Type the PIN again': 'Escriba el PIN otra vez', 'I agree to the': 'Acepto los', 'Create my account': 'Crear mi cuenta',
    'Already have an account?': '¿Ya tiene una cuenta?', 'Create a company account': 'Crear una cuenta de empresa',
    'Create a self-employed account': 'Crear una cuenta de autoempleo',
    'Offline payments': 'Pagos sin banco', 'Record money you receive outside the app': 'Registre el dinero que recibe fuera de la aplicación',
    '1. Set up your business': '1. Configure su negocio', 'Your legal name': 'Su nombre legal',
    'Business name you want to use (optional)': 'Nombre del negocio que quiere usar (opcional)', 'State you work in': 'Estado donde trabaja',
    'Legal setup': 'Tipo legal', 'Sole proprietor (no EIN yet)': 'Propietario único (sin EIN todavía)', 'Single-member LLC': 'LLC de un solo miembro',
    'Other': 'Otro', 'What you do, in your own words': 'A qué se dedica, con sus propias palabras', 'Suggest my category': 'Sugerir mi categoría',
    'Phone (optional)': 'Teléfono (opcional)', 'Email (optional)': 'Correo electrónico (opcional)',
    'I understand I must check my business name with my state before using it officially.': 'Entiendo que debo consultar el nombre de mi negocio con mi estado antes de usarlo oficialmente.',
    'EIN (optional)': 'EIN (opcional)',
    'Leave the EIN empty if you do not have one yet. You can add it later. Never enter a Social Security number here.': 'Deje el EIN vacío si todavía no tiene uno. Puede agregarlo después. Nunca escriba aquí un número de Seguro Social.',
    '5. Year-end summary (owner)': '5. Resumen de fin de año (dueño)',
    'Paid items per customer for the year. Only a yes or no is kept for each customer\'s W-9, never a tax number. Customers paid at or above the reporting amount need a Form 1099-NEC. Confirm the amount for the tax year with your tax preparer.': 'Artículos pagados por cliente en el año. Solo se guarda un sí o no del formulario W-9 de cada cliente, nunca un número de impuestos. Los clientes que pagaron el monto de reporte o más necesitan un Formulario 1099-NEC. Confirme el monto para el año fiscal con su contador.',
    'Year': 'Año', 'Load': 'Cargar', 'Customer': 'Cliente', 'Paid total': 'Total pagado', 'Items': 'Artículos', 'W-9 on file': 'W-9 en archivo', '1099': '1099',
    'Needs 1099 · W-9 on file': 'Necesita 1099 · W-9 en archivo', 'Needs 1099 · get W-9': 'Necesita 1099 · pida el W-9', 'Under the amount': 'Por debajo del monto', 'Saved': 'Guardado',
    'Create my business': 'Crear mi negocio', 'Your business': 'Su negocio', '2. Record a payment': '2. Registrar un pago',
    'Customer or job': 'Cliente o trabajo', 'Amount ($)': 'Monto ($)', 'Date': 'Fecha', 'How it was paid (optional)': 'Cómo se pagó (opcional)',
    'Not sure yet': 'Todavía no lo sé', 'Cash': 'Efectivo', 'Check': 'Cheque', 'Zelle': 'Zelle', 'Venmo': 'Venmo', 'Cash App': 'Cash App',
    'Note (optional)': 'Nota (opcional)', 'Already paid': 'Ya pagado', 'Add': 'Agregar',
    '3. Items this month': '3. Artículos de este mes', 'Month': 'Mes', 'Amount': 'Monto', 'Status': 'Estado', 'Note': 'Nota',
    'Paid': 'Pagado', 'Not paid': 'No pagado', 'Not paid yet': 'Aún no pagado', 'Mark paid': 'Marcar pagado', 'Mark not paid': 'Marcar no pagado',
    'Add a note': 'Agregar una nota', 'Recorded': 'Registrado', 'Confirmed': 'Confirmado', 'Disputed': 'Disputado',
    '4. Payment handler (optional)': '4. Encargado de pagos (opcional)', 'Their sign-in email': 'Su correo para iniciar sesión',
    'Add handler': 'Agregar encargado', 'Remove': 'Quitar', 'Create my business': 'Crear mi negocio',
    'Saved': 'Guardado', 'Note saved': 'Nota guardada', 'Payment saved.': 'Guardado.', 'General small business': 'Pequeño negocio general',
    'matched:': 'coincide:', 'no specific match; you can change this later': 'sin coincidencia específica; puede cambiarlo después',
    'None of these: general small business': 'Ninguna de estas: pequeño negocio general',
    'Your business gets a reference number made by the app. It is not a tax number. The app does not store your date of birth, driver\'s license or Social Security number.':
      'Su negocio recibe un número de referencia creado por la aplicación. No es un número de impuestos. La aplicación no guarda su fecha de nacimiento, licencia de conducir ni número de Seguro Social.',
    'No bank account is needed. Cash, check, Zelle, Venmo and Cash App payments are recorded here. Your business reference is made by the app, not a tax number.':
      'No necesita cuenta bancaria. Aquí se registran los pagos en efectivo, con cheque, Zelle, Venmo y Cash App. La referencia de su negocio la crea la aplicación, no es un número de impuestos.',
    'Just mark each item paid or not paid. The app does not check your bank or payment apps.':
      'Solo marque cada artículo como pagado o no pagado. La aplicación no revisa su banco ni sus aplicaciones de pago.',
    'A handler can add items and mark them paid or not paid for you. They cannot change your business details or add other handlers. You can remove them at any time.':
      'Un encargado puede agregar artículos y marcarlos como pagados o no pagados por usted. No puede cambiar los datos de su negocio ni agregar otros encargados. Puede quitarlo en cualquier momento.',
    'For a small business with no company, no EIN and no bank needed': 'Para un negocio pequeño sin empresa, sin EIN y sin banco',
    'You sign in with your email and this PIN. Do not use a number repeated like 1111 or a run like 1234.':
      'Inicia sesión con su correo y este PIN. No use un número repetido como 1111 ni una secuencia como 1234.',
    'this app does not register your business name. Before you use a business name officially, check it with your state\'s business filing office. Set up your business name after you sign in.':
      'esta aplicación no registra el nombre de su negocio. Antes de usar un nombre de negocio oficialmente, consúltelo con la oficina de registro de empresas de su estado. Configure el nombre de su negocio después de iniciar sesión.',
    '. Hiring a team or have a company?': '. ¿Contrata personal o tiene una empresa?',
    '&larr; Back': '← Atrás',
    'Self-employed sign up | Onn HR': 'Registro de autoempleo | Onn HR', 'Offline payments | Onn HR': 'Pagos sin banco | Onn HR'
  };
  // matched inside longer text (dynamic messages built by the page)
  var PHRASES = {
    'Tax forms: off until a tax number is added. Tracking still works.': 'Formularios de impuestos: desactivados hasta agregar un número de impuestos. El registro sigue funcionando.',
    'Tax forms: on': 'Formularios de impuestos: activados',
    'You are the owner of this business': 'Usted es el dueño de este negocio',
    'You are a payment handler for this business': 'Usted es encargado de pagos de este negocio',
    'ID check:': 'Verificación de identidad:', 'not started': 'no iniciada', 'sole proprietor': 'propietario único',
    'Business created. Your reference is': 'Negocio creado. Su referencia es',
    'can add items and mark them paid': 'puede agregar artículos y marcarlos como pagados',
    'describe what you do (at least 3 characters)': 'describa a qué se dedica (al menos 3 caracteres)',
    'Your business gets a reference number': 'Su negocio recibe un número de referencia',
    'Record money you receive outside the app': 'Registre el dinero que recibe fuera de la aplicación'
  };
  var PLACEHOLDER = {
    'For example: I run a taco truck at lunch, or I fix tires in my driveway': 'Por ejemplo: vendo tacos al mediodía, o arreglo llantas en mi entrada',
    'For example: paid in cash on Friday': 'Por ejemplo: pagó en efectivo el viernes', 'Business name you want to use (optional)': 'Nombre del negocio que quiere usar (opcional)',
    'Your legal name': 'Su nombre legal', 'Your full name': 'Su nombre completo'
  };

  function tr(s) {
    var k = s.trim();
    if (!k) return s;
    if (Object.prototype.hasOwnProperty.call(EXACT, k)) return s.replace(k, EXACT[k]);
    var out = s;
    Object.keys(PHRASES).forEach(function (en) { if (out.indexOf(en) !== -1) out = out.split(en).join(PHRASES[en]); });
    return out;
  }
  function translateTree(root) {
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    var n; while ((n = w.nextNode())) {
      var p = n.parentNode && n.parentNode.nodeName;
      if (p === 'SCRIPT' || p === 'STYLE') continue;
      var v = tr(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v;
    }
    if (root.querySelectorAll) root.querySelectorAll('[placeholder],[aria-label],[title]').forEach(function (el) {
      ['placeholder', 'aria-label', 'title'].forEach(function (a) {
        var v = el.getAttribute(a); if (v && PLACEHOLDER[v]) el.setAttribute(a, PLACEHOLDER[v]);
        else if (v && EXACT[v]) el.setAttribute(a, EXACT[v]);
      });
    });
  }
  function init() {
    document.title = tr(document.title);
    translateTree(document.body);
    addSwitch();
    new MutationObserver(function (muts) {
      muts.forEach(function (m) {
        m.addedNodes.forEach(function (n) { if (n.nodeType === 1) translateTree(n); else if (n.nodeType === 3) n.nodeValue = tr(n.nodeValue); });
        if (m.type === 'characterData' && m.target.nodeValue) { var v = tr(m.target.nodeValue); if (v !== m.target.nodeValue) m.target.nodeValue = v; }
      });
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();

  function addSwitch() {
    var bar = document.querySelector('.se-bar'); if (!bar) return;
    var wrap = document.createElement('span'); wrap.style.cssText = 'display:inline-flex;gap:4px;margin-left:8px';
    ['en', 'es'].forEach(function (code) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = code.toUpperCase();
      b.setAttribute('aria-label', code === 'en' ? 'English' : 'Español');
      b.style.cssText = 'padding:4px 8px;border-radius:8px;border:1px solid #dbe4ff;' + (code === lang ? 'background:#3b0764;color:#fff' : 'background:#fff');
      b.onclick = function () { try { localStorage.setItem('kylrx_lang', code); } catch (_) {} location.reload(); };
      wrap.appendChild(b);
    });
    bar.appendChild(wrap);
  }
})();
