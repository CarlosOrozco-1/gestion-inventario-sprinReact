import { useState, useEffect } from 'react';
import api from '../api/axios';
import UsuarioModal from '../components/UsuarioModal';
import Paginacion from '../components/Paginacion';
import { usePaginacion } from '../hooks/usePaginacion';
import { btn } from '../utils/buttonStyles';
import { useToastStore } from '../store/useToastStore';

const TAMANIO_PAGINA = 10;

export default function Usuarios() {
  const showToast = useToastStore((s: any) => s.showToast);
  const [usuarios, setUsuarios] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<any | null>(null);

  const {
    pagina, totalPaginas, total, visibles: usuariosVisibles, setPagina,
  } = usePaginacion(usuarios, TAMANIO_PAGINA);

  useEffect(() => {
    fetchUsuarios();
  }, []);

  const fetchUsuarios = async () => {
    try {
      // Usaremos un nuevo endpoint para obtener todos los detalles
      const response = await api.get('/usuarios/admin');
      setUsuarios(response.data);
    } catch (err) {
      console.error('Error cargando usuarios', err);
    } finally {
      setLoading(false);
    }
  };

  const toggleStatus = async (id: number, currentStatus: boolean, userName: string) => {
    const accion = currentStatus ? 'suspender' : 'activar';
    const ok = window.confirm(`¿Seguro que quieres ${accion} al usuario "${userName}"?`);
    if (!ok) return;
    try {
      await api.put(`/usuarios/admin/${id}/status`, { active: !currentStatus });
      showToast(`Usuario ${currentStatus ? 'suspendido' : 'activado'} correctamente.`, 'success');
      fetchUsuarios();
    } catch (error) {
      showToast('Error cambiando estado del usuario', 'error');
    }
  };

  return (
    <div className="page-container animate-in fade-in duration-300">
      <div className="flex flex-col md:flex-row md:items-center justify-between mb-8 gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-800 tracking-tight">Gestión de Usuarios</h1>
          <p className="text-slate-500 mt-1">Administra accesos y privilegios del personal (Solo Administradores).</p>
        </div>
        <button 
          onClick={() => { setEditingUser(null); setIsModalOpen(true); }}
          className={btn('primario', 'barra')}
        >
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
          </svg>
          Nuevo Usuario
        </button>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 text-xs uppercase tracking-wider">
                <th className="p-4 font-semibold">Nombre</th>
                <th className="p-4 font-semibold">Email</th>
                <th className="p-4 font-semibold">Rol</th>
                <th className="p-4 font-semibold text-center">Estado</th>
                <th className="p-4 font-semibold text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr><td colSpan={5} className="p-8 text-center text-slate-400">Cargando usuarios...</td></tr>
              ) : (
                usuariosVisibles.map((user) => (
                  <tr key={user.id} className="hover:bg-slate-50/50 transition-colors">
                    <td className="p-4 font-medium text-slate-900">{user.name}</td>
                    <td className="p-4 text-slate-500">{user.email}</td>
                    <td className="p-4">
                      <span className={`inline-flex items-center px-2 py-1 rounded-md text-xs font-bold ${
                        user.rol?.name?.toUpperCase() === 'ADMIN' ? 'bg-purple-100 text-purple-700' : 
                        user.rol?.name?.toUpperCase() === 'JEFE' ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-700'
                      }`}>
                        {user.rol?.name?.toUpperCase()}
                      </span>
                    </td>
                    <td className="p-4 text-center">
                      <span className={`inline-flex items-center px-2 py-1 rounded-md text-xs font-bold ${
                        user.active ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
                      }`}>
                        {user.active ? 'ACTIVO' : 'SUSPENDIDO'}
                      </span>
                    </td>
                    <td className="p-4 text-right whitespace-nowrap">
                      <button 
                        onClick={() => { setEditingUser(user); setIsModalOpen(true); }}
                        className={`${btn('fantasma', 'fila')} mr-2`}
                      >
                        Editar
                      </button>
                      <button 
                        onClick={() => toggleStatus(user.id, user.active, user.name)}
                        className={`${btn('fantasma', 'fila')} ${
                          user.active ? 'text-rose-600 hover:bg-rose-50' : 'text-emerald-600 hover:bg-emerald-50'
                        }`}
                      >
                        {user.active ? 'Suspender' : 'Activar'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Paginacion
          pagina={pagina}
          totalPaginas={totalPaginas}
          total={total}
          onCambioPagina={setPagina}
          etiqueta="usuarios"
        />
      </div>
      
      <UsuarioModal 
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSuccess={fetchUsuarios}
        usuario={editingUser}
      />
    </div>
  );
}
