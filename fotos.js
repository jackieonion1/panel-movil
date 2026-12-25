// Una foto para mandarla con una idea. La llave no deja adjuntar ficheros, así que va escrita en comentarios, en trozos: aquí se encoge hasta que quepa.
// Al volver a dibujarla se queda fuera lo que el móvil apunta en ella, como dónde se hizo.

export const LETRAS = 60000, TROZOS = 3; // lo que cabe en un comentario, con margen, y cuántos como mucho
const LADOS = [1600, 1280, 1024, 800, 600], CALIDADES = [0.8, 0.65, 0.5];

const lienzo = (mapa, lado) => {
  const e = Math.min(1, lado / Math.max(mapa.width, mapa.height)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(mapa.width * e)); c.height = Math.max(1, Math.round(mapa.height * e));
  const p = c.getContext('2d'); p.fillStyle = '#fff'; p.fillRect(0, 0, c.width, c.height); p.drawImage(mapa, 0, 0, c.width, c.height);
  return c;
};
const enBase64 = (blob) => new Promise((si, no) => { const l = new FileReader(); l.onload = () => si(l.result.split(',')[1]); l.onerror = () => no(l.error); l.readAsDataURL(blob); });

/** El fichero, encogido y en base64. Falla si no es una imagen que este navegador entienda. */
export async function encoge(fichero) {
  const mapa = await createImageBitmap(fichero);
  try {
    for (const lado of LADOS) {
      const c = lienzo(mapa, lado);
      for (const calidad of CALIDADES) {
        let b = await new Promise((r) => c.toBlob(r, 'image/webp', calidad));
        if (b?.type !== 'image/webp') b = await new Promise((r) => c.toBlob(r, 'image/jpeg', calidad)); // no todos saben hacer webp
        if (b && Math.ceil(b.size / 3) * 4 <= LETRAS * TROZOS) return await enBase64(b);
      }
    }
  } finally { mapa.close(); }
  throw new Error('no cabe');
}

/** La foto guardada, dibujada: así se enseña sin que la página tenga que dejar cargar imágenes de otro sitio. */
export async function dibuja(datos) {
  const mapa = await createImageBitmap(new Blob([Uint8Array.from(atob(datos), (c) => c.charCodeAt(0))]));
  try { return lienzo(mapa, 900); } finally { mapa.close(); }
}

export const enTrozos = (datos) => Array.from({ length: Math.ceil(datos.length / LETRAS) }, (_, k) => datos.slice(k * LETRAS, (k + 1) * LETRAS));
