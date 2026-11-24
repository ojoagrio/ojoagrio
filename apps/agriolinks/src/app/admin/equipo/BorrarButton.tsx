'use client';

// Botón de borrar con confirmación (el borrado de la foto no se puede deshacer).
export function BorrarButton({ nombre }: { nombre: string }) {
  return (
    <button
      type="submit"
      className="eq-btn eq-btn-danger"
      onClick={(e) => {
        if (!confirm(`¿Borrar a ${nombre} y su foto? No se puede deshacer.`)) e.preventDefault();
      }}
    >
      🗑️ Borrar
    </button>
  );
}
