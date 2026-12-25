// Lo que dicen los comentarios de GitHub, y cómo se escribe una respuesta. Sin página ni red: se puede probar con node.
// La ficha y las respuestas se entienden igual que en el panel del ordenador: si cambia allí, cambia aquí.

export const MARCA = '<!-- respuesta-del-panel', DE_SIEMPRE = ['Me gusta', 'Cambiaría algo', 'No me gusta'], DE_AVISO = 'aviso-';
const APARTADOS = ['que he hecho', 'que he comprobado', 'que no he comprobado', 'que he tenido que adivinar', 'fuera de mi encargo', 'que hay que ver', 'para la galeria'];
const IMAGENES = /\.(jpe?g|png|gif|webp|svg)$/i, VIDEOS = /\.(mp4|webm|mov)$/i, PAGINAS = /\.(md|html)$/i;
const FICHA = /^\s{0,3}(#{1,5})\s+Ficha(?![\p{L}\p{N}_])\s*[:·.—-]*\s*(.*?)\s*#*\s*$/iu;
const ROTULO = /^\s*(?:[-*]\s+)?\**(Ver|Opciones|Sin imagen)\s*(?::\s*\**|\**\s*:)\s*(.*)$/i;
const ANTES = /^\s*(?:[-*]\s+)?\**Antes\s*(?::\s*\**|\**\s*:)\s*(.*(?:`|\]\().*)?$/i, DE_ANTES = /^antes(?![\p{L}\p{N}_])/iu;
const RECOMENDADA = /\s*(?:[([]\s*recomendad[ao]\s*[)\]]|(?:←|<-|—|–|-|·)\s*recomendad[ao]\s*\.?\s*$)/i;

const limpio = (t) => t.replace(/\*\*|`/g, '').trim();
const llano = (t) => t.toLowerCase().normalize('NFD').replace(/\p{Mn}/gu, '').replace(/^[ \t:.*#]+|[ \t:.*#]+$/g, '');
const sinNotas = (t) => t.replace(/<!--[\s\S]*?-->/g, '');
export const clase = (ruta) => IMAGENES.test(ruta) ? 'imagen' : VIDEOS.test(ruta) ? 'video' : PAGINAS.test(ruta) ? 'pagina' : '';

function esApartado(linea) {
  const m = /^\s{0,3}#{1,6}\s+(.*)$/.exec(linea) || /^\s*\*\*(.+?)\*\*:?\s*(.*)$/.exec(linea);
  return !!m && APARTADOS.some((a) => llano(m[1]).startsWith(a));
}

function opcion(o) {
  const recomendada = RECOMENDADA.test(o); o = o.replace(RECOMENDADA, '').trim();
  const m = /^\*\*(.+?)\*\*\s*[:.,;—–-]*\s*(.*)$/.exec(o) || /^(.+?)\s*(?::|—|–)\s+(.*)$/.exec(o) || [, o, ''];
  return { texto: limpio(m[1]).replace(/:+$/, ''), supone: limpio(m[2]), recomendada };
}

/** Lo que cita una línea de «Ver»: [{ruta, pie}]. Con una sola cita, el resto de la línea es su pie. */
function citasDe(linea) {
  linea = linea.replace(/^\s*(?:[-*]|\d+[.)])\s+/, '').trim();
  const dichas = [...linea.matchAll(/`([^`]+)`|!?\[([^\]]*)\]\(([^)\s]+)\)/g)];
  if (!dichas.length) return /^gh portal /.test(linea) ? [{ ruta: linea, pie: '' }] : linea.split(/\s+/).filter((x) => x.includes('/')).map((x) => ({ ruta: x.replace(/^[,;]+|[,;]+$/g, ''), pie: '' }));
  if (dichas.length === 1 && dichas[0][1]) return [{ ruta: dichas[0][1], pie: linea.replace(dichas[0][0], '').replace(/^[ :·.,—–()-]+|[ :·.,—–()-]+$/g, '').replaceAll('**', '') }];
  return dichas.map((d) => ({ ruta: d[1] || d[3], pie: d[2] || '' }));
}
const deAntes = (citas) => citas.map((c) => ({ ruta: c.ruta, pie: DE_ANTES.test(c.pie) ? c.pie : 'Antes' + (c.pie ? ' · ' + c.pie : '') }));

function parte(titulo, lineas) {
  const texto = [], citas = [], opciones = []; let sinImagen = null, en = '';
  for (const l of lineas) {
    const m = ROTULO.exec(l), punto = /^\s*(?:[-*]|\d+[.)])\s+(?:\[[ xX]\]\s+)?(.*\S)/.exec(l), antes = ANTES.exec(l);
    if (antes) { en = 'antes'; if (antes[1]) citas.push(...deAntes(citasDe(antes[1]))); }
    else if (en === 'antes' && !m && l.includes('`') && citasDe(l).length) citas.push(...deAntes(citasDe(l)));
    else if (m) {
      en = m[1].toLowerCase();
      if (en === 'ver' && m[2].trim()) citas.push(...citasDe(m[2]));
      else if (en === 'sin imagen') { sinImagen = m[2].replace(/^[ *]+|[ *]+$/g, ''); en = ''; }
    } else if (en === 'ver' && (punto || l.includes('`') || l.trim().startsWith('![')) && citasDe(l).length) citas.push(...citasDe(l));
    else if (en === 'opciones' && punto) opciones.push(opcion(punto[1]));
    else if (l.trim()) { en = ''; texto.push(l); }
    else if (!en) texto.push(l);
  }
  return { titulo, texto: texto.join('\n').trim(), citas, opciones, sinImagen };
}

function unaFicha(lineas, inicio) {
  const [, almohadillas, titulo] = FICHA.exec(lineas[inicio]), trozos = [['', []]];
  for (const l of lineas.slice(inicio + 1)) {
    const t = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(l);
    if ((t && t[1].length <= almohadillas.length) || esApartado(l)) break; // otro apartado del comentario, u otra ficha: esta acaba aquí
    if (t) trozos.push([t[2].replace(/\*\*|`/g, ''), []]); else trozos.at(-1)[1].push(l);
  }
  let partes = trozos.map((t) => parte(...t)); const e = partes[0];
  if (partes.length > 1 && !e.citas.length && !e.opciones.length && e.sinImagen === null) { // lo de antes de la primera parte vale para todas
    partes = partes.slice(1); for (const p of partes) p.texto = (e.texto + '\n\n' + p.texto).trim();
  }
  return { titulo, partes };
}

/** La ficha de un comentario: {titulo, partes: [{id, titulo, texto, citas, opciones, sinImagen}]}, o null si no trae ninguna. */
export function leeFicha(texto) {
  const lineas = sinNotas((texto || '').replaceAll('\r', '').replace(/^\s*```[\s\S]*?^\s*```\s*?$/gm, '')).split('\n'), hay = []; let visto = 0;
  lineas.forEach((l, n) => {
    const m = FICHA.exec(l);
    if (m && (!hay.length || m[1].length <= visto || lineas.slice(hay.at(-1).n, n).some(esApartado))) { visto = m[1].length; hay.push({ n, ...unaFicha(lineas, n) }); }
  });
  if (!hay.length) return null;
  let { titulo, partes } = hay[0];
  if (hay.length > 1) { titulo = ''; partes = hay.flatMap((f) => f.partes.map((p) => ({ ...p, titulo: [f.titulo.replace(/\*\*|`/g, ''), p.titulo].filter(Boolean).join(': ') }))); }
  const usados = {};
  for (const p of partes) { const i = llano(p.titulo).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'unica'; usados[i] = (usados[i] || 0) + 1; p.id = usados[i] === 1 ? i : `${i}-${usados[i]}`; }
  return { titulo, partes };
}

/** El texto en trozos: {k: 'p' | 'h' | 'ul' | 'tabla', …}. Quien lo pinta lo pone como texto. */
export function bloques(texto) {
  const salida = []; let p = [], lista = [], tabla = [];
  const cierra = () => {
    if (p.length) salida.push({ k: 'p', t: p.join(' ') });
    if (lista.length) salida.push({ k: 'ul', li: lista });
    if (tabla.length) salida.push({ k: 'tabla', filas: tabla.filter((f) => !/^[\s|:-]+$/.test(f)).map((f) => f.replaceAll('\\|', '\0').replace(/^\||\|$/g, '').split('|').map((c) => c.replaceAll('\0', '|').trim())) });
    p = []; lista = []; tabla = [];
  };
  for (const l of sinNotas(texto || '').split('\n')) {
    const titulo = /^\s{0,3}#{1,6}\s+(.*)/.exec(l), punto = /^\s*(?:[-*]|\d+[.)])\s+(.*)/.exec(l);
    if (!l.trim()) cierra();
    else if (titulo) { cierra(); salida.push({ k: 'h', t: titulo[1] }); }
    else if (l.trim().startsWith('|')) { if (p.length || lista.length) cierra(); tabla.push(l.trim()); }
    else if (punto) { if (p.length || tabla.length) cierra(); lista.push(punto[1]); }
    else if (lista.length && l.startsWith('  ')) lista.push(lista.pop() + ' ' + l.trim());
    else { if (lista.length || tabla.length) cierra(); p.push(l.trim().replace(/^[> ]+/, '')); }
  }
  cierra(); return salida;
}

/** Un trozo de línea partido por su formato: [{k: '' | 'b' | 'i' | 'code' | 'a', t, url}]. Solo enlaces a webs. */
export function enLinea(t) {
  const salida = [], pon = (k, x, url) => { if (x) salida.push({ k, t: x, url }); };
  t = t.replace(/!\[([^\]]*)\]\([^)\s]+\)/g, '$1'); let desde = 0;
  for (const m of t.matchAll(/`([^`]+)`|\*\*(.+?)\*\*|(?<![\p{L}\p{N}_*])\*([^*\s][^*]*?)\*(?![\p{L}\p{N}_*])|\[([^\]]+)\]\(([^)\s]+)\)/gu)) {
    pon('', t.slice(desde, m.index)); desde = m.index + m[0].length;
    if (m[1]) pon('code', m[1]); else if (m[2]) pon('b', limpio(m[2])); else if (m[3]) pon('i', m[3]); else pon(/^https?:\/\//.test(m[5]) ? 'a' : '', limpio(m[4]), m[5]);
  }
  pon('', t.slice(desde)); return salida;
}

/** De los trozos de un texto, la pregunta que hace y lo demás. Si no hay una que se pueda separar de su frase, '' y todo. */
export function preguntaDe(trozos) {
  for (const [patron, varias] of [[/\*\*(¿[^*?`[]*\?)\*\*/g, true], [/(¿[^*?`[]*\?)/g, false]]) {
    const hay = trozos.flatMap((b, n) => b.k !== 'p' ? [] : [...b.t.matchAll(patron)].filter((m) => /(?:^|[.:!?…]\s)$/.test(b.t.slice(0, m.index)) && /^(?:\s|$)/.test(b.t.slice(m.index + m[0].length))).map((m) => ({ n, m })));
    if (!hay.length || (hay.length > 1 && !varias)) continue;
    const { n, m } = hay.at(-1), t = trozos[n].t, queda = (t.slice(0, m.index).trimEnd() + ' ' + t.slice(m.index + m[0].length).trimStart()).trim();
    return { pregunta: m[1], resto: trozos.flatMap((b, i) => i !== n ? [b] : queda ? [{ ...b, t: queda }] : []) };
  }
  return { pregunta: '', resto: trozos };
}

// --- Los adjuntos ---

const ADJUNTO = /https:\/\/github\.com\/user-attachments\/assets\/([0-9a-f-]{36})/g, FIRMADA = /https:\/\/private-user-images\.githubusercontent\.com\/[^"'<>\s]+/g;
/** Quita del texto las imágenes y las direcciones sueltas de lo adjunto: se enseñan aparte. */
export const sinAdjuntos = (t) => t.replace(/!\[[^\]]*\]\(https:\/\/github\.com\/user-attachments\/[^)\s]+\)|<(?:img|video)\b[^>]*user-attachments[^>]*>(?:<\/video>)?/g, '').replace(/^[ \t]*https:\/\/github\.com\/user-attachments\/\S+[ \t]*$/gm, '');

/** Lo adjunto en un comentario, por orden: [{id, src, clase, ruta, parte, pie, antes, falta}]. `src` es la dirección firmada, que vale cinco minutos, o ''
 *  si GitHub no la da. Encima de cada uno, el ordenador dice cuál es ; lo que no pudo subir lleva `falta`, con el motivo, y nada debajo. */
export function adjuntosDe(c) {
  const firmadas = new Map(), vistos = new Set(), salida = [];
  for (const [u] of (c.bodyHTML || '').matchAll(FIRMADA)) { const src = u.replaceAll('&amp;', '&'), id = /-([0-9a-f]{8}-[0-9a-f-]{27})\.(\w+)\?/.exec(src); if (id) firmadas.set(id[1], { src, ext: id[2] }); }
  let dicho = null;
  for (const l of c.body.replaceAll('\r', '').split('\n')) {
    const m = /^<!-- medio (\{.*\}) -->\s*$/.exec(l);
    if (m) {
      try { const d = JSON.parse(m[1]), t = (x) => (typeof x === 'string' ? x : ''); dicho = { ruta: t(d.ruta), parte: t(d.parte), pie: t(d.pie), antes: d.antes === true, falta: t(d.falta), clase: d.clase === 'video' ? 'video' : 'imagen' }; } catch { dicho = null; }
      if (dicho?.falta) { salida.push({ id: '', src: '', ...dicho }); dicho = null; }
      continue;
    }
    for (const a of l.matchAll(ADJUNTO)) if (!vistos.has(a[1])) {
      const f = firmadas.get(a[1]), solo = clase('x.' + (f?.ext || '')) || (l.slice(0, a.index).endsWith('](') || /<img\b/.test(l) ? 'imagen' : 'video');
      vistos.add(a[1]); salida.push({ ruta: '', parte: '', pie: '', antes: false, falta: '', ...dicho, id: a[1], src: f?.src || '', clase: solo }); dicho = null;
    }
  }
  return salida;
}

// --- Las respuestas ---

/** Lo que dice un comentario de respuesta: {id, ficha, parte, opcion, texto, n, fecha}, o null si no lo es. */
export function leeRespuesta(c) {
  if (!c.body.startsWith(MARCA)) return null;
  const lin = c.body.replaceAll('\r', '').split('\n'), dato = (k) => new RegExp(` ${k}=(\\S+)`).exec(lin[0])?.[1] || '';
  const corte = lin.findIndex((l) => l.startsWith('>')), op = lin.slice(1, corte < 0 ? undefined : corte).map((l) => /^\*\*(.+)\*\*$/.exec(l)?.[1]).find((x) => x && !x.startsWith('Corrige '));
  return { id: dato('id'), ficha: dato('ficha'), parte: dato('parte'), titulo: /^### Respuesta del dueño · (.*)$/.exec(lin[1] || '')?.[1] || '', opcion: op || '',
    texto: lin.filter((l) => l.startsWith('>')).map((l) => l.replace(/^> ?/, '')).join('\n'), n: c.databaseId, url: c.url || '', fecha: c.createdAt };
}

/** La última que contesta a esa parte de esa ficha, venga de donde venga. Las de antes de decir a qué ficha contestan valen si van detrás de ella. */
export function vigente(comentarios, ficha, p) {
  const vistas = new Set(), una = (r) => r && !vistas.has(r.id) && vistas.add(r.id); // con el mismo número, cuenta la primera: es la misma, que salió dos veces
  return comentarios.map(leeRespuesta).filter((r) => una(r) && (r.ficha ? r.ficha === ficha && r.parte === p.id : r.n > +ficha.slice(1) && r.titulo === p.titulo)).at(-1) || null;
}

const dos = (n) => String(n).padStart(2, '0');
export const fechaCorta = (f) => { const d = new Date(f); return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())} ${dos(d.getHours())}:${dos(d.getMinutes())}`; };

/** El comentario de una respuesta. Lleva las mismas líneas que el del ordenador. `r`: {id, ficha, parte, parteTitulo, opcion, texto, fecha, corrige: {fecha, url}} */
export function comentario(r) {
  const lin = [`${MARCA} id=${r.id} ficha=${r.ficha} parte=${r.parte} desde=movil -->`, '### Respuesta del dueño' + (r.parteTitulo ? ' · ' + r.parteTitulo : '')];
  if (!r.ficha.startsWith(DE_AVISO)) lin.push('', r.opcion ? `**${r.opcion}**` : '*Sin elegir opción, solo comentario.*');
  if (r.texto) lin.push('', ...r.texto.split('\n').map((l) => ('> ' + l).trimEnd()));
  if (r.corrige) lin.push('', `**Corrige ${r.corrige.url ? `[la respuesta del ${fechaCorta(r.corrige.fecha)}](${r.corrige.url})` : 'la respuesta del ' + fechaCorta(r.corrige.fecha)}. La que vale es esta.**`);
  return [...lin, '', `<sub>${fechaCorta(r.fecha)} · contestado desde el móvil</sub>`].join('\n') + '\n';
}

// --- El buzón ---

const TIPOS = { terminado: 'Terminado', avance: 'Avance', descubrimiento: 'Descubrimiento', decision: 'Decisión', contraria: 'Te llevo la contraria' };
/** Un aviso, de su comentario; null si no lo es o si se ha retirado. */
export function leeAviso(c) {
  const lin = c.body.replaceAll('\r', '').split('\n'), m = /^<!-- aviso-del-panel (.*?)\s*-->$/.exec(lin[0].trim());
  if (!m || c.isMinimized) return null; // el que se retira pierde esta marca
  const dato = (k) => new RegExp(`(?:^|\\s)${k}=(\\S+)`).exec(m[1])?.[1] || '', titulo = /^#{1,6}\s+(.*)$/.exec(lin[1] || '');
  return { id: dato('id'), n: c.databaseId, tipo: TIPOS[dato('tipo')] || 'Aviso', titulo: limpio(titulo?.[1] || 'Aviso'),
    texto: sinAdjuntos(lin.slice(titulo ? 2 : 1).join('\n')), medios: adjuntosDe(c), fecha: c.createdAt, visto: (c.reactionGroups || []).some((g) => g.content === 'EYES' && g.viewerHasReacted) };
}

// --- Lo que le toca al dueño ---

export const dependeDe = (cuerpo) => [...(/\*\*Depende de:\*\*(.*)/.exec(cuerpo || '')?.[1] || '').matchAll(/#(\d+)/g)].map((m) => +m[1]);

/** Las rutas que cita una parte, cada una con lo adjunto que le corresponde. Lo adjunto que nadie cita va al final. Lo nuevo, primero. */
function mediosDe({ id, citas }, adjuntos, sueltos) {
  const salida = [];
  for (const { ruta: cita, pie } of citas) {
    const ruta = cita.replace(/^\.\//, '').replace(/\/$/, ''), antes = DE_ANTES.test(pie), suyos = adjuntos.filter((a) => (!a.parte || a.parte === id) && (a.ruta === ruta || (!clase(ruta) && a.ruta.startsWith(ruta + '/'))));
    if (suyos.length) salida.push(...suyos.map((a) => ({ ...a, pie, antes })));
    else if (['imagen', 'video'].includes(clase(ruta)) && sueltos.length) salida.push({ ...sueltos.shift(), ruta, pie, antes });
    else salida.push({ id: '', src: '', falta: '', ruta, pie, antes, clase: /^gh portal /.test(cita) ? 'orden' : clase(ruta) || 'imagen' });
  }
  return salida.sort((a, b) => a.antes - b.antes);
}

/** Una tarea del dueño con su ficha y lo contestado, como la pinta la página; null si aún no le sale. `issue`: el de la consulta. `siempre`: las opciones por defecto. */
export function pregunta(issue, abierta, siempre = DE_SIEMPRE) {
  const et = issue.labels.nodes.map((l) => l.name), cs = issue.comments.nodes;
  if (!(et.includes('atencion:decide') || et.includes('para:dueno')) || et.some((e) => ['por-definir', 'estado:aparcada', 'epica'].includes(e)) || dependeDe(issue.body).some(abierta)) return null;
  const c = cs.findLast((x) => !x.body.startsWith(MARCA) && leeFicha(x.body)), id = c && 'c' + c.databaseId;
  if (!c || !cs.some((x) => x.body.startsWith(`<!-- ficha-lista ${id} -->`))) return null;
  const f = leeFicha(sinAdjuntos(c.body)), aparte = cs.findLast((x) => x.body.startsWith(`<!-- medios-del-panel ficha=${id} `)), adjuntos = [...(aparte ? adjuntosDe(aparte) : []), ...adjuntosDe(c)];
  const clave = /^\[([A-Z]+-\d+)\]\s*(.*)/.exec(issue.title), sueltos = adjuntos.filter((a) => !a.ruta);
  const partes = f.partes.map((p) => ({ id: p.id, titulo: p.titulo, ...preguntaDe(bloques(p.texto)), sinImagen: p.sinImagen || '', medios: mediosDe(p, adjuntos, sueltos),
    opciones: p.opciones.length ? p.opciones : siempre.map((texto) => ({ texto, supone: '', recomendada: false })), respuesta: vigente(cs, id, p) }));
  partes[0]?.medios.push(...sueltos.map((a) => ({ ...a, pie: '', antes: false })));
  return { n: issue.number, clave: clave?.[1] || '#' + issue.number, titulo: f.titulo || clave?.[2] || issue.title, ficha: id, mira: et.includes('tipo:opinar'), partes };
}

// --- Cómo va, el ritmo, lo que manda y la galería: lo mismo que entiende y escribe telefono.py en el ordenador ---

export const MODOS = { seguir: 'Seguir', acabar: 'Acabar lo que hay', pausa: 'Pausa' }, QUE = { idea: 'Una idea', fallo: 'Un fallo' };

/** Lo que el ordenador ha dejado escrito, sin que se vea, en el texto de una de sus dos tareas; null si no hay nada que se entienda. */
function escondido(cuerpo, nombre) {
  try { const d = JSON.parse(new RegExp(`^<!-- panel-${nombre} (\\{.*\\}) -->\\s*$`, 'm').exec((cuerpo || '').replaceAll('\r', ''))[1]); return d && typeof d === 'object' ? d : null; } catch { return null; }
}
const letras = (x) => (typeof x === 'string' ? x : ''), numero = (x) => (Number.isFinite(x) ? x : 0), lista = (x) => (Array.isArray(x) ? x.filter(Boolean) : []);

/** Cómo va todo. Las horas, en milisegundos. */
export function leeEstado(cuerpo) {
  const d = escondido(cuerpo, 'movil'); if (!d) return null;
  const r = d.ritmo || {}, mil = (x) => numero(x) * 1000;
  return { hora: mil(d.hora), ritmo: { modo: r.modo in MODOS ? r.modo : 'seguir', desde: mil(r.desde), linea: letras(r.linea), visto: r.visto === true, ultimo: letras(r.ultimo) },
    marcha: lista(d.marcha).map((a) => ({ titulo: letras(a.titulo), para: letras(a.para), como: letras(a.como), desde: mil(a.desde), ver: a.ver === true })), marchan: numero(d.marchan),
    hechas: lista(d.hechas).map((t) => ({ titulo: letras(t.titulo), cuando: mil(t.cuando) })), luego: lista(d.luego).map(letras), luegos: numero(d.luegos), frenadas: numero(d.frenadas),
    release: d.release ? { titulo: letras(d.release.titulo), hechas: numero(d.release.hechas), total: numero(d.release.total) } : null,
    decididas: lista(d.decididas).map((t) => ({ n: numero(t.n), titulo: letras(t.titulo), cuando: mil(t.cuando), respuesta: letras(t.respuesta), queda: letras(t.queda) })),
    mandado: new Map(Object.entries(d.mandado || {}).map(([k, v]) => [k, { atendida: mil(v?.atendida), queda: letras(v?.queda) }])) };
}

const enPunto = (f) => new Date(f).toISOString().slice(0, 19) + 'Z', pie = (f, que) => `<sub>${fechaCorta(f)} · ${que} desde el móvil</sub>\n`;
/** `r`: {id, modo, fecha}. Lleva cuándo lo pulsó: si tarda en salir y mientras se cambia en otro sitio, vale lo último que pulsó. */
export const comentarioRitmo = (r) => `<!-- ritmo-del-panel id=${r.id} modo=${r.modo} pulsado=${enPunto(r.fecha)} desde=movil -->\n### El ritmo: ${MODOS[r.modo]}\n\n${pie(r.fecha, 'cambiado')}`;
/** `r`: {id, que, texto, fecha}; `fotos`: en cuántos trozos ha ido la foto. */
export const comentarioIdea = (r, fotos) => `<!-- idea-del-panel id=${r.id} que=${r.que} fotos=${fotos} desde=movil -->\n### ${QUE[r.que]}\n\n${r.texto ? r.texto.split('\n').map((l) => ('> ' + l).trimEnd()).join('\n') + '\n\n' : ''}${pie(r.fecha, 'mandado')}`;
export const comentarioTrozo = (id, k, de, datos) => `<!-- foto-del-panel idea=${id} trozo=${k}/${de}\n${datos}\n-->\n<sub>Un trozo de una foto. El ordenador la junta.</sub>\n`;
/** Un trozo de foto que el ordenador aún no ha recogido pesa, y aquí no hace falta: se queda en su primera línea. */
export const sinTrozo = (c) => (c.body.startsWith('<!-- foto-del-panel ') ? { ...c, body: c.body.split('\n')[0], bodyHTML: '' } : c);

/** El último ritmo que pulsó en el móvil, {id, modo, fecha}, o null. Con dos a la vez, el primero, como el ordenador. */
export function ultimoRitmo(comentarios) {
  let u = null;
  for (const c of comentarios) {
    const m = /^<!-- ritmo-del-panel id=([a-z0-9]{10}) modo=(seguir|acabar|pausa) pulsado=(\S+) desde=movil -->/.exec(c.body); if (!m) continue;
    const cuando = m[3] < c.createdAt ? m[3] : c.createdAt; if (!u || cuando > u.cuando) u = { id: m[1], modo: m[2], cuando };
  }
  return u && { id: u.id, modo: u.modo, fecha: Date.parse(u.cuando) };
}

/** Lo que ha mandado, lo último primero: [{id, que, texto, fecha, foto}]. `foto`: el adjunto, si el ordenador ya la ha juntado. */
export function mandadas(comentarios) {
  const salida = new Map(), fotos = new Map();
  for (const c of comentarios) {
    const f = /^<!-- foto-de-idea idea=([a-z0-9]{10}) -->/.exec(c.body), m = /^<!-- idea-del-panel id=([a-z0-9]{10}) que=(idea|fallo) fotos=(\d) desde=movil -->/.exec(c.body);
    if (f) fotos.set(f[1], adjuntosDe(c)[0]);
    if (m && !salida.has(m[1])) salida.set(m[1], { id: m[1], que: m[2], conFoto: m[3] !== '0', fecha: Date.parse(c.createdAt), texto: c.body.replaceAll('\r', '').split('\n').filter((l) => l.startsWith('>')).map((l) => l.replace(/^> ?/, '')).join('\n') });
  }
  return [...salida.values()].map((x) => ({ ...x, foto: fotos.get(x.id) || null })).reverse();
}

export const quePiezas = (cuerpo) => lista(escondido(cuerpo, 'galeria-movil')?.piezas).map((p) => numero(p.c));
/** La galería: {temas, piezas: [{id, pie, temas, clase, cuando, favorita, mini, entera}]}, o null. `mini` y `entera`, como los da adjuntosDe(). */
export function leeGaleria(cuerpo, comentarios) {
  const d = escondido(cuerpo, 'galeria-movil'); if (!d) return null;
  const por = new Map(comentarios.map((c) => [c.databaseId, c]));
  return { temas: lista(d.temas).map(letras), piezas: lista(d.piezas).map((p) => {
    const suyos = por.has(p.c) ? adjuntosDe(por.get(p.c)) : [], entera = suyos.find((a) => a.ruta === 'entera') || null;
    return { id: letras(p.id), pie: letras(p.pie), temas: lista(p.temas).map(letras), clase: p.clase === 'video' ? 'video' : 'imagen', cuando: numero(p.cuando) * 1000, favorita: p.favorita === true,
      entera, mini: suyos.find((a) => a.ruta === 'mini') || (entera?.clase === 'imagen' ? entera : null) };
  }) };
}
