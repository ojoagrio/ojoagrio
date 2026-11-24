import { createHash, randomUUID } from 'node:crypto';
import { put } from '@vercel/blob';
import { and, count, eq, gt } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getDb } from '@/db';
import { equipoRegistros } from '@/db/schema';
import {
  EMAIL_RE,
  LIMITE_POR_DISPOSITIVO,
  LIMITE_POR_IP_DIA,
  MAX_FOTO_BYTES,
  USUARIO_RE,
  equipoBlobToken,
  limpiarUsuario,
  tipoImagen,
} from '@/lib/equipo';

// Inscripción pública al «Equipo Arruguitas». El formulario vive en el sitio
// Astro (ojoagrio.com/bruno-arruguitas/inscribir) y llega aquí por el rewrite
// /agriolinks/* → mismo origen, sin CORS.

function error(mensaje: string, status = 400) {
  return NextResponse.json({ ok: false, error: mensaje }, { status });
}

function ipDe(request: Request): string {
  const h = request.headers;
  return (
    h.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() ||
    h.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    h.get('x-real-ip')?.trim() ||
    'desconocida'
  );
}

function hashIp(ip: string): string {
  // Con sal para que el hash no sirva para recuperar la IP con una tabla.
  return createHash('sha256')
    .update(`${process.env.AUTH_SECRET ?? ''}:equipo:${ip}`)
    .digest('hex')
    .slice(0, 32);
}

export async function POST(request: Request) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return error('No pudimos leer el formulario. Intenta de nuevo.');
  }
  const campo = (k: string) => String(form.get(k) ?? '').trim();

  // Honeypot: un humano nunca ve ni llena este campo. Al bot le decimos que sí.
  if (campo('sitio_web')) return NextResponse.json({ ok: true });

  const nombre = campo('nombre');
  if (!nombre) return error('Falta el nombre de tu arruguita.');
  if (nombre.length > 30) return error('El nombre puede tener máximo 30 caracteres.');

  const raza = campo('raza').slice(0, 40) || null;

  const usuario = limpiarUsuario(campo('usuario'));
  if (usuario && !USUARIO_RE.test(usuario)) {
    return error('Ese usuario de TikTok no se ve bien. Solo letras, números, punto y guion bajo.');
  }

  if (campo('consentimiento') !== 'si') {
    return error('Necesitamos tu permiso para que tu perrito salga en los videos.');
  }

  let email: string | null = null;
  if (campo('avisar') === 'si') {
    email = campo('email').toLowerCase();
    if (!EMAIL_RE.test(email) || email.length > 120) return error('Revisa tu correo para poder avisarte.');
  }

  const deviceId = campo('dispositivo');
  if (!/^[A-Za-z0-9-]{8,64}$/.test(deviceId)) return error('Recarga la página e intenta de nuevo.');

  const foto = form.get('foto');
  if (!(foto instanceof File) || foto.size === 0) return error('Falta la foto de tu perrito.');
  if (foto.size > MAX_FOTO_BYTES) return error('La foto pesa más de 10 MB.');
  const bytes = new Uint8Array(await foto.arrayBuffer());
  const tipo = tipoImagen(bytes);
  if (!tipo) return error('Ese archivo no es una imagen válida (jpg, png o webp).');

  const token = equipoBlobToken();
  if (!token) return error('Las inscripciones no están abiertas todavía. Vuelve pronto 🐾', 503);

  // Límites anti-spam.
  const db = getDb();
  const ipHash = hashIp(ipDe(request));
  const [{ n: porDispositivo }] = await db
    .select({ n: count() })
    .from(equipoRegistros)
    .where(eq(equipoRegistros.deviceId, deviceId));
  if (porDispositivo >= LIMITE_POR_DISPOSITIVO) {
    return error('¡Ya inscribiste a tu chatito desde este celular! Si hubo un error, escríbenos 🐾', 429);
  }
  const hace24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const [{ n: porIp }] = await db
    .select({ n: count() })
    .from(equipoRegistros)
    .where(and(eq(equipoRegistros.ipHash, ipHash), gt(equipoRegistros.createdAt, hace24h)));
  if (porIp >= LIMITE_POR_IP_DIA) {
    return error('Ya hubo muchas inscripciones desde esta conexión hoy. Intenta mañana 🐾', 429);
  }

  const id = randomUUID();
  let fotoPath: string;
  try {
    const blob = await put(`equipo/${id}.${tipo.ext}`, Buffer.from(bytes), {
      access: 'private',
      contentType: tipo.mime,
      token,
    });
    fotoPath = blob.pathname;
  } catch (e) {
    console.error('equipo: falló la subida de la foto', e);
    return error('No pudimos guardar la foto. Intenta de nuevo en un ratito.', 502);
  }

  await db.insert(equipoRegistros).values({
    id,
    nombrePerrito: nombre,
    raza,
    usuarioTiktok: usuario,
    email,
    fotoPath,
    deviceId,
    ipHash,
  });

  return NextResponse.json({ ok: true });
}
