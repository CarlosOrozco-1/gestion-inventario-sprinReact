import { useState, useEffect } from 'react';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend
} from 'recharts';
import api from '../api/axios';
import Paginacion from '../components/Paginacion';
import { useToastStore } from '../store/useToastStore';

// Estado de disponibilidad (semáforo) de un insumo dentro de su rango [min, max].
// Criterios (regla de negocio, ver AGENTS.md):
//   ROJO    = stock <= mínimo: hay existencias pero quedan pocas ("bajo").
//   NARANJA = entre el mínimo y la zona óptima: bien, pero aún no óptimo.
//   VERDE   = zona óptima: stock >= 80% del máximo (incluye sobre-meta).
const disponibilidad = (stock: number, minStock: number, maxStock: number) => {
  const min = Number(minStock) || 0;
  const max = Number(maxStock) || 1;
  if (stock <= min) return { color: '#ef4444', key: 'bajo', label: 'Bajo' };
  if (stock >= max * 0.8) return { color: '#22c55e', key: 'optimo', label: 'Óptimo' };
  return { color: '#f97316', key: 'regular', label: 'Regular' };
};

// Máximo de alertas de reabastecimiento por página. Acota la altura de la tarjeta
// para que, con muchas alertas, la página NO se extienda hacia abajo.
const ALERTAS_POR_PAGINA = 5;

export default function Dashboard() {
  const { showToast } = useToastStore((s: any) => s.showToast);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [insumos, setInsumos] = useState<any[]>([]);
  const [movimientos, setMovimientos] = useState<any[]>([]);
  const [paginaAlertas, setPaginaAlertas] = useState(0);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [resInsumos, resMovs] = await Promise.all([
          api.get('/insumos'),
          api.get('/movimientos')
        ]);
        setInsumos(resInsumos.data);
        setMovimientos(resMovs.data);
      } catch (error: any) {
        setError('No se pudieron cargar los datos. Verifica la conexión o recarga la página.');
        showToast('Error cargando dashboard', 'error');
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-[70vh]">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand-600"></div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="page-container flex flex-col items-center justify-center min-h-screen bg-slate-50">
        <div className="bg-white rounded-2xl shadow-xl p-8 text-center max-w-md animate-in fade-in duration-300">
          <div className="w-16 h-16 rounded-2xl bg-rose-50 mx-auto mb-4">
            <svg className="w-8 h-8 text-rose-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2-2v6a2 2 0 002-2m10 0V9a2 2 0 00-2-2M10 7l3 3m5-3a2 2 0 012 2v6a2 2 0 01-2 2h-6a2 2 0 01-2-2v-6a2 2 0 012-2m7.568 17.082a2.25 2.25 0 01.134-.568l1.757-2.163L18.183 14l-5.857 5.06a2.25 2.25 0 01-.58.285l-2.195 3.527a2.25 2.25 0 01-.95.58L15 21l1.183-5.06a2.25 2.25 0 01-.03-.343z" />
            </svg>
          </div>
          <h2 className="text-2xl font-bold text-slate-800 mb-2">Error al cargar el panel</h2>
          <p className="text-slate-500 mb-6">No se pudieron cargar los datos del panel de control. Por favor, inténtalo de nuevo.</p>
          <button
            onClick={() => window.location.reload()}
            className="mt-4 inline-block px-6 py-2.5 bg-brand-600 text-white rounded-xl font-medium transition-colors hover:bg-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-500/40 focus:ring-offset-2"
          >
            Reintentar
          </button>
        </div>
      </div>
    );
  }

  // --- CÁLCULO DE KPIs ---
  const totalInsumos = insumos.length;
  const stockCritico = insumos.filter(i => i.stock <= (i.minStock || 5));

  // Paginación de las alertas de reabastecimiento (se calcula en cliente: el
  // conjunto ya viene completo desde /insumos). `paginaAlertasSegura` acota el
  // índice por si el total de alertas baja y la página actual queda huérfana.
  const totalPaginasAlertas = Math.max(1, Math.ceil(stockCritico.length / ALERTAS_POR_PAGINA));
  const paginaAlertasSegura = Math.min(paginaAlertas, totalPaginasAlertas - 1);
  const alertasPagina = stockCritico.slice(
    paginaAlertasSegura * ALERTAS_POR_PAGINA,
    (paginaAlertasSegura + 1) * ALERTAS_POR_PAGINA
  );
  
  // Total Entradas y Salidas
  let totalEntradas = 0;
  let totalSalidas = 0;
  movimientos.forEach(m => {
    if (m.type.includes('ENTRADA') || m.type === 'AJUSTE_POSITIVO') {
      totalEntradas += m.quantity;
    } else if (m.type.includes('SALIDA') || m.type === 'AJUSTE_NEGATIVO') {
      totalSalidas += m.quantity;
    }
  });

  // --- DATOS PARA GRÁFICOS ---
  // 1. Top 5 Insumos con más Stock (Gráfico de Barras). Cada barra y su tooltip
  //    muestran el estado semáforo de disponibilidad (verde óptimo / naranja
  //    regular / rojo bajo) según el rango [minStock, maxStock] de cada insumo.
  const topStockData = [...insumos]
    .sort((a, b) => b.stock - a.stock)
    .slice(0, 5)
    .map(i => {
      const min = i.minStock || 5;
      const max = i.maxStock || 50;
      const estado = disponibilidad(i.stock, min, max);
      return {
        name: i.item.length > 15 ? i.item.substring(0, 15) + '...' : i.item,
        item: i.item,
        stock: i.stock,
        minStock: min,
        maxStock: max,
        estado,
        fill: estado.color
      };
    });

  // 2. Distribución de Movimientos (Gráfico de Pastel)
  const movsAgrupados = movimientos.reduce((acc, curr) => {
    acc[curr.type] = (acc[curr.type] || 0) + curr.quantity;
    return acc;
  }, {});

  const COLORS = ['#10b981', '#f43f5e', '#3b82f6', '#f59e0b'];
  const pieData = Object.keys(movsAgrupados).map(tipo => ({
    name: tipo,
    value: movsAgrupados[tipo]
  }));

  // Tooltip del Top 5: muestra el estado semáforo y el rango [min, max] del insumo.
  const TopTooltip = ({ active, payload }: any) => {
    if (!active || !payload?.length) return null;
    const d = payload[0].payload;
    return (
      <div className="bg-white rounded-xl px-4 py-3 shadow-lg border border-slate-100 text-sm">
        <p className="font-bold text-slate-800 mb-1">{d.item}</p>
        <div className="flex items-center gap-2 text-slate-600">
          <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ background: d.estado.color }}></span>
          <span>{d.estado.label}</span>
          <span className="font-semibold text-slate-800">· {d.stock} uds</span>
        </div>
        <p className="text-xs text-slate-400 mt-1">Rango {d.minStock} – {d.maxStock}</p>
      </div>
    );
  };

  return (
    <div className="page-container space-y-8 animate-in fade-in duration-500">
      
      {/* Header */}
      <div>
        <h1 className="text-3xl font-bold text-slate-800 tracking-tight">Panel de Control</h1>
        <p className="text-slate-500 mt-1">Resumen general del estado de inventario y movimientos recientes.</p>
      </div>

      {/* Tarjetas de KPIs */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        
        <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 flex items-center gap-4 transition-transform hover:-translate-y-1">
          <div className="p-3 bg-brand-50 text-brand-600 rounded-xl">
            <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 002-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
            </svg>
          </div>
          <div>
            <p className="text-sm font-medium text-slate-500">Total Insumos (Catálogo)</p>
            <h3 className="text-3xl font-bold text-slate-800">{totalInsumos}</h3>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 flex items-center gap-4 transition-transform hover:-translate-y-1">
          <div className="p-3 bg-emerald-50 text-emerald-600 rounded-xl">
            <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
            </svg>
          </div>
          <div>
            <p className="text-sm font-medium text-slate-500">Volumen de Entradas</p>
            <h3 className="text-3xl font-bold text-slate-800">{totalEntradas}</h3>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 flex items-center gap-4 transition-transform hover:-translate-y-1">
          <div className="p-3 bg-rose-50 text-rose-600 rounded-xl">
            <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 17h8m0 0V9m0 8l-8-8-4 4-6-6" />
            </svg>
          </div>
          <div>
            <p className="text-sm font-medium text-slate-500">Volumen de Salidas</p>
            <h3 className="text-3xl font-bold text-slate-800">{totalSalidas}</h3>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 flex items-center gap-4 transition-transform hover:-translate-y-1">
          <div className="p-3 bg-amber-50 text-amber-600 rounded-xl">
            <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <div>
            <p className="text-sm font-medium text-slate-500">Stock Crítico (Bajo Mínimo)</p>
            <h3 className="text-3xl font-bold text-slate-800">{stockCritico.length}</h3>
          </div>
        </div>

      </div>

      {/* Gráficos y Tablas Secundarias */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Gráfico de Barras (Ocupa 2 columnas) */}
        <div className="lg:col-span-2 bg-white rounded-2xl p-6 shadow-sm border border-slate-100">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-lg font-bold text-slate-800">Top 5 Insumos con Mayor Disponibilidad</h3>
            <div className="flex items-center gap-4 text-xs text-slate-500" title="Disponibilidad según el rango de cada insumo: verde=óptimo, naranja=regular, rojo=bajo">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-red-500 inline-block"></span>
                Bajo
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-orange-500 inline-block"></span>
                Regular
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-green-500 inline-block"></span>
                Óptimo
              </span>
            </div>
          </div>
          {topStockData.length > 0 ? (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topStockData} margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{fill: '#64748b', fontSize: 12}} />
                  <YAxis axisLine={false} tickLine={false} tick={{fill: '#64748b', fontSize: 12}} />
                  <Tooltip 
                    cursor={{fill: '#f8fafc'}}
                    content={<TopTooltip />}
                    contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' }}
                  />
                  <Bar dataKey="stock" radius={[6, 6, 0, 0]} barSize={40}>
                    {topStockData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-72 flex items-center justify-center text-slate-400">No hay datos suficientes</div>
          )}
        </div>

        {/* Alertas de Stock */}
        <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 flex flex-col">
          <div className="flex items-center justify-between mb-4 gap-2">
            <h3
              className="text-lg font-bold text-slate-800"
              title="Insumos cuyo stock quedó igual o por debajo del mínimo configurado. Requieren reposición."
            >
              Alertas de Reabastecimiento
            </h3>
            {stockCritico.length > 0 && (
              <span
                className="px-2 py-1 rounded-md text-xs font-bold bg-amber-100 text-amber-700 flex-shrink-0"
                title="Total de insumos bajo el mínimo"
              >
                {stockCritico.length}
              </span>
            )}
          </div>

          <div className="flex-1 min-h-0 max-h-72 overflow-y-auto pr-2">
            {stockCritico.length === 0 ? (
              <div className="text-center text-emerald-500 py-10">
                <svg className="w-12 h-12 mx-auto mb-2 opacity-50" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <p className="font-medium">Inventario saludable</p>
                <p className="text-sm opacity-80 mt-1">Ningún insumo bajo el límite crítico.</p>
              </div>
            ) : (
              <ul className="space-y-3">
                {alertasPagina.map(item => (
                  <li key={item.id} className="flex items-center justify-between p-3 rounded-lg bg-amber-50/50 border border-amber-100">
                    <div className="flex items-center gap-3 overflow-hidden">
                      <div className="w-2 h-2 rounded-full bg-amber-500 flex-shrink-0"></div>
                      <p className="text-sm font-semibold text-slate-700 truncate" title={item.item}>
                        {item.item}
                      </p>
                    </div>
                    <span className="text-sm font-bold text-amber-700 bg-amber-100 px-2 py-1 rounded-md flex-shrink-0">
                      {item.stock} uds
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {totalPaginasAlertas > 1 && (
            <div className="mt-4">
              <Paginacion
                pagina={paginaAlertasSegura}
                totalPaginas={totalPaginasAlertas}
                total={stockCritico.length}
                onCambioPagina={setPaginaAlertas}
                etiqueta="alertas"
                variant="tarjeta"
              />
            </div>
          )}
        </div>

      </div>

    </div>
  );
}
