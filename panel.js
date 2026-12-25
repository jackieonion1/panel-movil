// La página del móvil: lee GitHub con la llave del dueño, enseña lo que le toca, el buzón, cómo va todo y la galería, y escribe como
// comentarios sus respuestas, el ritmo y lo que manda.
// Todo lo que viene de fuera se pinta como texto (crea() nunca recibe HTML). La llave solo sale de aquí en la cabecera de pide().
import { adjuntosDe, bloques, comentario, comentarioIdea, comentarioRitmo, comentarioTrozo, DE_AVISO, DE_SIEMPRE, dependeDe, enLinea, leeAviso, leeEstado, leeGaleria, leeRespuesta, mandadas, MODOS, pregunta, QUE, quePiezas, sinTrozo, ultimoRitmo, vigente } from './leer.js';
import { dibuja, encoge, enTrozos } from './fotos.js';
import { DIBUJOS } from './dibujos.js';

const API = 'https://api.github.com', LLAVES = 'https://github.com/settings/personal-access-tokens', ESPERAS = [15, 30, 60, 120, 300], VALE = 4.5 * 60000; // lo que dura una imagen firmada, con margen
const $ = (id) => document.getElementById(id);
const crea = (t, p = {}, ...h) => { const e = Object.assign(document.createElement(t), p); e.append(...h.flat().filter((x) => x != null && x !== '')); return e; };
const boton = (textContent, onclick, className = '') => crea('button', { type: 'button', textContent, onclick, className });
const SVG = 'http://www.w3.org/2000/svg', trazo = (n) => { const s = document.createElementNS(SVG, 'svg'), p = document.createElementNS(SVG, 'path'); s.setAttribute('class', 'i'); s.setAttribute('viewBox', '0 0 16 16'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', DIBUJOS[n]); s.append(p); return s; };
/** Un botón con su icono delante. En los que solo enseñan el icono, el nombre está para quien no lo ve. */
const conDibujo = (dibujo, texto, onclick, clase = '') => crea('button', { type: 'button', onclick, className: clase }, trazo(dibujo), crea('span', { textContent: texto })), soloDibujo = (dibujo, texto, onclick, clase = '') => conDibujo(dibujo, texto, onclick, 'redondo ' + clase);
const fuera = (href, textContent, className = '') => crea('a', { href, textContent, className, target: '_blank', rel: 'noopener noreferrer' });

// --- Lo que se guarda en este navegador: la llave, lo que se está escribiendo, lo que falta por enviar y lo último leído ---
const caja = {
  lee(k, si = null) { try { return JSON.parse(localStorage.getItem('panel-movil:' + k)) ?? si; } catch { return si; } },
  pon(k, v) { try { localStorage.setItem('panel-movil:' + k, JSON.stringify(v)); return true; } catch { return false; } },
  quita(k) { localStorage.removeItem('panel-movil:' + k); },
  vacia(menos) { for (const k of Object.keys(localStorage)) if (k.startsWith('panel-movil:') && k !== 'panel-movil:' + menos) localStorage.removeItem(k); }
};
const borrador = (sitio) => caja.lee('borradores', {})[sitio] || null, cola = () => caja.lee('cola', []);
const ponBorrador = (sitio, b) => { const t = caja.lee('borradores', {}); if (b) t[sitio] = b; else delete t[sitio]; return caja.pon('borradores', t); };
const enCola = (sitio) => cola().find((x) => x.sitio === sitio) || null;

let llave = caja.lee('llave', ''), repo = caja.lee('repo', ''), datos = null, leido = 0, leyendo = null, fallo = null, vista = 'para', abierta = 0, corrige = '', firma = '', cerradas = new Set(), fallos = 0, reloj = 0;
let pasada = 0, pasadas = new Map(), galeria = null, galeriaFallo = null, galeriaLeyendo = null, filtro = '', pieza = '', seguimiento = 0, miradas = 0, estaba = '';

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
 buzon:issues(first:1,states:OPEN,labels:["buzon"],orderBy:{field:CREATED_AT,direction:ASC}){nodes{number body comments(last:50){nodes{${COMENTARIO} reactionGroups{content viewerHasReacted}}}}}
 movil:issues(first:1,states:OPEN,labels:["movil"],orderBy:{field:CREATED_AT,direction:ASC}){nodes{number body comments(last:50){nodes{${COMENTARIO}}}}}}}`;
const LEE_PASADA = `query($cuenta:String!,$repo:String!,$n:Int!){repository(owner:$cuenta,name:$repo){issue(number:$n){number title body labels(first:20){nodes{name}} comments(last:50){nodes{${COMENTARIO}}}}}}`;
const LEE_GALERIA = `query($cuenta:String!,$repo:String!,$antes:String){repository(owner:$cuenta,name:$repo){
 galeria:issues(first:1,states:OPEN,labels:["galeria-movil"],orderBy:{field:CREATED_AT,direction:ASC}){nodes{number body comments(last:100,before:$antes){pageInfo{hasPreviousPage startCursor} nodes{databaseId body bodyHTML createdAt}}}}}}`;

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
      const movil = d.movil?.nodes[0] || null; if (movil) movil.comments.nodes = movil.comments.nodes.map(sinTrozo);
      datos = { tuyas: d.tuyas.nodes, buzon: d.buzon.nodes[0] || null, movil, abiertas: [...abiertas] }; leido = Date.now(); fallo = null;
      recuerda();
    } catch (x) { if (!(x instanceof Fallo)) console.error('leer:', x.name); fallo = x instanceof Fallo ? x : new Fallo('otro', 'No entiendo lo que ha contestado GitHub.'); }
    leyendo = null; if (fallo?.que === 'cambio') { fallo = null; return llave ? lee() : undefined; }
    pinta(); if (vista === 'galeria' && !fallo) leeLaGaleria(); else enPortada();
    if (!fallo) await vacia();
    espera();
  })();
  cabecera(); return leyendo;
}
/** Mientras el ordenador no haya visto lo que se acaba de mandar, se vuelve a mirar cada poco, y no para siempre. */
function espera() {
  clearTimeout(seguimiento);
  if (!llave || !datos?.movil || fallo || cola().length || !sinLlegar()) { miradas = 0; return; }
  if (miradas < 15) seguimiento = setTimeout(() => { if (!document.hidden) { miradas++; lee(); } }, 20000);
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
const nuevoId = () => crypto.randomUUID().replaceAll('-', '').slice(0, 10);
function encola(sitio, r) {
  const antes = enCola(sitio), item = { ...r, sitio, id: (r.clase && r.id) || nuevoId(), fecha: Date.now(), intentada: false, fallo: '', mias: antes ? [...antes.mias, antes.id] : [] };
  return caja.pon('cola', [...cola().filter((x) => x.sitio !== sitio), item]) && item;
}
const cambia = (id, c) => caja.pon('cola', cola().map((x) => (x.id === id ? { ...x, ...c } : x))), saca = (id) => caja.pon('cola', cola().filter((x) => x.id !== id));
/** Añade a lo leído un comentario recién escrito, para no volver a preguntarlo todo. */
function apunta(n, c) {
  const i = datos && (datos.tuyas.find((x) => x.number === n) || (datos.buzon?.number === n && datos.buzon) || (datos.movil?.number === n && datos.movil));
  if (i && !i.comments.nodes.some((x) => x.databaseId === c.id)) { i.comments.nodes.push({ databaseId: c.id, url: c.html_url, body: c.body, createdAt: c.created_at }); recuerda(); }
}

/** El ritmo, una idea o un fallo. Si se corta, se repite sin mirar: con el mismo número, el ordenador lo cuenta una vez. */
async function manda(x) {
  const sitio = `/repos/${repo}/issues/${x.n}/comments`, trozos = x.clase === 'idea' ? enTrozos(caja.lee('foto:' + x.id, '')) : []; cambia(x.id, { fallo: '' });
  for (let k = x.puestos || 0; k < trozos.length; k++) { await pide(sitio, { body: comentarioTrozo(x.id, k + 1, trozos.length, trozos[k]) }); cambia(x.id, { puestos: k + 1 }); }
  const c = await pide(sitio, { body: x.clase === 'ritmo' ? comentarioRitmo(x) : comentarioIdea(x, trozos.length) });
  saca(x.id); caja.quita('foto:' + x.id); apunta(x.n, c); miradas = 0;
}

let enviando = null;
function vacia() { return enviando ||= (navigator.locks ? navigator.locks.request('panel-movil-envio', vaciaYa) : vaciaYa()).finally(() => { enviando = null; }); }
async function vaciaYa() {
  clearTimeout(reloj); let corte = false;
  for (const { id } of cola()) {
    const x = cola().find((y) => y.id === id); if (!x || x.adelantada) continue;
    try {
      if (x.clase) { await manda(x); continue; }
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
  pinta(); if (!leyendo) espera();
}

// --- Pintar ---
const hora = (f) => new Date(f).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' }), cuando = (f) => new Date(f).toLocaleString('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const linea = (t) => enLinea(t).map((x) => (x.k === 'a' ? fuera(x.url, x.t) : x.k ? crea(x.k, { textContent: x.t }) : x.t));
const texto = (trozos) => crea('div', { className: 'texto' }, trozos.map((b) => (b.k === 'p' ? crea('p', {}, linea(b.t)) : b.k === 'h' ? crea('h3', {}, linea(b.t)) : b.k === 'ul' ? crea('ul', {}, b.li.map((x) => crea('li', {}, linea(x))))
  : crea('div', { className: 'tabla' }, crea('table', {}, b.filas.map((f, i) => crea('tr', {}, f.map((c) => crea(i ? 'td' : 'th', {}, linea(c))))))))));

/** De cuándo es lo que se ve. */
const frescura = () => (leyendo ? 'Leyendo…' : !leido ? 'Sin leer' : fallo || Date.now() - leido > 600000 ? `Leído ${hace(leido)}` : `Al día, ${hora(leido)}`);
function cabecera() {
  const a = $('arriba');
  if (!llave) return a.replaceChildren();
  if (abierta || pasada || ['ajustes', 'decidido'].includes(vista)) return a.replaceChildren(conDibujo('atras', pasada ? 'Lo que decidiste' : 'Para ti', atras, 'vuelve'));
  const act = soloDibujo('actualiza', 'Actualizar', () => lee()); act.disabled = !!leyendo; act.setAttribute('aria-busy', !!leyendo);
  a.replaceChildren(crea('div', { className: 'casa' }, crea('b', { textContent: repo.split('/').pop() }), crea('small', { className: 'num' + (fallo && !leyendo ? ' mal' : ''), textContent: frescura() })), act, soloDibujo('ajustes', 'Ajustes', () => ve('ajustes')));
}
const PESTANAS = [['para', 'tuyo', 'Para ti'], ['va', 'marcha', 'Cómo va'], ['mandar', 'mandar', 'Mandar'], ['buzon', 'buzon', 'Buzón'], ['galeria', 'galeria', 'Galería']];
function pinta(entera = false) {
  if (!llave) { firma = ''; $('abajo').hidden = true; cabecera(); return $('hoja').replaceChildren(...entrada()); }
  const lista = preguntas(), avs = avisos(), est = estado(), t = abierta && lista.find((x) => x.n === abierta), nuevas = { para: lista.filter(faltan).length, buzon: avs.filter((a) => !a.visto).length };
  cabecera(); $('abajo').hidden = !!abierta || ['ajustes', 'decidido'].includes(vista); visor();
  $('abajo').replaceChildren(...PESTANAS.map(([v, dibujo, nombre]) => { const b = conDibujo(dibujo, nombre, () => (vista === v ? scrollTo({ top: 0, behavior: 'smooth' }) : ve(v))); if (nuevas[v]) b.append(crea('i', { className: 'nuevo num', textContent: nuevas[v] })); b.setAttribute('aria-current', vista === v); return b; }));
  // Lo que se está leyendo o escribiendo no se repinta si no ha cambiado: se perdería el cursor, o el vídeo volvería a empezar.
  const suya = JSON.stringify([vista, abierta, corrige, fallo?.message, !!datos, leidoEntero() || (leyendo ? 'leyendo' : ''), cola(), vista === 'para' && abierta ? t : suyo(est, avs, lista)], (k, v) => (k === 'src' ? !!v : v));
  if (suya === firma && !entera) return; firma = suya;
  if (vista === 'mandar' && !entera && $('mandado')) return $('mandado').replaceChildren(...loMandado(est)); // el cuadro de escribir no se toca
  const que = { ajustes, para: () => (abierta ? una(t) : tuyas(lista, est, avs)), va: () => comoVa(est), mandar: () => mandar(est), buzon: () => buzon(avs), galeria: laGaleria, decidido: () => (pasada ? laPasada(est) : decidido(est)) };
  pon([vista === 'mandar' ? null : nota(), ...que[vista]()].filter(Boolean));
}
/** Cambia la hoja. Lo que lleva `data-k` y sigue igual no se toca: lo último hecho no vuelve al principio ni parpadea. Las direcciones firmadas no cuentan: cambian en cada lectura. */
function pon(nodos) {
  const h = $('hoja'), cara = (e) => e.outerHTML.replace(/ src="[^"]*"/g, ' src'), eran = new Map([...h.children].filter((e) => e.dataset.k).map((e) => [e.dataset.k, e]));
  const quedan = nodos.map((n) => { const v = n.dataset?.k && eran.get(n.dataset.k); return v && cara(v) === cara(n) ? v : n; });
  for (const e of [...h.childNodes]) if (!quedan.includes(e)) e.remove();
  quedan.forEach((e, i) => { if (h.childNodes[i] !== e) h.insertBefore(e, h.childNodes[i] || null); });
}
/** De lo que depende lo que enseña cada vista. */
function suyo(est, avs, lista) {
  if (vista === 'buzon') return avs;
  if (vista === 'galeria') return [filtro, galeriaFallo?.message, !!galeriaLeyendo, galeria && [galeria.body, galeria.comentarios.length, laDeAhora()]];
  if (vista === 'decidido') return [est?.decididas, pasada, pasadas.get(pasada)];
  const suya = vista === 'ajustes' ? '' : [est && { ...est, mandado: [...est.mandado] }, !!datos?.movil, loDelMovil(), Math.floor(Date.now() / 60000)];
  return vista === 'para' ? [suya, lista, avs.filter((a) => !a.visto).length, !!galeriaLeyendo, laDeAhora()?.piezas.slice(0, ULTIMAS)] : suya;
}
/** Lo que va mal, arriba y con qué hacer. */
function nota() {
  if (!fallo || vista === 'ajustes') return null;
  const otra = ['llave', 'permiso', 'repo'].includes(fallo.que);
  return crea('div', { className: 'nota' + (otra ? ' mal' : ''), role: 'status' }, trazo(fallo.que === 'red' ? 'sinred' : 'fallo'), crea('div', {}, fallo.message, otra ? boton('Ir a Ajustes', () => ve('ajustes')) : null));
}
/** Cuando no hay nada: qué saldrá aquí, o por qué no sale. */
const vacio = (dibujo, titulo, texto = '') => crea('div', { className: 'vacio' }, crea('span', {}, trazo(dibujo)), crea('b', { textContent: titulo }), texto ? crea('p', { textContent: texto }) : null);
/** Mientras llega el primer dato: la forma de lo que va a salir. */
const cargando = (que = 'lista') => { const e = crea('div', { className: 'cargando ' + que }, Array.from({ length: que === 'cuadritos' ? 7 : 5 }, () => crea('i'))); e.setAttribute('role', 'status'); e.setAttribute('aria-label', 'Leyendo GitHub'); return e; };
const sinDatos = () => [fallo ? vacio('sinred', 'Aún no he podido leer nada', 'En cuanto haya conexión, saldrá aquí.') : cargando()];
const cuantas = (n, una, varias) => `${n} ${n === 1 ? una : varias}`, mayus = (t) => t.replace(/^./u, (x) => x.toUpperCase());
const seccion = (titulo, dice, ...h) => crea('section', {}, crea('header', {}, crea('h2', { textContent: titulo }), dice ? crea('p', { textContent: dice }) : null, ...h.filter((x) => x?.className === 'enlace')), ...h.filter((x) => x?.className !== 'enlace'));
const enlace = (t, hace) => boton(t, hace, 'enlace');
const lineas = (l, clase = '') => crea('ul', { className: 'lineas ' + clase }, l.map(([t, s]) => crea('li', {}, crea('span', { textContent: t }), s ? crea('small', { className: 'num', textContent: s }) : null)));

const suMedio = (t) => { const m = t.partes.flatMap((p) => p.medios).filter((x) => x.src); return m.find((x) => x.clase === 'imagen') || m[0]; };
function tuyas(lista, est, avs) {
  if (!datos) return sinDatos();
  const por = lista.filter(faltan), ya = lista.filter((t) => !faltan(t)), sin = avs.filter((a) => !a.visto).length, perdidas = cola().filter((x) => !x.clase && !x.ficha.startsWith(DE_AVISO) && !lista.some((t) => t.partes.some((p) => sitioDe(t, p) === x.sitio)));
  const dice = (t) => { const p = t.partes[0], x = enCola(sitioDe(t, p)), r = x || p.respuesta, dicho = r && (r.opcion || r.texto); return faltan(t) && faltan(t) < t.partes.length ? `Te falta ${faltan(t)} de ${t.partes.length}` : x ? `Sin enviar: ${dicho}` : r ? `Contestaste: ${dicho}` : t.partes.length > 1 ? `${t.partes.length} preguntas` : p.pregunta || t.clave; };
  const fila = (t, clase = '') => { const m = suMedio(t); return crea('button', { type: 'button', className: 'tuya' + clase + (m ? '' : ' sin-ella'), onclick: () => abre(t.n) }, m ? imagen(m, true) : null, crea('b', { textContent: t.titulo }), crea('small', { textContent: dice(t) })); };
  const dicha = (t) => crea('button', { type: 'button', className: 'tuya dicha', onclick: () => abre(t.n) }, trazo('decidido'), crea('b', { textContent: t.titulo }), crea('small', { textContent: dice(t) })), cartas = sin ? enlace(cuantas(sin, 'aviso sin leer', 'avisos sin leer'), () => ve('buzon')) : null;
  const espera = !por.length ? crea('p', { className: 'sin-espera' }, trazo('decidido'), 'Nada espera por ti', cartas ? ' · ' : null, cartas) : crea('section', { className: 'te-espera' }, crea('h1', { textContent: por.length === 1 ? 'Una pregunta espera tu respuesta' : `${por.length} preguntas esperan tu respuesta` }),
    crea('ul', {}, por.map((t) => crea('li', {}, fila(t, por.length === 1 ? ' sola' : '')))), boton(por.length === 1 ? 'Contestar' : 'Empezar a contestar', () => abre(por[0].n), 'enviar'), cartas ? crea('p', { className: 'sin-espera' }, 'También hay ', cartas) : null);
  const resumen = est ? [loUltimo(est), enMarcha(est, 2, est.ritmo.linea, enlace('Ver cómo va', () => ve('va'))), loQueQueda(est, por[0])] : [];
  return [...perdidas.map((x) => crea('div', { className: 'nota' }, trazo('fallo'), crea('div', {}, `No he enviado tu respuesta a «${x.titulo}»: esa pregunta ya no te espera. Decía: ${[x.opcion, x.texto].filter(Boolean).join(' · ')}`, boton('Descartarla', () => { saca(x.id); pinta(); })))),
    espera, ya.length ? crea('section', { className: 'ya' }, crea('h3', { textContent: 'Contestadas, por recoger' }), crea('ul', {}, ya.map((t) => crea('li', {}, dicha(t))))) : null, ...resumen,
    est?.decididas.length ? crea('ul', { className: 'mas-cosas' }, crea('li', {}, crea('button', { type: 'button', onclick: () => ve('decidido') }, trazo('decidido'), 'Lo que decidiste', crea('i', { className: 'num', textContent: est.decididas.length }), trazo('sigue')))) : null,
    !por.length && !ya.length && !est ? vacio('tuyo', 'Nada que contestar', 'Cuando un agente enseñe algo o necesite que decidas, saldrá aquí.') : null];
}

// --- Cómo va, por partes: las mismas que en la portada del ordenador ---
const ULTIMAS = 8;
/** Lo último hecho: las piezas de la galería y, si no hay o no se pueden ver, las tareas. */
function loUltimo(est) {
  const piezas = (laDeAhora()?.piezas || []).slice(0, ULTIMAS).filter((p) => p.mini), alli = () => enlace('Ver la galería', () => ve('galeria'));
  const con = piezas.filter((p) => p.mini.src); let e = null;
  if (con.length) e = seccion('Lo último hecho', '', alli(), crea('ul', { className: 'corre' + (con.length === 1 ? ' una' : '') }, con.map((p) => { const b = crea('button', { type: 'button', onclick: () => { filtro = ''; va('ver-' + p.id); } }, lamina(p), crea('b', { textContent: p.pie }), crea('small', { className: 'num', textContent: `${deQueDia(p.cuando)}, ${hora(p.cuando)}` })); b.dataset.id = p.id; return crea('li', {}, b); })));
  else if (galeriaLeyendo && (!galeria || piezas.length)) e = seccion('Lo último hecho', '', alli(), crea('div', { className: 'cargando hueco' }, crea('i')));
  else if (est.hechas.length) e = seccion('Lo último hecho', '', lineas(est.hechas.slice(0, 4).map((t) => [t.titulo, hace(t.cuando)])));
  if (e) e.dataset.k = 'ultimo'; return e;
}
const lleva = (f) => { const m = Math.max(0, Math.round((Date.now() - f) / 60000)); return m < 1 ? 'un momento' : m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : m < 2880 ? 'un día' : `${Math.floor(m / 1440)} días`; };
function enMarcha(est, caben, dice, mas) {
  const de = (como) => est.marcha.filter((a) => a.como === como), con = de('con'), dando = de('entregando'), sin = de('parada'), otras = Math.max(0, est.marchan - est.marcha.length) + Math.max(0, con.length - caben);
  const ficha = (a) => crea('li', { className: 'ficha' }, crea('b', { textContent: a.titulo }), a.para ? crea('p', { textContent: mayus(a.para) }) : null, crea('span', { className: 'va' }, a.ver ? crea('span', { className: 'la-veras' }, trazo('opinar'), 'Lo verás tú') : !a.desde || Date.now() - a.desde < 1800000 ? 'Empezando' : 'En ello', a.desde ? crea('time', { textContent: `Lleva ${lleva(a.desde)}` }) : null));
  const grupo = (t, l) => (l.length ? crea('div', { className: 'sin-nadie' }, crea('h3', { textContent: t }), lineas(l.map((a) => [a.titulo, a.desde ? lleva(a.desde) : '']))) : null);
  const larga = dice?.length > 24; // no cabe junto al título
  return seccion('En marcha', larga ? '' : dice, mas, larga ? crea('p', { className: 'suave', textContent: dice + '.' }) : null, con.length ? crea('ul', { className: 'fichas' }, con.slice(0, caben).map(ficha)) : null, otras ? crea('p', { className: 'otras', textContent: `y ${otras} más` }) : null, grupo('Acabadas, falta entregarlas', dando), grupo('Paradas: no las tiene nadie', sin));
}
function loQueQueda(est, primera) {
  const r = est.release, n = est.frenadas; if (!r && !n) return null;
  const quedan = r ? r.total - r.hechas : 0, hecho = crea('i'), raya = crea('div', { className: 'avance' }, hecho);
  if (r) { hecho.style.width = `${100 * r.hechas / (r.total || 1)}%`; raya.setAttribute('role', 'progressbar'); raya.setAttribute('aria-label', 'Lo hecho'); raya.setAttribute('aria-valuemax', r.total); raya.setAttribute('aria-valuenow', r.hechas); }
  return seccion('Lo que queda', r?.titulo, r ? crea('p', { className: 'cuanto num' }, crea('b', { textContent: quedan || 'Hecha' }), crea('span', { textContent: quedan ? `${quedan === 1 ? 'tarea' : 'tareas'} de ${r.total}` : cuantas(r.total, 'tarea acabada', 'tareas acabadas') })) : null, r ? raya : null,
    n ? crea('div', { className: 'frenado' }, crea('h3', { textContent: 'Frenado por ti' }), crea('p', {}, `${cuantas(n, 'tarea no puede', 'tareas no pueden')} empezar hasta que contestes. `, primera ? enlace('Contestar', () => abre(primera.n)) : null)) : null);
}

// Las imágenes: GitHub las da firmadas y valen cinco minutos. Si una no carga, se pide todo otra vez, una sola vez, y se cambia la dirección.
const DE_FIRMA = 'https://private-user-images.githubusercontent.com/';
function firmada(id) { for (const cs of [...[...(datos?.tuyas || []), datos?.buzon, datos?.movil, ...pasadas.values()].map((i) => i?.comments?.nodes), galeria?.comentarios]) for (const c of cs || []) { const a = c.body.includes(id) && adjuntosDe(c).find((x) => x.id === id); if (a?.src) return a.src; } return ''; }
function imagen(m, pequena, alFallar, otraVez = releeDatos) {
  const e = m.clase === 'video' ? crea('video', { controls: !pequena, preload: 'metadata', playsInline: true, muted: pequena }) : crea('img', { alt: pequena ? '' : m.pie || 'Imagen de la pregunta' }); let otra = false;
  const pon = (src) => { if (src.startsWith(DE_FIRMA)) e.src = src; };
  e.onerror = async () => {
    const iba = e.src, sitio = e.currentTime || 0;
    if (!otra && navigator.onLine) { otra = true; await otraVez(); const src = firmada(m.id); if (src && src !== iba) { if (sitio) e.addEventListener('loadedmetadata', () => { e.currentTime = sitio; }, { once: true }); return pon(src); } }
    if (alFallar) alFallar(); else e.replaceWith(crea('span', { className: 'sin' }, trazo('galeria')));
  };
  e.addEventListener(m.clase === 'video' ? 'loadeddata' : 'load', () => { setTimeout(() => { otra = false; }, VALE); });
  pon(m.src); return e;
}
const releeDatos = async () => { if (Date.now() - leido > 20000 || leyendo) await lee(); };
/** Los colores de la imagen, alrededor de ella. */
const aire = (m) => { const e = imagen(m, true, () => e.remove()); e.className = 'aire'; return e; };
function medio(m, enlace, otraVez) {
  const que = m.clase === 'video' ? 'el vídeo' : 'la imagen', hueco = crea('div'), ver = () => fuera(enlace, 'Verla en GitHub'.replace('Verla', m.clase === 'video' ? 'Verlo' : 'Verla'));
  const falta = (dice, ...mas) => hueco.replaceChildren(crea('div', { className: 'falta' }, trazo('galeria'), dice, m.pie ? crea('small', { textContent: m.pie }) : null, ...mas));
  const pon = (x) => hueco.replaceChildren(crea('figure', { className: 'medio' }, x.clase === 'video' ? null : aire(x), imagen(x, false, () => falta(`No he podido cargar ${que}.`, boton('Probar otra vez', async () => { await (otraVez || lee)(); pon({ ...m, src: firmada(m.id) || m.src }); }), ver()), otraVez), m.pie ? crea('p', { textContent: m.pie }) : null));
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

const sobre = (dibujo, ...dice) => crea('p', { className: 'sobre' }, trazo(dibujo), dice.filter(Boolean).join(' · '));
function una(t) {
  if (!t) return datos ? [vacio('decidido', 'Esta pregunta ya no te espera', 'La ha recogido el coordinador.')] : sinDatos();
  const enlace = `https://github.com/${repo}/issues/${t.n}#issuecomment-${t.ficha.slice(1)}`, varias = t.partes.length > 1;
  return [sobre(faltan(t) ? 'opinar' : 'decidido', faltan(t) ? (t.mira ? 'Mirar' : 'Decidir') : 'Contestada', t.clave), crea('h1', { textContent: t.titulo }), ...t.partes.map((p) => crea('section', { className: 'una-parte' }, varias ? crea('h2', { className: 'parte', textContent: p.titulo }) : null,
    ...p.medios.map((m) => medio(m, enlace)), p.resto.length ? texto(p.resto) : null, p.pregunta ? crea('p', { className: 'pregunta', textContent: p.pregunta }) : null, ...contesta(t, p)))];
}
function contesta(t, p) {
  const sitio = sitioDe(t, p), x = enCola(sitio), r = x || p.respuesta, cambiando = corrige === sitio || !!borrador(sitio), dicho = (y) => [y.opcion, y.texto && `«${y.texto}»`].filter(Boolean).join('\n');
  const cambiar = boton('Cambiarla', () => { corrige = sitio; pinta(); document.querySelector(`[data-sitio="${CSS.escape(sitio)}"]`)?.scrollIntoView({ block: 'nearest' }); }, 'sutil');
  if (x?.adelantada && !cambiando) return [crea('div', { className: 'dicho' }, crea('small', { textContent: p.respuesta ? `Vale esta, del ${cuando(p.respuesta.fecha)}` : '' }), p.respuesta ? dicho(p.respuesta) : ''),
    crea('div', { className: 'dicho espera' }, crea('small', { textContent: 'Esta otra no salió: mientras, contestaste desde otro sitio' }), dicho(x)),
    boton('Enviar esta', () => { const y = encola(sitio, { ...x, adelantada: false, sobre: p.respuesta?.n || 0, corrige: p.respuesta && { fecha: p.respuesta.fecha } }); if (y) vacia(); pinta(); }, 'sutil'), boton('Descartarla', () => { saca(x.id); pinta(); }, 'sutil')];
  if (r && !cambiando) return [crea('div', { className: 'dicho' + (x ? ' espera' : ''), role: 'status' }, crea('small', { textContent: x ? (x.fallo ? 'Guardada, sin enviar todavía. ' + x.fallo : 'Enviando…') : `Contestaste el ${cuando(r.fecha)}` }), dicho(r)), x?.fallo ? boton('Enviar ahora', () => { cambia(x.id, { fallo: '' }); pinta(); vacia(); }, 'sutil') : null, cambiar];
  const b = { opcion: '', texto: '', ...(r && { opcion: r.opcion, texto: r.texto }), ...borrador(sitio) };
  const ops = crea('div', { className: 'opciones' }), txt = crea('textarea', { rows: 1, placeholder: 'O dilo con tus palabras', maxLength: 20000, value: b.texto }), deAviso = t.ficha.startsWith(DE_AVISO), env = boton(r ? 'Corregir' : deAviso ? 'Enviar' : 'Contestar', null, 'enviar'), mal = crea('p', { className: 'fallo', hidden: true, role: 'alert' });
  ops.setAttribute('role', 'radiogroup'); ops.setAttribute('aria-label', p.pregunta || 'Opciones'); txt.setAttribute('aria-label', 'Tu respuesta'); ops.dataset.sitio = sitio;
  const mira = () => { for (const o of ops.children) o.setAttribute('aria-checked', o.dataset.o === b.opcion); env.disabled = !(b.opcion || b.texto.trim()); };
  const guarda = () => { mal.hidden = ponBorrador(sitio, b); mal.textContent = 'Este navegador no me deja guardar lo que escribes: envíalo antes de salir.'; mira(); };
  if (deAviso) { ops.hidden = true; txt.placeholder = 'Contesta al aviso'; }
  ops.append(...p.opciones.map((o) => { const e = crea('button', { type: 'button', onclick: () => { b.opcion = b.opcion === o.texto ? '' : o.texto; guarda(); } }, crea('i', {}, trazo('decidido')), crea('span', {}, crea('b', { textContent: o.texto }), o.recomendada ? crea('em', { textContent: ' · recomendada' }) : null), o.supone ? crea('small', { textContent: mayus(o.supone) }) : null); e.dataset.o = o.texto; e.setAttribute('role', 'radio'); return e; }));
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
  if (!datos) return sinDatos();
  if (!avs.length) return [vacio('buzon', 'El buzón está vacío', 'Aquí llega solo lo importante: algo que ha salido, un aviso o una idea que te lleva la contraria.')];
  const sin = avs.filter((a) => !a.visto).length;
  return [titulo('Buzón', sin ? `${sin} sin leer` : 'Todo leído'), ...avs.map((a) => { const r = contestaAviso(a), suelto = r instanceof Node; return crea('article', { className: 'aviso' + (a.visto ? '' : ' nueva') }, crea('p', { className: 'de' }, a.visto ? null : crea('span', { className: 'punto' }), a.tipo, crea('time', { textContent: cuando(a.fecha) })), crea('h2', { textContent: a.titulo }), texto(bloques(a.texto)),
    a.medios.map((m) => medio({ ...m, pie: '' }, `https://github.com/${repo}/issues/${datos.buzon.number}#issuecomment-${a.n}`)),
    a.visto && !suelto ? null : crea('div', { className: 'acciones' }, a.visto ? null : conDibujo('decidido', 'Visto', () => { ponVisto(a.n); pinta(); vacia(); }, 'accion'), suelto ? r : null), suelto ? null : r); })];
}
const titulo = (t, dice) => crea('header', { className: 'titulo' }, crea('h1', { textContent: t }), dice ? crea('p', { className: 'num', textContent: dice }) : null);
/** Contestar a un aviso es una respuesta más, en la tarea del buzón. No se abre hasta que se pide. */
function contestaAviso(a) {
  const t = { n: datos.buzon.number, ficha: DE_AVISO + a.id, titulo: a.titulo, aviso: a.n }, p = { id: 'aviso', titulo: `aviso «${a.titulo}»`, pregunta: '', opciones: [] }, sitio = sitioDe(t, p);
  p.respuesta = vigente(datos.buzon.comments.nodes, t.ficha, p);
  return p.respuesta || enCola(sitio) || borrador(sitio) || corrige === sitio ? contesta(t, p) : conDibujo('mandar', 'Contestar', () => { corrige = sitio; pinta(); document.querySelector(`[data-sitio="${CSS.escape(sitio)}"]`)?.nextElementSibling.focus(); }, 'accion');
}

// --- Cómo va y el ritmo ---
const estado = () => leeEstado(datos?.movil?.body), loDelMovil = () => (datos?.movil?.comments.nodes || []);
const DIA = 86400000;
function hace(f) {
  const s = (Date.now() - f) / 60000, dias = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(f).setHours(0, 0, 0, 0)) / DIA);
  return s < 1 ? 'ahora mismo' : s < 60 ? `hace ${Math.floor(s)} min` : dias === 0 ? `hace ${Math.floor(s / 60)} h` : dias === 1 ? 'ayer' : dias < 7 ? `hace ${dias} días` : new Date(f).toLocaleDateString('es', { day: 'numeric', month: 'short' });
}
const deQueDia = (f) => { const d = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(f).setHours(0, 0, 0, 0)) / DIA); return d === 0 ? 'Hoy' : d === 1 ? 'Ayer' : mayus(new Date(f).toLocaleDateString('es', { ...(d < 7 && { weekday: 'long' }), day: 'numeric', month: 'long' })); };
const APAGADO = () => [vacio('marcha', 'Esta parte aún no está encendida', 'En el ordenador, tu coordinador tiene que lanzar «gh portal movil encender».')];

/** El ritmo como lo ve él: lo que acaba de pulsar cuenta ya, y se dice por dónde va. */
function ritmoDe(est) {
  const x = enCola('ritmo'), u = ultimoRitmo(loDelMovil());
  if (x) return { modo: x.modo, dice: x.fallo ? 'Guardado aquí, sin enviar todavía. ' + x.fallo : 'Enviando…', falta: true, x };
  if (u && u.id !== est?.ritmo.ultimo) return { modo: u.modo, dice: 'Enviado. El ordenador aún no lo ha visto.', falta: true };
  if (!est) return { modo: '', dice: '' };
  return { modo: est.ritmo.modo, dice: !est.ritmo.desde ? '' : (est.ritmo.visto ? 'El coordinador ya lo sabe' : 'Ya está en el ordenador; falta que lo lea el coordinador') + `. Puesto ${hace(est.ritmo.desde)}.` };
}
const sinLlegar = () => { const est = estado(); return ritmoDe(est).falta || mandadas(loDelMovil()).some((m) => !est?.mandado.has(m.id) && Date.now() - m.fecha < DIA); };

const SUPONE = { seguir: 'Al acabar un agente, entra el siguiente', acabar: 'No empieza nada nuevo', pausa: 'Guardan lo que tienen y paran' };
function comoVa(est) {
  if (!datos) return sinDatos();
  if (!datos.movil) return APAGADO();
  const r = ritmoDe(est), mal = crea('p', { className: 'fallo', role: 'alert', hidden: true }), ops = crea('div', { className: 'ritmo' }); ops.setAttribute('role', 'radiogroup'); ops.setAttribute('aria-label', 'El ritmo');
  ops.append(...Object.entries(MODOS).map(([k, nombre]) => {
    const b = crea('button', { type: 'button', onclick: () => {
      if (k === r.modo) return;
      if (!encola('ritmo', { clase: 'ritmo', modo: k, n: datos.movil.number })) { mal.textContent = 'Este navegador no me deja guardarlo, y sin eso no lo envío. Libera espacio y prueba otra vez.'; mal.hidden = false; return; }
      pinta(); vacia();
    } }, trazo(k), crea('span', { textContent: nombre })); b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', k === r.modo); return b;
  }));
  const callado = est && Date.now() - est.hora > 45 * 60000;
  return [crea('h1', { textContent: est?.ritmo.linea || 'Cómo va' }), callado ? crea('div', { className: 'nota' }, trazo('reloj'), crea('div', {}, `El ordenador no da señales desde ${new Date(est.hora).toDateString() === new Date().toDateString() ? 'las ' + hora(est.hora) : 'el ' + cuando(est.hora)}. Lo que mandes le llega cuando vuelva.`)) : null,
    est ? null : crea('p', { className: 'suave', textContent: 'El ordenador aún no ha contado cómo va.' }), ops, r.modo ? crea('p', { className: 'supone', textContent: SUPONE[r.modo] + '.' }) : null, r.dice ? crea('p', { className: 'llega' + (r.falta ? ' falta-llegar' : ''), role: 'status' }, trazo(r.falta ? 'reloj' : 'decidido'), r.dice) : null, r.x?.fallo ? boton('Enviar ahora', () => { cambia(r.x.id, { fallo: '' }); pinta(); vacia(); }, 'sutil') : null, mal,
    ...(est ? [est.marcha.length ? enMarcha(est, 4) : null, est.hechas.length ? seccion('Lo último hecho', '', lineas(est.hechas.slice(0, 4).map((t) => [t.titulo, hace(t.cuando)]), 'hechas')) : null,
      seccion('Lo que viene', est.luegos > 3 ? `${est.luegos} en cola` : '', est.luego.length ? lineas(est.luego.slice(0, 3).map((t) => [t])) : crea('p', { className: 'suave', textContent: est.frenadas ? 'Lo que queda espera a lo que contestes.' : 'No hay nada más listo para empezar.' })), loQueQueda(est, preguntas().find(faltan))] : [])];
}

// --- Mandar una idea o un fallo ---
function mandar(est) {
  if (!datos) return sinDatos();
  if (!datos.movil) return APAGADO();
  const b = { que: 'idea', texto: '', ...borrador('mandar') }; let foto = caja.lee('foto:borrador', '');
  const ops = crea('div', { className: 'dos segmentos' }), txt = crea('textarea', { rows: 4, placeholder: 'Escríbelo, o díctalo con el micrófono del teclado', maxLength: 20000, value: b.texto }), env = boton('Mandar', null, 'enviar'), mal = crea('p', { className: 'fallo', role: 'alert', hidden: true });
  const elige = crea('input', { type: 'file', accept: 'image/*', hidden: true }), hueco = crea('div', { className: 'foto' }), otra = conDibujo('foto', '', () => elige.click(), 'accion'), dice = (t) => { mal.textContent = t; mal.hidden = !t; };
  txt.setAttribute('aria-label', 'Lo que quieres mandar'); ops.setAttribute('role', 'radiogroup'); ops.setAttribute('aria-label', 'Qué es');
  const mira = () => { for (const o of ops.children) o.setAttribute('aria-checked', o.dataset.o === b.que); env.disabled = !(b.texto.trim() || foto); };
  const guarda = () => { dice(ponBorrador('mandar', b) ? '' : 'Este navegador no me deja guardar lo que escribes: mándalo antes de salir.'); mira(); };
  const enseña = async () => {
    otra.lastChild.textContent = foto ? 'Cambiar la foto' : 'Añadir una foto';
    if (!foto) return hueco.replaceChildren();
    try { hueco.replaceChildren(await dibuja(foto), soloDibujo('quita', 'Quitarla', () => { foto = ''; caja.quita('foto:borrador'); enseña(); mira(); })); } catch { foto = ''; caja.quita('foto:borrador'); enseña(); }
  };
  ops.append(...Object.entries(QUE).map(([k, t]) => { const e = conDibujo(k, t, () => { b.que = k; guarda(); }); e.dataset.o = k; e.setAttribute('role', 'radio'); return e; }));
  txt.oninput = () => { b.texto = txt.value; guarda(); };
  elige.onchange = async () => {
    const f = elige.files[0]; elige.value = ''; if (!f) return; dice(''); hueco.replaceChildren(crea('p', { className: 'suave', textContent: 'Preparando la foto…' }));
    try { const nueva = await encoge(f); if (caja.pon('foto:borrador', nueva)) foto = nueva; else dice('No cabe la foto en lo que guarda este navegador. Manda antes lo que tengas pendiente.'); } catch { dice('No entiendo esa imagen. Prueba con una captura o una foto normal.'); }
    await enseña(); mira();
  };
  env.onclick = () => {
    const id = nuevoId(), no = () => { caja.quita('foto:' + id); dice('Este navegador no me deja guardarlo, y sin eso no lo mando: se podría perder. Libera espacio y prueba otra vez.'); };
    if (foto) { caja.quita('foto:borrador'); if (!caja.pon('foto:' + id, foto)) { caja.pon('foto:borrador', foto); return no(); } }
    if (!encola('idea/' + id, { clase: 'idea', id, que: b.que, texto: b.texto.trim(), foto: !!foto, n: datos.movil.number })) { if (foto) caja.pon('foto:borrador', foto); return no(); }
    ponBorrador('mandar', null); pinta(true); scrollTo(0, 0); vacia();
  };
  mira(); enseña();
  return [titulo('Mandar algo'), ops, crea('div', { className: 'caja' }, txt, hueco, crea('div', { className: 'pie-caja' }, otra, env)), elige, mal, crea('div', { id: 'mandado' }, loMandado(est))];
}
function loMandado(est) {
  const enCamino = cola().filter((x) => x.clase === 'idea').reverse(), ids = new Set(enCamino.map((x) => x.id)), ya = mandadas(loDelMovil()).filter((m) => !ids.has(m.id));
  const enlace = `https://github.com/${repo}/issues/${datos?.movil?.number}`;
  // Por dónde va: enviado, visto por el ordenador y atendido.
  const PASOS = { espera: 0, enviado: 1, visto: 2, hecho: 3 }, mia = (m, como, clase, ...mas) => crea('li', { className: 'mandada' }, crea('p', { className: 'sobre' }, trazo(m.que), QUE[m.que], crea('time', { textContent: hace(m.fecha) }), crea('span', { className: 'pasos' }, [1, 2, 3].map((k) => crea('i', { className: k <= PASOS[clase] ? 'si' : k === PASOS[clase] + 1 ? 'en-ello' : '' })))), m.texto ? crea('p', { textContent: m.texto }) : null, m.foto?.id ? medio(m.foto, enlace) : m.foto || m.conFoto ? crea('small', { textContent: 'Con una foto' }) : null, crea('p', { className: 'como ' + clase, role: 'status' }, como), ...mas);
  const lista = [...enCamino.map((x) => mia(x, x.fallo ? 'Guardado aquí, sin enviar todavía. ' + x.fallo : 'Enviando…', 'espera', x.fallo ? boton('Enviar ahora', () => { cambia(x.id, { fallo: '' }); pinta(); vacia(); }, 'sutil') : null)),
    ...ya.slice(0, 12).map((m) => { const e = est?.mandado.get(m.id); return e?.atendida ? mia(m, [crea('b', { textContent: 'Atendido. ' }), e.queda], 'hecho') : mia(m, e ? 'Lo tiene el coordinador, sin atender todavía.' : 'Enviado. El ordenador aún no lo ha visto.', e ? 'visto' : 'enviado'); })];
  return [nota(), ...(lista.length ? [crea('h2', { textContent: 'Lo que has mandado' }), crea('ul', {}, lista)] : [crea('p', { className: 'suave', textContent: 'Le llega a tu coordinador, y aquí verás en qué queda.' })])].filter(Boolean);
}

// --- Lo que ya decidió ---
const enVariables = (mas) => { const [cuenta, nombre] = repo.split('/'); return { cuenta, repo: nombre, ...mas }; };
function decidido(est) {
  if (!datos) return sinDatos();
  if (!est?.decididas.length) return [vacio('decidido', 'Todavía no has decidido nada', 'Cada respuesta tuya quedará aquí, con lo que salga de ella.')];
  return [titulo('Lo que decidiste'), crea('ul', { className: 'decisiones' }, est.decididas.map((d) => crea('li', {}, crea('button', { type: 'button', onclick: () => va('d' + d.n) }, crea('small', { textContent: `${d.titulo} · ${deQueDia(d.cuando)}` }), crea('b', { textContent: d.respuesta ? mayus(d.respuesta) : 'Sin nada escrito' }), d.queda ? crea('p', { className: 'sale' }, crea('i'), mayus(d.queda)) : null, trazo('sigue')))))];
}
/** Una pregunta ya cerrada se pide al abrirla: con sus imágenes, como la vio. */
async function leePasada(n) {
  const antes = pasadas.get(n); if (antes === 'leyendo' || (antes?.leida && Date.now() - antes.leida < 20000)) return;
  pasadas.set(n, antes?.comments ? antes : 'leyendo');
  try { const i = (await pide('/graphql', { query: LEE_PASADA, variables: enVariables({ n }) })).data.repository.issue; pasadas.set(n, { ...i, leida: Date.now() }); }
  catch (x) { if (x.que === 'cambio') return pasadas.delete(n); if (!antes?.comments) pasadas.set(n, { fallo: x instanceof Fallo ? x.message : 'No entiendo lo que ha contestado GitHub.' }); }
  pinta();
}
function laPasada(est) {
  const d = est?.decididas.find((x) => x.n === pasada), i = pasadas.get(pasada), t = i?.comments ? pregunta(i, () => false, siempre()) : null, varias = t?.partes.length > 1;
  const fin = d ? [sobre('decidido', `Lo decidiste ${deQueDia(d.cuando).toLowerCase()}`)] : [], dijo = d ? [crea('div', { className: 'dicho' }, crea('small', { textContent: 'Lo que dijiste' }), d.respuesta ? mayus(d.respuesta) : 'Sin apuntar'), d.queda ? crea('p', { className: 'queda' }, crea('b', { textContent: 'En qué quedó. ' }), d.queda) : null] : [];
  if (!t) return [...fin, crea('h1', { textContent: d?.titulo || 'Lo que decidiste' }), ...dijo, i === 'leyendo' ? cargando('hueco') : i?.fallo ? crea('div', { className: 'falta' }, trazo('fallo'), 'No he podido traer lo que viste. ' + i.fallo, boton('Probar otra vez', () => leePasada(pasada))) : null];
  return [...fin, crea('h1', { textContent: t.titulo }), ...dijo, ...t.partes.flatMap((p) => [varias ? crea('h2', { className: 'parte', textContent: p.titulo }) : null, ...p.medios.map((m) => medio(m, `https://github.com/${repo}/issues/${t.n}`, () => leePasada(t.n))), p.resto.length ? texto(p.resto) : null, p.pregunta ? crea('p', { className: 'pregunta', textContent: p.pregunta }) : null])];
}

// --- La galería ---
/** Se pide aparte y solo al entrar. Las direcciones de las imágenes duran cinco minutos: se vuelve a leer si hace más. */
function leeLaGaleria(vale = VALE) {
  if (galeriaLeyendo) return galeriaLeyendo;
  if (galeria?.viva && Date.now() - galeria.leido < vale) return Promise.resolve();
  return galeriaLeyendo = (async () => {
    try {
      let antes = null, body = '', comentarios = [], hay = false;
      for (let k = 0; k < 6; k++) { // las que valen pueden estar en comentarios de hace tiempo
        const i = (await pide('/graphql', { query: LEE_GALERIA, variables: enVariables({ antes }) })).data.repository.galeria.nodes[0]; if (!i) break;
        hay = true; body = i.body; comentarios = [...i.comments.nodes, ...comentarios]; antes = i.comments.pageInfo.startCursor;
        const estan = new Set(comentarios.map((c) => c.databaseId)); if (!i.comments.pageInfo.hasPreviousPage || quePiezas(body).every((c) => estan.has(c))) break;
      }
      const suyas = new Set(quePiezas(body)); comentarios = comentarios.filter((c) => suyas.has(c.databaseId));
      galeria = { hay, body, comentarios, leido: Date.now(), viva: true }; galeriaFallo = null;
      caja.pon('galeria', { ...galeria, viva: false, comentarios: comentarios.map(({ bodyHTML, ...c }) => c) });
    } catch (x) { galeriaFallo = x instanceof Fallo ? x : new Fallo('otro', 'No entiendo lo que ha contestado GitHub.'); if (x.que === 'cambio') galeriaFallo = null; }
    galeriaLeyendo = null; pinta();
  })();
}
/** La portada enseña lo último hecho: se pide detrás de lo que le espera, que es lo primero. */
const enPortada = () => { if (vista === 'para' && !abierta && datos?.movil && !fallo && !leyendo && !(galeria?.viva && Date.now() - galeria.leido < VALE)) { leeLaGaleria(); pinta(); } };
const laDeAhora = () => (galeria?.hay ? leeGaleria(galeria.body, galeria.comentarios) : null), FAVORITAS = '\0favoritas';
const filtradas = (g) => g.piezas.filter((p) => !filtro || (filtro === FAVORITAS ? p.favorita : p.temas.includes(filtro)));
// Cada pieza, con la forma de lo que es: se apunta al verla la primera vez, y así la próxima ya tiene su hueco.
const formas = caja.lee('formas', {});
function lamina(p, suya) {
  const e = crea('span', { className: 'lamina' }, p.mini?.src ? imagen(p.mini, true, null, () => leeLaGaleria(20000)) : crea('span', { className: 'sin' }, trazo('galeria')), p.clase === 'video' || p.favorita ? crea('span', { className: 'marcas' }, p.favorita ? crea('span', {}, trazo('estrella')) : null, p.clase === 'video' ? crea('span', {}, trazo('seguir')) : null) : null);
  if (suya) { suya.style.setProperty('--f', formas[p.id] || 1.4); const i = e.querySelector('img'); i?.addEventListener('load', () => { const f = Math.round(100 * Math.min(1.9, Math.max(.85, i.naturalWidth / i.naturalHeight || 1.4))) / 100; if (formas[p.id] !== f) { formas[p.id] = f; caja.pon('formas', formas); suya.style.setProperty('--f', f); } }); }
  return e;
}
function laGaleria() {
  const g = laDeAhora();
  if (!g) return galeriaLeyendo || (!galeria && !galeriaFallo) ? [titulo('Galería'), cargando('cuadritos')] : galeria && !galeriaFallo ? (galeria.hay ? [vacio('galeria', 'Aún no hay nada en la galería', 'Lo mejor de lo que se vaya haciendo irá quedando aquí.')] : APAGADO()) : [titulo('Galería'), vacio('sinred', galeriaFallo?.message || 'Aún no he podido leer nada.')];
  if (filtro && !filtradas(g).length) filtro = '';
  const chapas = [['', 'Todo'], ...(g.piezas.some((p) => p.favorita) ? [[FAVORITAS, 'Favoritas']] : []), ...g.temas.map((t) => [t, t])].map(([k, t]) => { const b = k === FAVORITAS ? conDibujo('estrella', t) : boton(t); b.onclick = () => { filtro = k; pinta(); }; b.setAttribute('aria-pressed', filtro === k); return b; });
  const dias = new Map(); for (const p of filtradas(g)) { const d = deQueDia(p.cuando); dias.set(d, [...(dias.get(d) || []), p]); }
  const barra = crea('div', { className: 'chapas' }, chapas); barra.dataset.k = 'chapas-' + filtro; // al llegar algo nuevo no vuelve al principio
  return [titulo('Galería', cuantas(g.piezas.length, 'pieza', 'piezas')), !galeria.viva && !galeriaLeyendo ? crea('div', { className: 'nota' }, trazo('sinred'), crea('div', {}, 'Sin conexión no puedo enseñar las imágenes.')) : null, barra,
    ...[...dias].map(([d, l]) => crea('section', { className: 'jornada' }, crea('h2', {}, crea('b', { textContent: d }), ` ${cuantas(l.length, 'pieza', 'piezas')}`), crea('ul', { className: 'cuadros' }, l.map((p) => { const li = crea('li'), b = crea('button', { type: 'button', onclick: () => va('ver-' + p.id) }, lamina(p, li), crea('small', { textContent: p.pie })); b.setAttribute('aria-label', (p.clase === 'video' ? 'Vídeo: ' : '') + (p.pie || 'Imagen')); li.append(b); return li; }))))];
}

/** La galería a pantalla entera, para enseñarla: solo la imagen y qué es. Se pasa con el dedo. */
let vigia = null;
function visor() {
  const v = $('visor'), g = pieza && laDeAhora(), lista = g ? filtradas(g) : [], n = lista.findIndex((p) => p.id === pieza);
  if (n < 0) { if (!v.hidden) { vigia?.disconnect(); v.hidden = true; v.replaceChildren(); document.documentElement.classList.remove('quieta'); } return; }
  if (!v.hidden) return;
  const pie = crea('p'), cuenta = crea('small'), tira = crea('div', { className: 'tira' }), relee = () => leeLaGaleria(20000);
  const dice = (k) => { antes.disabled = !k; otra.disabled = k === lista.length - 1; pie.textContent = lista[k].pie; cuenta.textContent = `${k + 1} de ${lista.length}`; for (const e of tira.querySelectorAll('video')) if (e.parentElement !== tira.children[k]) e.pause(); };
  const carga = (h, p) => {
    if (h.childElementCount) return; const m = p.entera, no = (t) => h.replaceChildren(crea('p', {}, trazo('galeria'), t));
    if (m?.falta) return no(`Esta solo se ve en el ordenador: ${m.falta}.`);
    const src = m && (firmada(m.id) || m.src); if (!src) return no('Sin conexión no puedo enseñarla.');
    h.append(imagen({ ...m, src, pie: p.pie }, false, () => no('No he podido cargarla.'), relee));
  };
  tira.append(...lista.map(() => crea('div', { className: 'pagina' })));
  vigia?.disconnect(); vigia = new IntersectionObserver((es) => { for (const e of es) { const k = [...tira.children].indexOf(e.target); if (e.isIntersecting) carga(e.target, lista[k]); } }, { root: tira, rootMargin: '0px 100%' }); // la que se ve y las de al lado
  const pasa = (d) => tira.scrollBy({ left: d * tira.clientWidth, behavior: 'smooth' }), antes = soloDibujo('atras', 'La anterior', () => pasa(-1)), otra = soloDibujo('sigue', 'La siguiente', () => pasa(1));
  tira.addEventListener('scroll', () => { const k = Math.round(tira.scrollLeft / tira.clientWidth); if (lista[k]) dice(k); }, { passive: true });
  v.replaceChildren(tira, crea('div', { className: 'pie' }, pie, cuenta), crea('div', { className: 'mandos' }, antes, boton('Cerrar', atras), otra)); v.hidden = false; document.documentElement.classList.add('quieta');
  tira.scrollLeft = n * tira.clientWidth; dice(n); for (const h of tira.children) vigia.observe(h);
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
    if (caja.lee('de', n) !== n) { caja.vacia('repo'); datos = galeria = null; pasadas = new Map(); } // lo de otro repo no vale en este
    if (!caja.pon('llave', k) || !caja.pon('repo', n) || !caja.pon('de', n)) dice('Este navegador no me deja guardar la llave: te la pedirá cada vez.');
    l.value = ''; vista = 'para'; abierta = pasada = 0; pinta(); lee();
  };
  return [crea('span', { className: 'marca' }, trazo('tuyo')), crea('h1', { textContent: 'Tu panel, en el móvil' }), crea('p', { className: 'suave', textContent: 'Hace falta una llave de GitHub que solo abra las tareas de tu proyecto. Se guarda en este navegador y solo se le enseña a GitHub.' }),
    crea('label', {}, 'Tu repositorio', r), crea('h2', { textContent: 'Crear la llave' }),
    crea('ol', { className: 'pasos' }, [['Abre GitHub con el botón de abajo. El nombre, los 90 días y el permiso ya deberían venir puestos.'], ['En ', crea('b', { textContent: 'Repository access' }), ' elige ', crea('b', { textContent: 'Only select repositories' }), ' y marca solo el tuyo.'],
      ['En ', crea('b', { textContent: 'Permissions' }), ' tiene que poner ', crea('b', { textContent: 'Issues: Read and write' }), ' y nada más («Metadata» se pone sola).'], ['Pulsa ', crea('b', { textContent: 'Generate token' }), ' y cópiala: solo se enseña una vez.'], ['Vuelve aquí y pégala.']].map((x) => crea('li', {}, x))),
    crear, crea('label', {}, 'La llave', l), env, mal].map((e) => { if (e === crear) e.className = 'enviar segundo'; return e; });
}
function ajustes() {
  const borra = boton('Borrar la llave de este móvil', () => {
    const n = cola().length;
    zona.replaceChildren(crea('p', { className: 'suave', textContent: `Se borra la llave y todo lo guardado aquí${n ? `, también ${n === 1 ? 'una cosa' : n + ' cosas'} sin enviar` : ''}. Lo que ya está en GitHub no se toca.` }), boton('Sí, borrar', olvida, 'sutil mal'), boton('No', () => pinta(true), 'sutil'));
  }, 'sutil mal'), zona = crea('div', {}, borra);
  return [titulo('Ajustes'), fallo && fallo.que !== 'red' ? crea('p', { className: 'fallo', textContent: fallo.message }) : null, crea('dl', { className: 'datos' }, crea('dt', { textContent: 'Repositorio' }), crea('dd', { textContent: repo }), crea('dt', { textContent: 'La llave acaba en' }), crea('dd', { textContent: '…' + llave.slice(-4) })),
    boton('Poner otra llave', () => { llave = ''; fallo = null; caja.quita('llave'); history.replaceState(null, '', location.pathname); vista = 'para'; abierta = 0; pinta(); scrollTo(0, 0); }, 'sutil'), zona,
    crea('h2', { textContent: 'Si pierdes el móvil' }), crea('p', { className: 'suave' }, 'Entra en GitHub desde otro sitio, abre tus llaves, elige esta y pulsa ', crea('b', { textContent: 'Delete' }), '. Deja de valer al momento.'), fuera(LLAVES, 'Tus llaves en GitHub', 'sutil'),
    crea('h2', { textContent: 'Que te avise' }), crea('p', { className: 'suave', textContent: 'Esta página no puede avisarte si está cerrada, pero la aplicación de GitHub sí, cuando algo pasa a esperarte. Antes tiene que encenderlo tu coordinador. Luego, una vez:' }),
    crea('ol', { className: 'pasos' }, [['Instala GitHub desde Google Play y entra con tu cuenta.'], ['En ella: ', crea('b', { textContent: 'Profile' }), ' › el engranaje › ', crea('b', { textContent: 'Configure Notifications' }), '.'], ['Enciende ', crea('b', { textContent: 'Assignments' }), ' y apaga lo demás.'], ['Si Android pregunta, deja que mande notificaciones.']].map((x) => crea('li', {}, x))),
    crea('h2', { textContent: 'Tenerlo a mano' }), crea('p', { className: 'suave', textContent: 'En Chrome, menú de los tres puntos › «Añadir a la pantalla de inicio».' })];
}
function olvida() { clearTimeout(reloj); clearTimeout(seguimiento); caja.vacia(); llave = repo = ''; datos = fallo = galeria = galeriaFallo = null; pasadas = new Map(); filtro = ''; pasada = 0; leido = 0; cerradas = new Set(); history.replaceState(null, '', location.pathname); vista = 'para'; abierta = 0; pinta(); scrollTo(0, 0); }

// --- Moverse: el gesto de «atrás» del móvil vuelve a la lista ---
function deLaDireccion() { const h = location.hash.slice(1); abierta = +(/^t(\d+)$/.exec(h)?.[1] || 0); pasada = +(/^d(\d+)$/.exec(h)?.[1] || 0); pieza = /^ver-([\w-]+)$/.exec(h)?.[1] || ''; vista = pasada ? 'decidido' : ['buzon', 'ajustes', 'va', 'mandar', 'decidido', 'galeria'].includes(h) ? h : pieza ? 'galeria' : 'para'; corrige = '';
  if (vista === 'galeria' && llave) leeLaGaleria(); if (pasada && llave) leePasada(pasada); pinta(); if (llave) enPortada(); scrollTo(0, (history.state?.alto) || 0);
  const donde = abierta || pasada || vista, h_ = $('hoja'); if (donde !== estaba) { h_.classList.remove('entra', 'dentro'); void h_.offsetWidth; h_.classList.add(abierta || pasada || ['ajustes', 'decidido'].includes(vista) ? 'dentro' : 'entra'); estaba = donde; } }
function va(h) { history.replaceState({ ...history.state, alto: scrollY }, ''); history.pushState({ dentro: true }, '', h ? '#' + h : location.pathname); deLaDireccion(); }
const abre = (n) => va('t' + n), ve = (v) => { if (v !== vista || abierta || pasada) va(v === 'para' ? '' : v); }, atras = () => { if (history.state?.dentro) history.back(); else { history.replaceState(null, '', location.pathname); deLaDireccion(); } };

if (top === self) { // dentro de otra página no se enseña
  history.scrollRestoration = 'manual';
  const u = llave && caja.lee('ultimo'); if (u) { datos = u.datos; leido = u.leido; }
  const g = llave && caja.lee('galeria'); if (g) galeria = g;
  addEventListener('popstate', deLaDireccion); if (llave) lee(); deLaDireccion();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && llave && Date.now() - leido > 60000) lee(); });
  addEventListener('online', () => { if (llave) lee(); });
  addEventListener('storage', (e) => { if (e.key === 'panel-movil:llave') location.reload(); });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register(window.trustedTypes ? trustedTypes.createPolicy('sw', { createScriptURL: () => 'sw.js' }).createScriptURL('') : 'sw.js').catch(() => {});
}
