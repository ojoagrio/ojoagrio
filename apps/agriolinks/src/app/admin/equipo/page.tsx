import { redirect } from 'next/navigation';
import Link from 'next/link';
import { desc } from 'drizzle-orm';
import { auth } from '@/auth';
import { getDb } from '@/db';
import { equipoRegistros } from '@/db/schema';
import { isAdminEmail } from '@/lib/admin';
import { ESTADOS, ESTADO_LABEL, esPug, equipoBlobToken, isEstado, motivoRepetido } from '@/lib/equipo';
import { AdminNav } from '../AdminNav';
import { actualizarEstado, borrarRegistro, marcarAprobadosComoSalio } from './actions';
import { BorrarButton } from './BorrarButton';
import '../../dashboard/dashboard.css';
import './equipo.css';

// Rutas de API: <a> plano, así que llevan el basePath a mano.
const API = '/agriolinks/api/admin/equipo';

interface Props {
  searchParams: Promise<{ estado?: string; error?: string; ok?: string }>;
}

const fecha = new Intl.DateTimeFormat('es-MX', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'America/Mexico_City',
});

export default async function AdminEquipoPage({ searchParams }: Props) {
  const session = await auth();
  if (!session?.user?.id) redirect('/login');
  if (!isAdminEmail(session.user.email)) redirect('/dashboard');

  const { estado: estadoParam, error, ok } = await searchParams;
  const filtro = estadoParam && isEstado(estadoParam) ? estadoParam : '';

  const todos = await getDb().select().from(equipoRegistros).orderBy(desc(equipoRegistros.createdAt));
  const salidos = todos.filter((r) => r.estado === 'salio');
  const visibles = filtro ? todos.filter((r) => r.estado === filtro) : todos;
  const conteo = Object.fromEntries(ESTADOS.map((e) => [e, todos.filter((r) => r.estado === e).length]));
  const aprobados = conteo.aprobado ?? 0;
  const siguienteParte = Math.max(3, ...salidos.map((r) => r.parte ?? 0)) + 1;

  return (
    <div className="dash-page">
      <div className="dash-container eq-container">
        <div className="dash-topbar">
          <h1 className="dash-title">Equipo Arruguitas</h1>
        </div>
        <AdminNav active="equipo" />

        {!equipoBlobToken() && (
          <p className="dash-message error">
            Falta EQUIPO_BLOB_READ_WRITE_TOKEN: conecta el store privado de Blob con prefijo EQUIPO_BLOB. Mientras
            tanto el formulario rechaza inscripciones.
          </p>
        )}
        {error && <p className="dash-message error">{error}</p>}
        {ok && <p className="dash-message success">{ok}</p>}

        <div className="eq-filtros">
          <Link className={`eq-filtro ${filtro === '' ? 'activo' : ''}`} href="/admin/equipo">
            Todos <b>{todos.length}</b>
          </Link>
          {ESTADOS.map((e) => (
            <Link key={e} className={`eq-filtro ${filtro === e ? 'activo' : ''}`} href={`/admin/equipo?estado=${e}`}>
              {ESTADO_LABEL[e]} <b>{conteo[e]}</b>
            </Link>
          ))}
        </div>

        <div className="dash-card eq-toolbar">
          <div className="eq-export">
            <a className="eq-btn eq-btn-primary" href={`${API}/export?formato=zip`}>
              ⬇️ ZIP de aprobados ({aprobados})
            </a>
            <a className="eq-btn" href={`${API}/export?formato=json`}>
              ⬇️ JSON de todos
            </a>
          </div>
          <form action={marcarAprobadosComoSalio} className="eq-marcar">
            <span>Ya publicaste la parte</span>
            <input className="dash-input eq-parte" name="parte" type="number" min={1} defaultValue={siguienteParte} />
            <button type="submit" className="eq-btn" disabled={aprobados === 0}>
              Marcar los {aprobados} aprobados como «ya salió»
            </button>
          </form>
        </div>

        {visibles.length === 0 && <p className="eq-vacio">No hay perritos aquí todavía 🐾</p>}

        <div className="eq-grid">
          {visibles.map((r) => {
            const repetido = motivoRepetido(r, salidos);
            const estado = isEstado(r.estado) ? r.estado : 'pendiente';
            return (
              <article className={`eq-card eq-${estado}`} key={r.id}>
                <a href={`${API}/foto/${r.id}`} target="_blank" rel="noopener noreferrer" className="eq-foto">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`${API}/foto/${r.id}`} alt={`Foto de ${r.nombrePerrito}`} loading="lazy" />
                </a>
                <div className="eq-info">
                  <div className="eq-head">
                    <h2>{r.nombrePerrito}</h2>
                    <span className={`eq-badge eq-badge-${estado}`}>
                      {ESTADO_LABEL[estado]}
                      {estado === 'salio' && r.parte ? ` (parte ${r.parte})` : ''}
                    </span>
                  </div>
                  <p className="eq-meta">
                    {r.raza ? r.raza : <i>Raza no indicada</i>}
                    {r.raza && !esPug(r.raza) ? ' · arruguita honorario' : ''}
                  </p>
                  <p className="eq-meta">{r.usuarioTiktok ? `@${r.usuarioTiktok}` : <i>Sin usuario</i>}</p>
                  {r.email && <p className="eq-meta">📬 Avisar a {r.email}</p>}
                  <p className="eq-meta eq-fecha">{fecha.format(r.createdAt)}</p>
                  {repetido && <p className="eq-repetido">⚠️ Posible repetido: {repetido}</p>}

                  <form action={actualizarEstado} className="eq-estado">
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="filtro" value={filtro} />
                    <select className="dash-input" name="estado" defaultValue={estado}>
                      {ESTADOS.map((e) => (
                        <option key={e} value={e}>
                          {ESTADO_LABEL[e]}
                        </option>
                      ))}
                    </select>
                    <input
                      className="dash-input eq-parte"
                      name="parte"
                      type="number"
                      min={1}
                      placeholder="Parte"
                      defaultValue={r.parte ?? undefined}
                      aria-label="Parte (solo para «Ya salió»)"
                    />
                    <button type="submit" className="eq-btn">
                      Guardar
                    </button>
                  </form>
                  <form action={borrarRegistro}>
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="filtro" value={filtro} />
                    <BorrarButton nombre={r.nombrePerrito} />
                  </form>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}
