import { useState, useEffect, useMemo } from 'react';
import api from '../api/axios';
import Paginacion from '../components/Paginacion';
import ExportIconButton from '../components/ExportIconButton';
import SearchableInsumoSelect, { type SearchableInsumoOption } from '../components/SearchableInsumoSelect';
import { usePaginacion } from '../hooks/usePaginacion';
import { btn } from '../utils/buttonStyles';
import { useToastStore } from '../store/useToastStore';

const TAMANIO_PAGINA = 10;

export default function Reportes() {
  const showToast = useToastStore((s: any) => s.showToast);
  const [movimientos, setMovimientos] = useState<any[]>([]);
  const [insumos, setInsumos] = useState<any[]>([]);
  const [catalogoItems, setCatalogoItems] = useState<any[]>([]);
  const [usuarios, setUsuarios] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  // Existencias es la vista inicial del Kárdex: es la consulta más frecuente.
  const [tab, setTab] = useState<'reportes' | 'trazabilidad' | 'existencias'>('existencias');

  const [trazaPresentationId, setTrazaPresentationId] = useState<string>('');
  const [trazaItemId, setTrazaItemId] = useState<string>('');
  const [trazaMovimientos, setTrazaMovimientos] = useState<any[]>([]);
  const [trazaStock, setTrazaStock] = useState<number | null>(null);
  const [trazaCargando, setTrazaCargando] = useState(false);
  const [trazaPagina, setTrazaPagina] = useState(0);
  const [trazaSize, setTrazaSize] = useState(10);
  const [trazaTotal, setTrazaTotal] = useState(0);
  const [trazaTotalPaginas, setTrazaTotalPaginas] = useState(0);
  const [exportandoTraza, setExportandoTraza] = useState<'excel' | 'pdf' | null>(null);
  const [filtroExistencias, setFiltroExistencias] = useState('');

  useEffect(() => {
    const fetchDatosBase = async () => {
      try {
        const [movRes, insRes, itemsRes, usrRes] = await Promise.all([
          api.get('/movimientos'),
          api.get('/insumos'),
          api.get('/items'),
          api.get('/usuarios')
        ]);
        setMovimientos(movRes.data);
        setInsumos(insRes.data);
        setCatalogoItems(itemsRes.data);
        setUsuarios(usrRes.data);
      } catch (err) {
        console.error('Error cargando datos para reportes', err);
      } finally {
        setLoading(false);
      }
    };
    fetchDatosBase();
  }, []);

  const [filtroUsuario, setFiltroUsuario] = useState('');
  const [filtroInsumo, setFiltroInsumo] = useState('');
  const [filtroTipo, setFiltroTipo] = useState('');
  const [fechaInicio, setFechaInicio] = useState('');
  const [fechaFin, setFechaFin] = useState('');

  const opcionesFiltroInsumo = useMemo(() => {
    const porNombre = new Map<string, SearchableInsumoOption>();
    insumos.forEach((insumo: any) => {
      const nombre = String(insumo.item ?? '').trim();
      if (nombre && !porNombre.has(nombre)) {
        porNombre.set(nombre, { value: nombre, label: nombre, searchText: String(insumo.code ?? '') });
      }
    });
    return Array.from(porNombre.values());
  }, [insumos]);

  const opcionesItemsTrazabilidad = useMemo(() => catalogoItems.map((item: any) => ({
    value: String(item.id),
    label: item.name,
    searchText: String(item.code ?? ''),
  })), [catalogoItems]);

  const movimientosFiltrados = useMemo(() => {
    return movimientos.filter(mov => {
      let coincideUsuario = true;
      let coincideInsumo = true;
      let coincideTipo = true;
      let coincideFecha = true;

      if (filtroUsuario) {
        const u = usuarios.find((u: any) => u.id.toString() === filtroUsuario);
        coincideUsuario = u ? mov.usuarioName === u.name : true;
      }
      if (filtroInsumo) {
        coincideInsumo = mov.itemName === filtroInsumo;
      }
      if (filtroTipo) {
        coincideTipo = mov.type === filtroTipo;
      }
      if (fechaInicio || fechaFin) {
        const movDate = new Date(mov.createdAt).getTime();
        if (fechaInicio) coincideFecha = coincideFecha && movDate >= new Date(fechaInicio).getTime();
        if (fechaFin) coincideFecha = coincideFecha && movDate <= new Date(fechaFin + 'T23:59:59').getTime();
      }

      return coincideUsuario && coincideInsumo && coincideTipo && coincideFecha;
    });
  }, [movimientos, filtroUsuario, filtroInsumo, filtroTipo, fechaInicio, fechaFin, usuarios, insumos]);

  const existenciasFiltradas = useMemo(() => {
    const termino = filtroExistencias.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (!termino) return insumos;
    return insumos.filter((p: any) => {
      const campos = [p.item, p.code, p.presentation, p.size];
      return campos.some((c) => String(c ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().includes(termino));
    });
  }, [insumos, filtroExistencias]);

  const {
    pagina: paginaExistencias, totalPaginas: totalPaginasExistencias, total: totalExistencias,
    visibles: existenciasVisibles, setPagina: setPaginaExistencias,
  } = usePaginacion(existenciasFiltradas, TAMANIO_PAGINA);

  const {
    pagina, totalPaginas, total, visibles: movimientosVisibles, setPagina,
  } = usePaginacion(movimientosFiltrados, TAMANIO_PAGINA);

  const formatDate = (isoString: string) => {
    return new Date(isoString).toLocaleDateString('es-ES', {
      year: 'numeric', month: 'short', day: 'numeric',
      hour: '2-digit', minute: '2-digit'
    });
  };

  const buscarTraza = async (
    pagina = trazaPagina,
    tamanio = trazaSize,
    presentationId: string = trazaPresentationId
  ) => {
    if (!presentationId) {
      showToast('Selecciona una presentación', 'error');
      return;
    }

    setTrazaCargando(true);
    try {
      const res = await api.get('/movimientos/paginado', {
        params: { page: pagina, size: tamanio, presentationId }
      });
      setTrazaMovimientos(res.data.content || []);
      setTrazaTotal(res.data.totalElements || 0);
      setTrazaTotalPaginas(res.data.totalPages || 0);
      setTrazaPagina(pagina);
      setTrazaSize(tamanio);

      // El catálogo jerárquico (/items) ya trae el stock de cada presentación,
      // incluidas las inactivas. Antes se consultaba GET /presentations/{id},
      // que no existe en el backend: el 404 se silenciaba y "Stock actual"
      // nunca aparecía en pantalla.
      const presentacion = catalogoItems
        .flatMap((i: any) => i.presentations || [])
        .find((p: any) => String(p.id) === String(presentationId));
      setTrazaStock(presentacion?.stock ?? null);
    } catch (error) {
      console.error('Error cargando la trazabilidad del producto', error);
    } finally {
      setTrazaCargando(false);
    }
  };

  // Desde la vista por defecto (Existencias) el usuario ya está mirando el
  // producto que le interesa. En vez de obligarlo a ir a Trazabilidad y
  // buscarlo otra vez, este atajo precarga material + presentación y consulta
  // el histórico de esa presentación en un solo clic.
  const verTrazabilidad = (presentacion: any) => {
    const id = String(presentacion.id);
    const item = catalogoItems.find((i: any) =>
      (i.presentations || []).some((p: any) => String(p.id) === id)
    );
    setTrazaItemId(item ? String(item.id) : '');
    setTrazaPresentationId(id);
    setTab('trazabilidad');
    buscarTraza(0, trazaSize, id);
  };

  const exportarTrazabilidad = async (formato: 'excel' | 'pdf') => {
    if (!trazaPresentationId || trazaTotal === 0) return;

    setExportandoTraza(formato);
    try {
      const response = await api.get(`/reportes/kardex/${trazaPresentationId}/${formato}`, { responseType: 'blob' });
      const extension = formato === 'excel' ? 'xlsx' : 'pdf';
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.download = `Kardex_${trazaPresentationId}_${Date.now()}.${extension}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error(`Error exportando Kárdex a ${formato.toUpperCase()}`, error);
      showToast(`No se pudo exportar el Kárdex a ${formato.toUpperCase()}.`, 'error');
    } finally {
      setExportandoTraza(null);
    }
  };

  const handleExportExcel = async () => {
    if (movimientosFiltrados.length === 0) {
      alert('No hay datos para exportar.');
      return;
    }

    try {
      const idsMovimientos = movimientosFiltrados.map(m => m.id);
      const response = await api.post('/reportes/excel', idsMovimientos, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `Reporte_Inventario_${new Date().getTime()}.xlsx`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Error exportando Excel', error);
      showToast('Ocurrió un error al generar el reporte.', 'error');
    }
  };

  const handleExportPdf = async () => {
    if (movimientosFiltrados.length === 0) {
      alert('No hay datos para exportar.');
      return;
    }

    try {
      const idsMovimientos = movimientosFiltrados.map(m => m.id);
      const response = await api.post('/reportes/pdf', idsMovimientos, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `Reporte_Inventario_${new Date().getTime()}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Error exportando PDF', error);
      showToast('Ocurrió un error al generar el reporte PDF.', 'error');
    }
  };


  return (
    <div className="page-container animate-in fade-in duration-300">
      <div className="flex flex-col md:flex-row md:items-center justify-between mb-6 gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-800 tracking-tight">Kárdex</h1>
          <p className="text-slate-500 mt-1">Trazabilidad por producto con saldo acumulado.</p>
        </div>
      </div>

      <div className="flex items-center gap-2 mb-6">
        <button onClick={() => setTab('trazabilidad')} className={`${btn(tab === 'trazabilidad' ? 'primario' : 'neutro', 'barra')}`}>Trazabilidad por producto</button>
        <button onClick={() => setTab('reportes')} className={`${btn(tab === 'reportes' ? 'primario' : 'neutro', 'barra')}`}>Histórico global con filtros</button>
        <button onClick={() => setTab('existencias')} className={`${btn(tab === 'existencias' ? 'primario' : 'neutro', 'barra')}`}>Existencias</button>
      </div>

      {tab === 'existencias' && (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="p-6 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-slate-800">Existencias</h2>
              <p className="text-sm text-slate-500 mt-1">Consulta de stock actual por presentación (solo lectura).</p>
            </div>
            <div className="relative w-full md:w-72">
              <label htmlFor="filtro-existencias" className="sr-only">Buscar existencia</label>
              <svg aria-hidden="true" className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                id="filtro-existencias"
                type="search"
                value={filtroExistencias}
                onChange={(e) => { setFiltroExistencias(e.target.value); setPaginaExistencias(0); }}
                placeholder="Material, código o presentación"
                title="Filtra las existencias por material, código o presentación"
                className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 text-sm uppercase tracking-wider">
                  <th className="p-4 font-semibold">Nº</th>
                  <th className="p-4 font-semibold">Material</th>
                  <th className="p-4 font-semibold">Presentación</th>
                  <th className="p-4 font-semibold">Tamaño</th>
                  <th className="p-4 font-semibold text-right">Stock</th>
                  <th className="p-4 font-semibold text-center">Mín / Máx</th>
                  <th className="p-4 font-semibold text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {existenciasVisibles.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-slate-400">
                      {filtroExistencias.trim() ? 'No se encontraron coincidencias' : 'Sin existencias registradas'}
                    </td>
                  </tr>
                ) : (
                  existenciasVisibles.map((p: any) => (
                    <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="p-4 text-slate-500 font-medium">{p.code}</td>
                      <td className="p-4 font-semibold text-slate-900">
                        <span className="flex items-center gap-2">
                          {p.item}
                          {p.activo === false && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold bg-slate-200 text-slate-600">
                              Inactivo
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="p-4 text-slate-900">{p.presentation}</td>
                      <td className="p-4 text-slate-600">{p.size}</td>
                      <td className="p-4 text-right">
                        <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold ${
                          (p.stock ?? 0) > 10 ? 'bg-green-100 text-green-700' : (p.stock ?? 0) > 0 ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-rose-700'
                        }`}>
                          {p.stock ?? 0}
                        </span>
                      </td>
                      <td className="p-4 text-center text-slate-500 text-sm">
                        {p.minStock ?? '—'} / {p.maxStock ?? '—'}
                      </td>
                      <td className="p-4 text-right">
                        <button
                          onClick={() => verTrazabilidad(p)}
                          className={btn('fantasma', 'fila')}
                          title={`Ver trazabilidad de ${p.item} (${p.presentation} ${p.size})`}
                        >
                          Trazabilidad
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <Paginacion
            pagina={paginaExistencias}
            totalPaginas={totalPaginasExistencias}
            total={totalExistencias}
            onCambioPagina={setPaginaExistencias}
            etiqueta="presentaciones"
          />
        </div>
      )}

      {tab === 'reportes' && (
        <div>

          <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200 mb-8">
            <h3 className="text-sm font-bold text-slate-700 mb-4 uppercase tracking-wider">Filtros Cruzados</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Usuario</label>
                <select value={filtroUsuario} onChange={(e) => setFiltroUsuario(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm">
                  <option value="">Todos los Usuarios</option>
                  {usuarios.map((u: any) => (<option key={u.id} value={u.id}>{u.name} ({u.rol})</option>))}
                </select>
              </div>
              <div>
                <SearchableInsumoSelect
                  options={opcionesFiltroInsumo}
                  value={filtroInsumo}
                  onChange={setFiltroInsumo}
                  label="Insumo"
                  placeholder="Buscar insumo o código..."
                  emptyOptionLabel="Todos los insumos"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Tipo de Movimiento</label>
                <select value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm">
                  <option value="">Todos</option>
                  <option value="ENTRADA">ENTRADA</option>
                  <option value="SALIDA">SALIDA</option>
                  <option value="AJUSTE_POSITIVO">AJUSTE POSITIVO</option>
                  <option value="AJUSTE_NEGATIVO">AJUSTE NEGATIVO</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Fecha Inicio</label>
                <input type="date" value={fechaInicio} onChange={(e) => setFechaInicio(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Fecha Fin</label>
                <input type="date" value={fechaFin} onChange={(e) => setFechaFin(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm" />
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden mb-6">
            <div className="p-6 border-b border-slate-100 flex items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-slate-800">Resultados</h2>
              <div className="flex items-center gap-3">
                <span className="text-sm text-slate-500">{total} registros encontrados</span>
                <div className="flex items-center gap-2">
                  <ExportIconButton formato="pdf" onClick={handleExportPdf} />
                  <ExportIconButton formato="excel" onClick={handleExportExcel} />
                </div>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="px-6 py-4 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Fecha</th>
                    <th className="px-6 py-4 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Usuario</th>
                    <th className="px-6 py-4 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Movimiento</th>
                    <th className="px-6 py-4 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Insumo</th>
                    <th className="px-6 py-4 text-right text-xs font-semibold text-slate-500 uppercase tracking-wider">Cantidad</th>
                    <th className="px-6 py-4 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Justificación</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr><td colSpan={6} className="px-6 py-12 text-center text-slate-400">Cargando...</td></tr>
                  ) : movimientosVisibles.length === 0 ? (
                    <tr><td colSpan={6} className="px-6 py-12 text-center text-slate-400">No hay resultados con los filtros aplicados</td></tr>
                  ) : (
                    movimientosVisibles.map((mov: any) => (
                      <tr key={mov.id} className="hover:bg-slate-50/50 transition-colors">
                        <td className="px-6 py-4 text-sm text-slate-600">{formatDate(mov.createdAt)}</td>
                        <td className="px-6 py-4 text-sm text-slate-600">{mov.usuarioName}</td>
                        <td className="px-6 py-4">
                          <span className={`inline-flex px-2.5 py-1 rounded-full text-xs font-medium ${
                            mov.type === 'ENTRADA' || mov.type === 'AJUSTE_POSITIVO' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
                          }`}>{mov.type}</span>
                        </td>
                        <td className="px-6 py-4 text-sm text-slate-700 font-medium">{mov.itemName}</td>
                        <td className="px-6 py-4 text-sm text-right font-semibold text-slate-800">{mov.quantity}</td>
                        <td className="px-6 py-4 text-sm text-slate-500 max-w-xs truncate">{mov.detail || '-'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
          <Paginacion pagina={pagina} totalPaginas={totalPaginas} total={total} onCambioPagina={setPagina} etiqueta="movimientos" />
        </div>
      )}

      {tab === 'trazabilidad' && (
        <div>
          <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200 mb-6">
            <h3 className="text-sm font-bold text-slate-700 mb-4 uppercase tracking-wider">Buscar trazabilidad por producto</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <SearchableInsumoSelect
                  options={opcionesItemsTrazabilidad}
                  value={trazaItemId}
                  onChange={(value) => {
                    setTrazaItemId(value);
                    setTrazaPresentationId('');
                    setTrazaMovimientos([]);
                    setTrazaStock(null);
                    setTrazaPagina(0);
                    setTrazaTotal(0);
                    setTrazaTotalPaginas(0);
                  }}
                  label="Insumo"
                  placeholder="Buscar insumo o código..."
                />
              </div>
              <div>
                <label htmlFor="traza-presentacion" className="block text-xs font-semibold text-slate-500 mb-1">Presentación</label>
                <select id="traza-presentacion" value={trazaPresentationId} onChange={(e) => { setTrazaPresentationId(e.target.value); setTrazaMovimientos([]); setTrazaStock(null); setTrazaPagina(0); setTrazaTotal(0); setTrazaTotalPaginas(0); }} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm">
                  <option value="">Seleccionar presentación</option>
                  {(catalogoItems.find((item: any) => item.id.toString() === trazaItemId)?.presentations || []).map((presentation: any) => (
                    <option key={presentation.id} value={presentation.id}>
                      {presentation.name} {presentation.size}{presentation.activo === false ? ' (Inactiva)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex justify-end mt-4">
              <button onClick={() => buscarTraza(0, trazaSize)} className={btn('primario', 'barra')}>Buscar trazabilidad</button>
            </div>
            {trazaStock !== null && <p className="mt-3 text-sm text-slate-600">Stock actual: <span className="font-semibold">{trazaStock}</span></p>}
          </div>

          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-slate-800">Resultados</h2>
              <div className="flex items-center gap-2">
                <ExportIconButton
                  formato="pdf"
                  onClick={() => exportarTrazabilidad('pdf')}
                  disabled={!trazaPresentationId || trazaTotal === 0 || trazaCargando || exportandoTraza !== null}
                  cargando={exportandoTraza === 'pdf'}
                />
                <ExportIconButton
                  formato="excel"
                  onClick={() => exportarTrazabilidad('excel')}
                  disabled={!trazaPresentationId || trazaTotal === 0 || trazaCargando || exportandoTraza !== null}
                  cargando={exportandoTraza === 'excel'}
                />
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="px-6 py-4 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Fecha</th>
                    <th className="px-6 py-4 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Tipo</th>
                    <th className="px-6 py-4 text-right text-xs font-semibold text-slate-500 uppercase tracking-wider">Cantidad</th>
                    <th className="px-6 py-4 text-right text-xs font-semibold text-slate-500 uppercase tracking-wider">Saldo después</th>
                    <th className="px-6 py-4 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Usuario</th>
                    <th className="px-6 py-4 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Justificación</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {trazaCargando ? (
                    <tr><td colSpan={6} className="px-6 py-10 text-center text-slate-400">Cargando...</td></tr>
                  ) : trazaMovimientos.length === 0 ? (
                    <tr><td colSpan={6} className="px-6 py-10 text-center text-slate-400">Sin movimientos para mostrar</td></tr>
                  ) : trazaMovimientos.map((m: any) => (
                    <tr key={m.id} className="hover:bg-slate-50/50 transition-colors">
                      <td className="px-6 py-4 text-sm text-slate-600">{formatDate(m.createdAt)}</td>
                      <td className="px-6 py-4 text-sm font-medium text-slate-700">{m.type}</td>
                      <td className="px-6 py-4 text-sm text-right font-semibold text-slate-800">{m.quantity}</td>
                      <td className="px-6 py-4 text-sm text-right text-slate-700">{m.balanceAfter ?? '-'}</td>
                      <td className="px-6 py-4 text-sm text-slate-600">{m.usuarioName}</td>
                      <td className="px-6 py-4 text-sm text-slate-600">{m.detail || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {(trazaTotalPaginas > 1 || trazaTotal > 0) && (
              <div className="p-4 border-t border-slate-100">
                <Paginacion
                  pagina={trazaPagina}
                  totalPaginas={trazaTotalPaginas}
                  total={trazaTotal}
                  onCambioPagina={(p) => buscarTraza(p)}
                  onCambioTamanio={(sz) => buscarTraza(0, sz)}
                  tamanioPagina={trazaSize}
                  tamanios={[10,20,50]}
                  etiqueta="movimientos"
                  variant="tarjeta"
                />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
