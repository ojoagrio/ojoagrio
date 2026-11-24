import type { EquipoRegistro } from '@/db/schema';

// Límites anti-spam del formulario público.
export const LIMITE_POR_DISPOSITIVO = 1; // inscripciones totales por celular/navegador
export const LIMITE_POR_IP_DIA = 3; // inscripciones por IP en 24 h (wifi compartido)
export const MAX_FOTO_BYTES = 10 * 1024 * 1024;

export const ESTADOS = ['pendiente', 'aprobado', 'rechazado', 'salio'] as const;
export type Estado = (typeof ESTADOS)[number];

export const ESTADO_LABEL: Record<Estado, string> = {
  pendiente: 'Pendiente',
  aprobado: 'Aprobado',
  rechazado: 'Rechazado',
  salio: 'Ya salió',
};

export function isEstado(v: string): v is Estado {
  return (ESTADOS as readonly string[]).includes(v);
}

// Los que ya salieron antes de que existiera el formulario (juntados a mano
// desde comentarios). Solo alimentan la bandera «posible repetido».
export const YA_SALIERON: { parte: number; nombres: string[] }[] = [
  { parte: 1, nombres: ['Toby', 'Tuna', 'Coco', 'Bruno', 'Dogy', 'Misu'] },
  {
    parte: 2,
    nombres: ['Bulla', 'Frida', 'Mona', 'Máx', 'Machi', 'Cachín', 'Loki', 'Kira', 'Luna', 'Mina', 'Tripas'],
  },
  {
    parte: 3,
    nombres: ['Canelo', 'Julieta', 'Dólar', 'Dante', 'Teo', 'Romina', 'Pinto', 'Osbaldo', 'Elena', 'Jack'],
  },
];

/** Minúsculas, sin acentos ni espacios extra: «Máx » → «max». */
export function normalizar(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Limpia el @ de TikTok: sin @, minúsculas, solo [a-z0-9._]. Vacío → null. */
export function limpiarUsuario(raw: string): string | null {
  const u = raw.trim().replace(/^@+/, '').toLowerCase();
  if (!u) return null;
  return u;
}

export const USUARIO_RE = /^[a-z0-9._]{2,24}$/;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Bandera «posible repetido»: el nombre o el @ coincide con alguno que ya
 * salió (precarga + registros en estado 'salio'). No bloquea nada; nombres
 * como Luna o Coco se repiten entre perritos distintos.
 */
export function motivoRepetido(r: EquipoRegistro, salidos: EquipoRegistro[]): string | null {
  const nombre = normalizar(r.nombrePerrito);
  const motivos: string[] = [];

  for (const p of YA_SALIERON) {
    if (p.nombres.some((n) => normalizar(n) === nombre)) motivos.push(`nombre como uno de la parte ${p.parte}`);
  }
  for (const s of salidos) {
    if (s.id === r.id) continue;
    const parte = s.parte ? `parte ${s.parte}` : 'una parte anterior';
    if (normalizar(s.nombrePerrito) === nombre) motivos.push(`nombre como uno de la ${parte}`);
    if (r.usuarioTiktok && s.usuarioTiktok === r.usuarioTiktok) motivos.push(`mismo @ que uno de la ${parte}`);
  }
  return motivos.length ? [...new Set(motivos)].join(' · ') : null;
}

/** Detecta el tipo real por los primeros bytes (no confía en la extensión). */
export function tipoImagen(bytes: Uint8Array): { mime: string; ext: string } | null {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return { mime: 'image/png', ext: 'png' };
  }
  const ascii = (a: number, b: number) => String.fromCharCode(...bytes.slice(a, b));
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  return null;
}

/** «Doña Luna!» → «dona_luna». */
export function slugArchivo(nombre: string): string {
  return normalizar(nombre).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'perrito';
}

/** Nombres de archivo únicos por nombre de perrito: luna.jpg, luna_2.jpg… */
export function nombresDeArchivo(registros: EquipoRegistro[]): Map<string, string> {
  const usados = new Map<string, number>();
  const out = new Map<string, string>();
  for (const r of registros) {
    const base = slugArchivo(r.nombrePerrito);
    const n = (usados.get(base) ?? 0) + 1;
    usados.set(base, n);
    const ext = r.fotoPath.split('.').pop() || 'jpg';
    out.set(r.id, `${n === 1 ? base : `${base}_${n}`}.${ext}`);
  }
  return out;
}

/**
 * Token del store PRIVADO de Blob. Es un store distinto al público de los
 * avatares, conectado al proyecto con el prefijo EQUIPO_BLOB.
 */
export function equipoBlobToken(): string | undefined {
  return process.env.EQUIPO_BLOB_READ_WRITE_TOKEN;
}

export function esPug(raza: string | null): boolean {
  return !raza || normalizar(raza).includes('pug') || normalizar(raza).includes('carlino');
}
