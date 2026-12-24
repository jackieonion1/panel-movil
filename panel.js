// La página del móvil: lee GitHub con la llave del dueño, enseña lo que le toca y el buzón, y escribe sus respuestas como comentarios.
// Todo lo que viene de fuera se pinta como texto (crea() nunca recibe HTML). La llave solo sale de aquí en la cabecera de pide().
import { adjuntosDe, bloques, comentario, DE_AVISO, DE_SIEMPRE, dependeDe, enLinea, leeAviso, leeRespuesta, pregunta, vigente } from './leer.js';

const API = 'https://api.github.com', LLAVES = 'https://github.com/settings/personal-access-tokens', ESPERAS = [15, 30, 60, 120, 300], VALE = 4.5 * 60000; // lo que dura una imagen firmada, con margen
const $ = (id) => document.getElementById(id);
const crea = (t, p = {}, ...h) => { const e = Object.assign(document.createElement(t), p); e.append(...h.flat().filter((x) => x != null && x !== '')); return e; };
const boton = (textContent, onclick, className = '') => crea('button', { type: 'button', textContent, onclick, className });
const fuera = (href, textContent, className = '') => crea('a', { href, textContent, className, target: '_blank', rel: 'noopener noreferrer' });

// --- Lo que se guarda en este navegador: la llave, lo que se está escribiendo, lo que falta por enviar y lo último leído ---
const caja = {
  lee(k, si = null) { try { return JSON.parse(localStorage.getItem('panel-movil:' + k)) ?? si; } catch { return si; } },
  pon(k, v) { try { localStorage.setItem('panel-movil:' + k, JSON.stringify(v)); return true; } catch { return false; } },
  quita(k) { localStorage.removeItem('panel-movil:' + k); },
  vacia() { for (const k of Object.keys(localStorage)) if (k.startsWith('panel-movil:')) localStorage.removeItem(k); }
};
const borrador = (sitio) => caja.lee('borradores', {})[sitio] || null, cola = () => caja.lee('cola', []);
const ponBorrador = (sitio, b) => { const t = caja.lee('borradores', {}); if (b) t[sitio] = b; else delete t[sitio]; return caja.pon('borradores', t); };
const enCola = (sitio) => cola().find((x) => x.sitio === sitio) || null;

let llave = caja.lee('llave', ''), repo = caja.lee('repo', ''), datos = null, leido = 0, leyendo = null, fallo = null, vista = 'para', abierta = 0, corrige = '', firma = '', cerradas = new Set(), fallos = 0, reloj = 0;

// --- GitHub ---
class Fallo extends Error { constructor(que, texto, codigo = 0) { super(texto); this.que = que; this.codigo = codigo; } }
const SIN_RED = 'Sin conexión con GitHub. Lo que contestes se guarda aquí y sale solo cuando vuelva.';

/** Con `aMedias`, vale lo que haya contestado aunque alguna parte falle (una tarea que ya no existe). */
async function pide(ruta, cuerpo, aMedias = false) {
  let r, j; const con = llave;
  try {
    r = await fetch(API + ruta, { method: cuerpo ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + llave, Accept: 'application/vnd.github+json', ...(cuerpo && { 'Content-Type': 'application/json' }) }, body: cuerpo && JSON.stringify(cuerpo),
      credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(30000) });
    j = await r.json();
  } catch { if (con === llave) throw new Fallo('red', SIN_RED); }
  if (con !== llave) throw new Fallo('cambio', ''); // la han borrado o cambiado mientras: lo que llegue ya no vale, ni se guarda
  if (aMedias && r.ok && j?.data?.repository) return j;
  const dice = String(j?.message || j?.errors?.[0]?.message || ''), tipo = j?.errors?.[0]?.type;
  if (r.status === 401) throw new Fallo('llave', 'GitHub no acepta la llave: ha caducado, se ha borrado o está mal copiada. Crea otra y pégala aquí.', 401);
  if (r.status === 429 || tipo === 'RATE_LIMITED' || /rate limit/i.test(dice)) {
    const hasta = +r.headers.get('X-RateLimit-Reset') * 1000;
    throw new Fallo('limite', `GitHub pide esperar un poco${hasta > Date.now() ? ', hasta las ' + hora(hasta) : ''}. No se pierde nada.`, 429);
  }
  if (r.status >= 500) throw new Fallo('red', 'GitHub no responde bien ahora mismo. Lo que escribas se guarda aquí y sale solo.', r.status);
  if (r.status === 403 || tipo === 'FORBIDDEN') throw new Fallo('permiso', 'A la llave le falta permiso. En «Issues» tiene que poner «Read and write».', 403);
  if (r.status === 404 || tipo === 'NOT_FOUND') throw new Fallo('repo', `La llave no ve «${repo}». Mira que el nombre esté bien escrito y que la llave incluya ese repositorio.`, 404);
  if (!r.ok || j?.errors) throw new Fallo('otro', 'GitHub no lo admite: ' + (dice.slice(0, 160) || r.status), r.status);
  return j;
}

const COMENTARIO = 'databaseId url body bodyHTML createdAt isMinimized';
const LEE = `query($cuenta:String!,$repo:String!){repository(owner:$cuenta,name:$repo){
 tuyas:issues(first:100,states:OPEN,labels:["para:dueno","atencion:decide"],orderBy:{field:CREATED_AT,direction:DESC}){nodes{number title body labels(first:20){nodes{name}} comments(last:50){nodes{${COMENTARIO}}}}}
 buzon:issues(first:1,states:OPEN,labels:["buzon"],orderBy:{field:CREATED_AT,direction:ASC}){nodes{number body comments(last:50){nodes{${COMENTARIO} reactionGroups{content viewerHasReacted}}}}}}}`;

/** Lee todo de una vez. Si ya se está leyendo, espera a esa misma lectura. No falla: deja el motivo en `fallo`. */
function lee() {
  if (leyendo) return leyendo;
  leyendo = (async () => {
    try {
      const [cuenta, nombre] = repo.split('/'), variables = { cuenta, repo: nombre }, d = (await pide('/graphql', { query: LEE, variables })).data.repository;
      const abiertas = new Set(d.tuyas.nodes.map((i) => i.number)), dudas = [...new Set(d.tuyas.nodes.flatMap((i) => dependeDe(i.body)))].filter((n) => !abiertas.has(n) && !cerradas.has(n));
      if (dudas.length) { // las preguntas sobre algo sin acabar aún no le tocan: hay que saber si sigue abierto
        const j = await pide('/graphql', { query: `query($cuenta:String!,$repo:String!){repository(owner:$cuenta,name:$repo){${dudas.map((n) => `i${n}:issue(number:${n}){state}`).join(' ')}}}`, variables }, true);
        for (const n of dudas) if (j.data?.repository?.['i' + n]?.state === 'OPEN') abiertas.add(n); else cerradas.add(n);
      }
      datos = { tuyas: d.tuyas.nodes, buzon: d.buzon.nodes[0] || null, abiertas: [...abiertas] }; leido = Date.now(); fallo = null;
      recuerda();
    } catch (x) { if (!(x instanceof Fallo)) console.error('leer:', x.name); fallo = x instanceof Fallo ? x : new Fallo('otro', 'No entiendo lo que ha contestado GitHub.'); }
    leyendo = null; if (fallo?.que === 'cambio') { fallo = null; return llave ? lee() : undefined; }
    pinta();
    if (!fallo) await vacia();
  })();
  cabecera(); return leyendo;
}
/** Lo último leído, para poder abrir sin red. Sin las direcciones firmadas, que caducan. */
function recuerda() { caja.pon('ultimo', { leido, datos: JSON.parse(JSON.stringify(datos, (k, v) => (k === 'bodyHTML' ? undefined : v))) }); }

// --- Lo leído, ya entendido ---
const siempre = () => { try { const l = JSON.parse(/<!-- panel siempre=(\[.*?\]) -->/.exec(datos.buzon?.body || '')[1]); return l.length && l.every((x) => typeof x === 'string') ? l : DE_SIEMPRE; } catch { return DE_SIEMPRE; } };
const sitioDe = (t, p) => `${t.n}/${t.ficha}/${p.id}`;
const faltan = (t) => t.partes.filter((p) => !p.respuesta && !enCola(sitioDe(t, p))).length;
function preguntas() {
  if (!datos) return [];
  const abiertas = new Set(datos.abiertas), opciones = siempre();
  return datos.tuyas.map((i) => pregunta(i, (n) => abiertas.has(n), opciones)).filter(Boolean).sort((a, b) => b.mira - a.mira || a.n - b.n);
}
function avisos() {
  const vistos = caja.lee('vistos', []);
  return (datos?.buzon?.comments.nodes || []).map(leeAviso).filter(Boolean).map((a) => ({ ...a, visto: a.visto || vistos.includes(a.n) })).reverse();
}

// --- Enviar: primero se apunta aquí y luego sale. Si se corta, se mira si llegó antes de volver a mandarlo ---
function encola(sitio, r) {
  const antes = enCola(sitio), item = { ...r, sitio, id: crypto.randomUUID().replaceAll('-', '').slice(0, 10), fecha: Date.now(), intentada: false, fallo: '', mias: antes ? [...antes.mias, antes.id] : [] };
  return caja.pon('cola', [...cola().filter((x) => x.sitio !== sitio), item]) && item;
}
const cambia = (id, c) => caja.pon('cola', cola().map((x) => (x.id === id ? { ...x, ...c } : x))), saca = (id) => caja.pon('cola', cola().filter((x) => x.id !== id));
/** Añade a lo leído un comentario recién escrito, para no volver a preguntarlo todo. */
function apunta(n, c) {
  const i = datos && (datos.tuyas.find((x) => x.number === n) || (datos.buzon?.number === n && datos.buzon));
  if (i && !i.comments.nodes.some((x) => x.databaseId === c.id)) { i.comments.nodes.push({ databaseId: c.id, url: c.html_url, body: c.body, createdAt: c.created_at }); recuerda(); }
}

let enviando = null;
function vacia() { return enviando ||= (navigator.locks ? navigator.locks.request('panel-movil-envio', vaciaYa) : vaciaYa()).finally(() => { enviando = null; }); }
async function vaciaYa() {
  clearTimeout(reloj); let corte = false;
  for (const { id } of cola()) {
    const x = cola().find((y) => y.id === id); if (!x || x.adelantada) continue;
    try {
      if (x.intentada || Date.now() - x.fecha > 60000) { // puede que llegara, o que mientras se haya contestado desde otro sitio
        const nuevos = await pide(`/repos/${repo}/issues/${x.n}/comments?per_page=100&since=${new Date(x.fecha - 3600000).toISOString()}`);
        const ya = nuevos.find((c) => leeRespuesta(c)?.id === x.id);
        if (ya) { saca(x.id); apunta(x.n, ya); continue; }
        const otra = vigente(nuevos.map((c) => ({ body: c.body, databaseId: c.id, createdAt: c.created_at })), x.ficha, { id: x.parte, titulo: x.parteTitulo });
        if (otra && otra.n > x.sobre && !x.mias.includes(otra.id)) { apunta(x.n, nuevos.find((c) => c.id === otra.n)); cambia(x.id, { adelantada: true }); continue; }
      }
      if (!cola().some((y) => y.id === id)) continue; // la ha cambiado mientras se miraba
      cambia(x.id, { intentada: true, fallo: '' });
      const c = await pide(`/repos/${repo}/issues/${x.n}/comments`, { body: comentario(x) });
      saca(x.id); apunta(x.n, c);
    } catch (e) {
      if (!(e instanceof Fallo)) throw e;
      if (e.que === 'cambio') return;
      cambia(x.id, { fallo: e.que === 'red' ? 'Sale sola en cuanto haya conexión.' : e.message });
      if (e.que !== 'red' && e.que !== 'otro') fallo = e;
      corte = true; if (e.que !== 'otro') break;
    }
  }
  for (const n of caja.lee('vistos', [])) {
    if (corte) break;
    try { await pide(`/repos/${repo}/issues/comments/${n}/reactions`, { content: 'eyes' }); } catch (e) { if (e.que === 'cambio') return; if (e.que !== 'repo' && e.que !== 'otro') { corte = true; if (e.que !== 'red') fallo = e; break; } }
    caja.pon('vistos', caja.lee('vistos', []).filter((y) => y !== n));
    const c = datos?.buzon?.comments.nodes.find((y) => y.databaseId === n); if (c) { c.reactionGroups = [{ content: 'EYES', viewerHasReacted: true }]; recuerda(); }
  }
  fallos = corte ? fallos + 1 : 0;
  if (corte) reloj = setTimeout(() => { if (!document.hidden) vacia(); }, ESPERAS[Math.min(fallos, ESPERAS.length) - 1] * 1000);
  pinta();
}

// --- Pintar ---
const hora = (f) => new Date(f).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' }), cuando = (f) => new Date(f).toLocaleString('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const linea = (t) => enLinea(t).map((x) => (x.k === 'a' ? fuera(x.url, x.t) : x.k ? crea(x.k, { textContent: x.t }) : x.t));
const texto = (trozos) => crea('div', { className: 'texto' }, trozos.map((b) => (b.k === 'p' ? crea('p', {}, linea(b.t)) : b.k === 'h' ? crea('h3', {}, linea(b.t)) : b.k === 'ul' ? crea('ul', {}, b.li.map((x) => crea('li', {}, linea(x))))
  : crea('div', { className: 'tabla' }, crea('table', {}, b.filas.map((f, i) => crea('tr', {}, f.map((c) => crea(i ? 'td' : 'th', {}, linea(c))))))))));

function cabecera() {
  const a = $('arriba');
  if (!llave) return a.replaceChildren();
  if (abierta || vista === 'ajustes') return a.replaceChildren(boton(vista === 'buzon' ? '‹ Buzón' : '‹ Para ti', atras));
  const act = boton(leyendo ? 'Leyendo…' : 'Actualizar', () => lee()); act.disabled = !!leyendo; act.setAttribute('aria-busy', !!leyendo);
  a.replaceChildren(crea('span', { textContent: leido ? `Leído a las ${hora(leido)}` : '' }), act, boton('Ajustes', () => ve('ajustes')));
}
function pinta(entera = false) {
  if (!llave) { firma = ''; $('abajo').hidden = true; cabecera(); return $('hoja').replaceChildren(...entrada()); }
  const lista = preguntas(), avs = avisos(), t = abierta && lista.find((x) => x.n === abierta);
  cabecera(); $('abajo').hidden = !!abierta || vista === 'ajustes';
  $('abajo').replaceChildren(...[['para', 'Para ti', lista.filter(faltan).length], ['buzon', 'Buzón', avs.filter((a) => !a.visto).length]].map(([v, nombre, n]) => { const b = boton(nombre, () => ve(v)); if (n) b.append(crea('i', { textContent: n })); b.setAttribute('aria-current', vista === v); return b; }));
  // Lo que se está leyendo o escribiendo no se repinta si no ha cambiado: se perdería el cursor, o el vídeo volvería a empezar.
  const suya = JSON.stringify([vista, abierta, corrige, fallo?.message, !!datos, leidoEntero() || (leyendo ? 'leyendo' : ''), cola(), abierta ? t : [lista, avs]], (k, v) => (k === 'src' ? !!v : v));
  if (suya === firma && !entera) return; firma = suya;
  $('hoja').replaceChildren(...[nota(), ...(vista === 'ajustes' ? ajustes() : abierta ? una(t) : vista === 'para' ? tuyas(lista) : buzon(avs))].filter(Boolean));
}
/** Lo que va mal, arriba y con qué hacer. */
function nota() {
  if (!fallo || vista === 'ajustes') return null;
  const otra = ['llave', 'permiso', 'repo'].includes(fallo.que);
  return crea('div', { className: 'nota' + (otra ? ' mal' : ''), role: 'status' }, fallo.message, otra ? boton('Ir a Ajustes', () => ve('ajustes')) : null);
}
const nada = (t) => crea('p', { className: 'nada', textContent: t });

function tuyas(lista) {
  if (!datos) return [nada(fallo ? 'Aún no he podido leer nada.' : 'Leyendo GitHub…')];
  const por = lista.filter(faltan), ya = lista.filter((t) => !faltan(t)), perdidas = cola().filter((x) => !x.ficha.startsWith(DE_AVISO) && !lista.some((t) => t.partes.some((p) => sitioDe(t, p) === x.sitio)));
  const fila = (t) => {
    const p = t.partes[0], x = enCola(sitioDe(t, p)), r = x || p.respuesta, m = t.partes.flatMap((y) => y.medios).find((y) => y.src), dicho = r && (r.opcion || r.texto);
    return crea('li', {}, crea('button', { type: 'button', className: 'tuya' + (faltan(t) ? '' : ' dicha'), onclick: () => abre(t.n) }, m ? imagen(m, true) : crea('span', { className: 'sin', textContent: '¿?' }), crea('b', { textContent: t.titulo }),
      crea('small', { textContent: faltan(t) && faltan(t) < t.partes.length ? `Te falta ${faltan(t)} de ${t.partes.length}` : x ? `Sin enviar: ${dicho}` : r ? `Contestaste: ${dicho}` : t.partes.length > 1 ? `${t.partes.length} preguntas` : p.pregunta || t.clave })));
  };
  return [...perdidas.map((x) => crea('div', { className: 'nota' }, `No he enviado tu respuesta a «${x.titulo}»: esa pregunta ya no te espera. Decía: ${[x.opcion, x.texto].filter(Boolean).join(' · ')}`, boton('Descartarla', () => { saca(x.id); pinta(); }))),
    crea('h1', { textContent: por.length ? `Te ${por.length === 1 ? 'espera una pregunta' : `esperan ${por.length} preguntas`}` : ya.length ? 'Todo contestado' : 'No te toca nada' }), crea('ul', { className: 'lista' }, por.map(fila)),
    ...(ya.length ? [crea('h2', { className: 'grupo', textContent: 'Ya contestadas' }), crea('ul', { className: 'lista' }, ya.map(fila))] : [])];
}

// Las imágenes: GitHub las da firmadas y valen cinco minutos. Si una no carga, se pide todo otra vez, una sola vez, y se cambia la dirección.
const DE_FIRMA = 'https://private-user-images.githubusercontent.com/';
function firmada(id) { for (const i of [...(datos?.tuyas || []), datos?.buzon]) for (const c of i?.comments.nodes || []) { const a = c.body.includes(id) && adjuntosDe(c).find((x) => x.id === id); if (a?.src) return a.src; } return ''; }
function imagen(m, pequena, alFallar) {
  const e = m.clase === 'video' ? crea('video', { controls: !pequena, preload: 'metadata', playsInline: true, muted: true }) : crea('img', { alt: pequena ? '' : m.pie || 'Imagen de la pregunta' }); let otra = false;
  const pon = (src) => { if (src.startsWith(DE_FIRMA)) e.src = src; };
  e.onerror = async () => {
    const iba = e.src, sitio = e.currentTime || 0;
    if (!otra && navigator.onLine) { otra = true; if (Date.now() - leido > 20000 || leyendo) await lee(); const src = firmada(m.id); if (src && src !== iba) { if (sitio) e.addEventListener('loadedmetadata', () => { e.currentTime = sitio; }, { once: true }); return pon(src); } }
    if (alFallar) alFallar(); else e.replaceWith(crea('span', { className: 'sin', textContent: '¿?' }));
  };
  e.addEventListener(m.clase === 'video' ? 'loadeddata' : 'load', () => { setTimeout(() => { otra = false; }, VALE); });
  pon(m.src); return e;
}
function medio(m, enlace) {
  const que = m.clase === 'video' ? 'el vídeo' : 'la imagen', hueco = crea('div'), ver = () => fuera(enlace, 'Verla en GitHub'.replace('Verla', m.clase === 'video' ? 'Verlo' : 'Verla'));
  const falta = (dice, ...mas) => hueco.replaceChildren(crea('div', { className: 'falta' }, dice, m.pie ? crea('small', { textContent: m.pie }) : null, ...mas));
  const pon = (x) => hueco.replaceChildren(crea('figure', { className: 'medio' }, imagen(x, false, () => falta(`No he podido cargar ${que}.`, boton('Probar otra vez', async () => { await lee(); pon({ ...m, src: firmada(m.id) || m.src }); }), ver())), m.pie ? crea('p', { textContent: m.pie }) : null));
  if (m.src) pon(m);
  else if (m.falta) falta(`No puedo enseñar ${que} en el móvil: ${m.falta}.`);
  else if (m.clase === 'orden' || m.clase === 'pagina') falta('Esto solo se ve en el ordenador: ' + m.ruta);
  else if (!m.id) falta(`No puedo enseñar ${que}: no está subida a la pregunta. Se ve en el ordenador.`.replace('subida', m.clase === 'video' ? 'subido' : 'subida'));
  else if (!leidoEntero() && leyendo) falta(m.clase === 'video' ? 'Cargando el vídeo…' : 'Cargando la imagen…');
  else if (!leidoEntero()) falta(`Sin conexión no puedo enseñar ${que}.`);
  else falta(`No puedo enseñar ${que}: a la llave le falta permiso para verla. Prueba a añadirle «Contents: Read-only» en GitHub.`.replace('verla', m.clase === 'video' ? 'verlo' : 'verla'), ver());
  return hueco;
}
const leidoEntero = () => !!datos?.tuyas.some((i) => i.comments.nodes.some((c) => c.bodyHTML)) || !!datos?.buzon?.comments.nodes.some((c) => c.bodyHTML);

function una(t) {
  if (!t) return [nada(datos ? 'Esta pregunta ya no te espera.' : 'Leyendo GitHub…')];
  const enlace = `https://github.com/${repo}/issues/${t.n}#issuecomment-${t.ficha.slice(1)}`, varias = t.partes.length > 1;
  return [crea('p', { className: 'clave', textContent: t.clave }), crea('h1', { textContent: t.titulo }), ...t.partes.flatMap((p) => [varias ? crea('h2', { className: 'parte', textContent: p.titulo }) : null,
    ...p.medios.map((m) => medio(m, enlace)), p.resto.length ? texto(p.resto) : null, p.pregunta ? crea('p', { className: 'pregunta', textContent: p.pregunta }) : null, ...contesta(t, p)])];
}
function contesta(t, p) {
  const sitio = sitioDe(t, p), x = enCola(sitio), r = x || p.respuesta, cambiando = corrige === sitio || !!borrador(sitio), dicho = (y) => [y.opcion, y.texto && `«${y.texto}»`].filter(Boolean).join('\n');
  const cambiar = boton('Cambiarla', () => { corrige = sitio; pinta(); document.querySelector(`[data-sitio="${CSS.escape(sitio)}"]`)?.scrollIntoView({ block: 'nearest' }); }, 'sutil');
  if (x?.adelantada && !cambiando) return [crea('div', { className: 'dicho' }, crea('small', { textContent: p.respuesta ? `Vale esta, del ${cuando(p.respuesta.fecha)}` : '' }), p.respuesta ? dicho(p.respuesta) : ''),
    crea('div', { className: 'dicho espera' }, crea('small', { textContent: 'Esta otra no salió: mientras, contestaste desde otro sitio' }), dicho(x)),
    boton('Enviar esta', () => { const y = encola(sitio, { ...x, adelantada: false, sobre: p.respuesta?.n || 0, corrige: p.respuesta && { fecha: p.respuesta.fecha } }); if (y) vacia(); pinta(); }, 'sutil'), boton('Descartarla', () => { saca(x.id); pinta(); }, 'sutil')];
  if (r && !cambiando) return [crea('div', { className: 'dicho' + (x ? ' espera' : ''), role: 'status' }, crea('small', { textContent: x ? (x.fallo ? 'Guardada, sin enviar todavía. ' + x.fallo : 'Enviando…') : `Contestaste el ${cuando(r.fecha)}` }), dicho(r)), x?.fallo ? boton('Enviar ahora', () => { cambia(x.id, { fallo: '' }); pinta(); vacia(); }, 'sutil') : null, cambiar];
  const b = { opcion: '', texto: '', ...(r && { opcion: r.opcion, texto: r.texto }), ...borrador(sitio) };
  const ops = crea('div', { className: 'opciones' }), txt = crea('textarea', { rows: 1, placeholder: 'O dilo con tus palabras', maxLength: 20000, value: b.texto }), env = boton('Enviar', null, 'enviar'), mal = crea('p', { className: 'fallo', hidden: true, role: 'alert' });
  ops.setAttribute('role', 'radiogroup'); ops.setAttribute('aria-label', p.pregunta || 'Opciones'); txt.setAttribute('aria-label', 'Tu respuesta'); ops.dataset.sitio = sitio;
  const mira = () => { for (const o of ops.children) o.setAttribute('aria-checked', o.dataset.o === b.opcion); env.disabled = !(b.opcion || b.texto.trim()); };
  const guarda = () => { mal.hidden = ponBorrador(sitio, b); mal.textContent = 'Este navegador no me deja guardar lo que escribes: envíalo antes de salir.'; mira(); };
  const deAviso = t.ficha.startsWith(DE_AVISO); if (deAviso) { ops.hidden = true; txt.placeholder = 'Contesta al aviso'; }
  ops.append(...p.opciones.map((o) => { const e = crea('button', { type: 'button', onclick: () => { b.opcion = b.opcion === o.texto ? '' : o.texto; guarda(); } }, crea('b', { textContent: o.texto }), o.recomendada ? crea('em', { textContent: ' · recomendada' }) : null, o.supone ? crea('small', { textContent: o.supone[0].toUpperCase() + o.supone.slice(1) }) : null); e.dataset.o = o.texto; e.setAttribute('role', 'radio'); return e; }));
  txt.oninput = () => { b.texto = txt.value; guarda(); };
  env.onclick = () => {
    const suya = { opcion: b.opcion, texto: b.texto.trim() }, igual = p.respuesta && !x && p.respuesta.opcion === suya.opcion && p.respuesta.texto === suya.texto;
    if (!igual && !encola(sitio, { ...suya, n: t.n, ficha: t.ficha, parte: p.id, parteTitulo: p.titulo, titulo: t.titulo, sobre: p.respuesta?.n || 0, corrige: p.respuesta && { fecha: p.respuesta.fecha, url: p.respuesta.url } })) { mal.textContent = 'Este navegador no me deja guardarla, y sin eso no la envío: podría salir dos veces. Libera espacio y prueba otra vez.'; mal.hidden = false; return; }
    ponBorrador(sitio, null); corrige = ''; if (deAviso) ponVisto(t.aviso); pinta(); if (!igual) vacia();
  };
  mira(); return [ops, txt, env, mal, r || deAviso ? boton(r ? 'Dejarla como estaba' : 'Dejarlo', () => { ponBorrador(sitio, null); corrige = ''; pinta(); }, 'sutil') : null];
}

const ponVisto = (n) => caja.pon('vistos', [...new Set([...caja.lee('vistos', []), n])]);
function buzon(avs) {
  if (!datos) return [nada(fallo ? 'Aún no he podido leer nada.' : 'Leyendo GitHub…')];
  if (!avs.length) return [nada('No hay avisos.')];
  return [crea('h1', { textContent: 'Buzón' }), ...avs.map((a) => crea('article', { className: 'aviso' }, crea('p', { className: 'de' }, a.visto ? null : crea('span', { className: 'punto' }), `${a.tipo} · ${cuando(a.fecha)}`), crea('h2', { textContent: a.titulo }), texto(bloques(a.texto)),
    a.medios.map((m) => medio({ ...m, pie: '' }, `https://github.com/${repo}/issues/${datos.buzon.number}#issuecomment-${a.n}`)),
    a.visto ? null : boton('Visto', () => { ponVisto(a.n); pinta(); vacia(); }, 'sutil'), contestaAviso(a)))];
}
/** Contestar a un aviso es una respuesta más, en la tarea del buzón. No se abre hasta que se pide. */
function contestaAviso(a) {
  const t = { n: datos.buzon.number, ficha: DE_AVISO + a.id, titulo: a.titulo, aviso: a.n }, p = { id: 'aviso', titulo: `aviso «${a.titulo}»`, pregunta: '', opciones: [] }, sitio = sitioDe(t, p);
  p.respuesta = vigente(datos.buzon.comments.nodes, t.ficha, p);
  return p.respuesta || enCola(sitio) || borrador(sitio) || corrige === sitio ? contesta(t, p) : boton('Contestar', () => { corrige = sitio; pinta(); document.querySelector(`[data-sitio="${CSS.escape(sitio)}"]`)?.nextElementSibling.focus(); }, 'sutil');
}

// --- La llave ---
function entrada() {
  const escrito = caja.lee('repo', ''), r = crea('input', { value: escrito, placeholder: 'usuario/repositorio', autocomplete: 'off', autocapitalize: 'none', spellcheck: false }), l = crea('input', { className: 'oculto', placeholder: 'github_pat_…', autocomplete: 'off', autocapitalize: 'none', spellcheck: false });
  const mal = crea('p', { className: 'fallo', role: 'alert', hidden: true }), env = boton('Entrar', null, 'enviar'), crear = fuera('', 'Crear la llave en GitHub');
  const nombre = () => r.value.trim().replace(/^https:\/\/github\.com\//, '').replace(/\/+$/, ''), dice = (t) => { mal.textContent = t; mal.hidden = !t; };
  const mira = () => { const n = nombre(), cuenta = /^[\w-]+(?=\/)/.exec(n)?.[0]; crear.href = LLAVES + '/new?name=Panel+en+el+movil&expires_in=90&issues=write' + (cuenta ? '&target_name=' + encodeURIComponent(cuenta) : ''); };
  r.oninput = () => { caja.pon('repo', nombre()); mira(); }; mira(); r.setAttribute('inputmode', 'url');
  env.onclick = async () => {
    const n = nombre(), k = l.value.trim(); dice('');
    if (!/^[\w-]+\/[\w.-]+$/.test(n)) return dice('Escribe el repositorio así: usuario/repositorio.');
    if (/^gh[a-z]_/.test(k)) return dice('Esa llave abre más de la cuenta. Crea una de las limitadas: empieza por «github_pat_».');
    if (!/^github_pat_\w+$/.test(k)) return dice('Eso no parece una llave: empieza por «github_pat_» y va entera, sin espacios.');
    env.disabled = true; env.textContent = 'Comprobando…'; repo = n; llave = k; fallo = null;
    try { await pide('/graphql', { query: 'query($cuenta:String!,$repo:String!){repository(owner:$cuenta,name:$repo){issues(first:1){nodes{number}}}}', variables: { cuenta: n.split('/')[0], repo: n.split('/')[1] } }); }
    catch (x) { llave = ''; env.disabled = false; env.textContent = 'Entrar'; return dice(x.que === 'red' ? 'Sin conexión con GitHub. Prueba otra vez cuando tengas red.' : x.message); }
    if (caja.lee('de', n) !== n) for (const c of ['ultimo', 'cola', 'borradores', 'vistos']) caja.quita(c); // lo de otro repo no vale en este
    if (!caja.pon('llave', k) || !caja.pon('repo', n) || !caja.pon('de', n)) dice('Este navegador no me deja guardar la llave: te la pedirá cada vez.');
    l.value = ''; vista = 'para'; abierta = 0; pinta(); lee();
  };
  return [crea('h1', { textContent: 'Tu panel, en el móvil' }), crea('p', { className: 'suave', textContent: 'Hace falta una llave de GitHub que solo abra las tareas de tu proyecto. Se guarda en este navegador y solo se le enseña a GitHub.' }),
    crea('label', {}, 'Tu repositorio', r), crea('h2', { className: 'apartado', textContent: 'Crear la llave' }),
    crea('ol', { className: 'pasos' }, [['Abre GitHub con el botón de abajo. El nombre, los 90 días y el permiso ya deberían venir puestos.'], ['En ', crea('b', { textContent: 'Repository access' }), ' elige ', crea('b', { textContent: 'Only select repositories' }), ' y marca solo el tuyo.'],
      ['En ', crea('b', { textContent: 'Permissions' }), ' tiene que poner ', crea('b', { textContent: 'Issues: Read and write' }), ' y nada más («Metadata» se pone sola).'], ['Pulsa ', crea('b', { textContent: 'Generate token' }), ' y cópiala: solo se enseña una vez.'], ['Vuelve aquí y pégala.']].map((x) => crea('li', {}, x))),
    crear, crea('label', {}, 'La llave', l), env, mal].map((e) => { if (e === crear) e.className = 'enviar segundo'; return e; });
}
function ajustes() {
  const borra = boton('Borrar la llave de este móvil', () => {
    const n = cola().length;
    zona.replaceChildren(crea('p', { className: 'suave', textContent: `Se borra la llave y todo lo guardado aquí${n ? `, también ${n === 1 ? 'una respuesta' : n + ' respuestas'} sin enviar` : ''}. Lo que ya está en GitHub no se toca.` }), boton('Sí, borrar', olvida, 'sutil mal'), boton('No', () => pinta(true), 'sutil'));
  }, 'sutil mal'), zona = crea('div', {}, borra);
  return [crea('h1', { textContent: 'Ajustes' }), fallo && fallo.que !== 'red' ? crea('p', { className: 'fallo', textContent: fallo.message }) : null, crea('p', { className: 'suave', textContent: `Repositorio: ${repo}` }), crea('p', { className: 'suave', textContent: `La llave acaba en «…${llave.slice(-4)}».` }),
    boton('Poner otra llave', () => { llave = ''; fallo = null; caja.quita('llave'); history.replaceState(null, '', location.pathname); vista = 'para'; abierta = 0; pinta(); scrollTo(0, 0); }, 'sutil'), zona,
    crea('h2', { className: 'apartado', textContent: 'Si pierdes el móvil' }), crea('p', { className: 'suave' }, 'Entra en GitHub desde otro sitio, abre tus llaves, elige esta y pulsa ', crea('b', { textContent: 'Delete' }), '. Deja de valer al momento.'), fuera(LLAVES, 'Tus llaves en GitHub', 'sutil'),
    crea('h2', { className: 'apartado', textContent: 'Tenerlo a mano' }), crea('p', { className: 'suave', textContent: 'En Chrome, menú de los tres puntos › «Añadir a la pantalla de inicio».' })];
}
function olvida() { clearTimeout(reloj); caja.vacia(); llave = repo = ''; datos = fallo = null; leido = 0; cerradas = new Set(); history.replaceState(null, '', location.pathname); vista = 'para'; abierta = 0; pinta(); scrollTo(0, 0); }

// --- Moverse: el gesto de «atrás» del móvil vuelve a la lista ---
function deLaDireccion() { const h = location.hash.slice(1); abierta = +(/^t(\d+)$/.exec(h)?.[1] || 0); vista = h === 'buzon' || h === 'ajustes' ? h : 'para'; corrige = ''; pinta(); scrollTo(0, (history.state?.alto) || 0); }
function va(h) { history.replaceState({ ...history.state, alto: scrollY }, ''); history.pushState({ dentro: true }, '', h ? '#' + h : location.pathname); deLaDireccion(); }
const abre = (n) => va('t' + n), ve = (v) => { if (v !== vista || abierta) va(v === 'para' ? '' : v); }, atras = () => { if (history.state?.dentro) history.back(); else { history.replaceState(null, '', location.pathname); deLaDireccion(); } };

if (top === self) { // dentro de otra página no se enseña
  history.scrollRestoration = 'manual';
  const u = llave && caja.lee('ultimo'); if (u) { datos = u.datos; leido = u.leido; }
  addEventListener('popstate', deLaDireccion); if (llave) lee(); deLaDireccion();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && llave && Date.now() - leido > 60000) lee(); });
  addEventListener('online', () => { if (llave) lee(); });
  addEventListener('storage', (e) => { if (e.key === 'panel-movil:llave') location.reload(); });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register(window.trustedTypes ? trustedTypes.createPolicy('sw', { createScriptURL: () => 'sw.js' }).createScriptURL('') : 'sw.js').catch(() => {});
}
