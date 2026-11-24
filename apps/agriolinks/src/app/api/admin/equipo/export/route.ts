import { get } from '@vercel/blob';
import { asc } from 'drizzle-orm';
import { zipSync, strToU8 } from 'fflate';
import { auth } from '@/auth';
import { getDb } from '@/db';
import { equipoRegistros, type EquipoRegistro } from '@/db/schema';
import { isAdminEmail } from '@/lib/admin';
import { equipoBlobToken, nombresDeArchivo } from '@/lib/equipo';

// GET ?formato=json → JSON de TODOS los registros.
// GET ?formato=zip  → ZIP con las fotos APROBADAS + equipo.json de esas mismas.

function aJson(registros: EquipoRegistro[], archivos: Map<string, string>) {
  return registros.map((r) => ({
    id: r.id,
    nombre_perrito: r.nombrePerrito,
    raza: r.raza,
    usuario_tiktok: r.usuarioTiktok,
    archivo_foto: archivos.get(r.id) ?? null,
    fecha: r.createdAt.toISOString(),
    estado: r.estado,
    ya_aparecio: r.estado === 'salio',
    parte: r.estado === 'salio' ? r.parte : null,
  }));
}

function fechaArchivo() {
  return new Date().toISOString().slice(0, 10);
}

export async function GET(request: Request) {
  const session = await auth();
  if (!isAdminEmail(session?.user?.email)) return new Response('No autorizado', { status: 401 });

  const formato = new URL(request.url).searchParams.get('formato');
  const todos = await getDb().select().from(equipoRegistros).orderBy(asc(equipoRegistros.createdAt));

  if (formato === 'json') {
    const json = JSON.stringify(aJson(todos, nombresDeArchivo(todos)), null, 2);
    return new Response(json, {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="equipo-arruguitas-${fechaArchivo()}.json"`,
      },
    });
  }

  if (formato === 'zip') {
    const aprobados = todos.filter((r) => r.estado === 'aprobado');
    const archivos = nombresDeArchivo(aprobados);
    const token = equipoBlobToken();
    const entradas: Record<string, Uint8Array> = {};

    for (const r of aprobados) {
      const blob = await get(r.fotoPath, { access: 'private', token });
      if (!blob) continue;
      const buf = new Uint8Array(await new Response(blob.stream).arrayBuffer());
      // Las fotos ya vienen comprimidas: guardarlas sin recomprimir (level 0).
      entradas[archivos.get(r.id)!] = buf;
    }
    entradas['equipo.json'] = strToU8(JSON.stringify(aJson(aprobados, archivos), null, 2));

    const zip = zipSync(Object.fromEntries(Object.entries(entradas).map(([k, v]) => [k, [v, { level: 0 }]])));
    return new Response(Buffer.from(zip), {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="equipo-arruguitas-aprobados-${fechaArchivo()}.zip"`,
      },
    });
  }

  return new Response('formato debe ser json o zip', { status: 400 });
}
