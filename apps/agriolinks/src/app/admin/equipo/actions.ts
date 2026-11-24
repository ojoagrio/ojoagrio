'use server';

import { del } from '@vercel/blob';
import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { getDb } from '@/db';
import { equipoRegistros } from '@/db/schema';
import { isAdminEmail } from '@/lib/admin';
import { equipoBlobToken, isEstado } from '@/lib/equipo';

async function requireAdmin() {
  const session = await auth();
  if (!isAdminEmail(session?.user?.email)) throw new Error('No autorizado');
}

function volver(qs: string, filtro: string): never {
  const params = new URLSearchParams(qs);
  if (filtro) params.set('estado', filtro);
  redirect(`/admin/equipo?${params.toString()}`);
}

function parteValida(raw: FormDataEntryValue | null): number | null {
  const n = Number(String(raw ?? '').trim());
  return Number.isInteger(n) && n >= 1 && n <= 999 ? n : null;
}

export async function actualizarEstado(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get('id') ?? '');
  const estado = String(formData.get('estado') ?? '');
  const filtro = String(formData.get('filtro') ?? '');
  if (!id || !isEstado(estado)) return;

  let parte: number | null = null;
  if (estado === 'salio') {
    parte = parteValida(formData.get('parte'));
    if (!parte) volver('error=' + encodeURIComponent('Pon el número de parte en que salió.'), filtro);
  }

  await getDb().update(equipoRegistros).set({ estado, parte }).where(eq(equipoRegistros.id, id));
  revalidatePath('/admin/equipo');
}

export async function borrarRegistro(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get('id') ?? '');
  const filtro = String(formData.get('filtro') ?? '');
  if (!id) return;

  const db = getDb();
  const [registro] = await db.select().from(equipoRegistros).where(eq(equipoRegistros.id, id)).limit(1);
  if (!registro) return;

  // Primero la foto: si falla, el registro queda y se puede reintentar.
  await del(registro.fotoPath, { token: equipoBlobToken() });
  await db.delete(equipoRegistros).where(eq(equipoRegistros.id, id));

  revalidatePath('/admin/equipo');
  volver('ok=' + encodeURIComponent(`Se borró a ${registro.nombrePerrito} y su foto.`), filtro);
}

/** Después de publicar una parte: todos los aprobados pasan a «ya salió (parte N)». */
export async function marcarAprobadosComoSalio(formData: FormData) {
  await requireAdmin();
  const parte = parteValida(formData.get('parte'));
  if (!parte) volver('error=' + encodeURIComponent('Pon un número de parte válido.'), 'aprobado');

  const actualizados = await getDb()
    .update(equipoRegistros)
    .set({ estado: 'salio', parte })
    .where(eq(equipoRegistros.estado, 'aprobado'))
    .returning({ id: equipoRegistros.id });

  revalidatePath('/admin/equipo');
  volver('ok=' + encodeURIComponent(`${actualizados.length} perritos marcados como «ya salió (parte ${parte})».`), 'salio');
}
