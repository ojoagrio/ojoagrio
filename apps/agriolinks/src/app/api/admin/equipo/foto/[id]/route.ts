import { get } from '@vercel/blob';
import { eq } from 'drizzle-orm';
import { auth } from '@/auth';
import { getDb } from '@/db';
import { equipoRegistros } from '@/db/schema';
import { isAdminEmail } from '@/lib/admin';
import { equipoBlobToken } from '@/lib/equipo';

// Sirve la foto privada de un registro, solo al admin.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!isAdminEmail(session?.user?.email)) return new Response('No autorizado', { status: 401 });

  const { id } = await params;
  const [registro] = await getDb().select().from(equipoRegistros).where(eq(equipoRegistros.id, id)).limit(1);
  if (!registro) return new Response('No encontrado', { status: 404 });

  const blob = await get(registro.fotoPath, { access: 'private', token: equipoBlobToken() });
  if (!blob) return new Response('Foto no encontrada', { status: 404 });

  return new Response(blob.stream, {
    headers: {
      'Content-Type': blob.blob.contentType ?? 'image/jpeg',
      'Cache-Control': 'private, max-age=3600',
    },
  });
}
