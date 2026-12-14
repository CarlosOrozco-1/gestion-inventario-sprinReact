import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import Reportes from './Reportes';

const apiMocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../api/axios', () => ({ default: apiMocks }));

function paginaTrazabilidad(pagina: number) {
  return Promise.resolve({
    data: {
      content: [
        {
          id: pagina + 1,
          type: 'ENTRADA',
          quantity: 12,
          balanceAfter: 45,
          detail: `Movimiento de prueba página ${pagina}`,
          createdAt: '2026-10-20T10:00:00',
          usuarioName: 'Administrador',
        },
      ],
      totalPages: 2,
      totalElements: 12,
      number: pagina,
      size: 10,
    },
  });
}

async function abrirTrazabilidad() {
  render(<Reportes />);
  fireEvent.click(screen.getByRole('button', { name: 'Trazabilidad por producto' }));

  const insumo = screen.getByRole('combobox', { name: 'Insumo' });
  fireEvent.change(insumo, { target: { value: 'Guantes' } });
  fireEvent.click(await screen.findByRole('option', { name: 'Guantes Nitrilo' }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Presentación' }), { target: { value: '22' } });
  fireEvent.click(screen.getByRole('button', { name: 'Buscar trazabilidad' }));

  expect(await screen.findByText('Movimiento de prueba página 0')).toBeInTheDocument();
}

describe('Reportes', () => {
  beforeEach(() => {
    apiMocks.get.mockReset();
    apiMocks.post.mockReset();
    apiMocks.get.mockImplementation((url: string, config?: any) => {
      if (url === '/movimientos') return Promise.resolve({ data: [] });
      if (url === '/insumos') {
        return Promise.resolve({
          data: [{ id: 22, item: 'Guantes Nitrilo', presentation: 'Caja', size: '100 unidades', stock: 45 }],
        });
      }
      if (url === '/items') {
        return Promise.resolve({
          data: [{
            id: 7,
            name: 'Guantes Nitrilo',
            presentations: [
              { id: 22, name: 'Caja', size: '100 unidades', stock: 45, activo: true },
              { id: 23, name: 'Bolsa', size: '50 unidades', stock: 0, activo: false },
            ],
          }],
        });
      }
      if (url === '/usuarios') return Promise.resolve({ data: [] });
      if (url === '/movimientos/paginado') {
        return paginaTrazabilidad(config?.params?.page ?? 0);
      }
      throw new Error(`Endpoint inesperado: ${url}`);
    });
  });

  it('filtra el histórico global al seleccionar un insumo buscado', async () => {
    const getBase = apiMocks.get.getMockImplementation();
    apiMocks.get.mockImplementation((url: string, config?: any) => {
      if (url === '/movimientos') {
        return Promise.resolve({ data: [
          { id: 1, itemName: 'Guantes Nitrilo', type: 'ENTRADA', quantity: 5, createdAt: '2026-10-20T10:00:00', usuarioName: 'Admin' },
          { id: 2, itemName: 'Mascarilla', type: 'SALIDA', quantity: 2, createdAt: '2026-10-20T11:00:00', usuarioName: 'Admin' },
        ] });
      }
      if (url === '/insumos') {
        return Promise.resolve({ data: [
          { id: 22, item: 'Guantes Nitrilo', code: 1001, presentation: 'Caja', size: '100 unidades', stock: 45 },
          { id: 24, item: 'Mascarilla', code: 1002, presentation: 'Paquete', size: '50 unidades', stock: 20 },
        ] });
      }
      return getBase?.(url, config);
    });
    render(<Reportes />);
    fireEvent.click(screen.getByRole('button', { name: 'Histórico global con filtros' }));

    const insumo = screen.getByRole('combobox', { name: 'Insumo' });
    fireEvent.change(insumo, { target: { value: 'Guantes' } });
    fireEvent.click(await screen.findByRole('option', { name: 'Guantes Nitrilo' }));

    expect(screen.getByText('Guantes Nitrilo', { selector: 'td' })).toBeInTheDocument();
    expect(screen.queryByText('Mascarilla', { selector: 'td' })).not.toBeInTheDocument();
  });

  it('abre el Kárdex en la pestaña Existencias por defecto', async () => {
    render(<Reportes />);

    expect(await screen.findByRole('heading', { name: 'Existencias' })).toBeInTheDocument();
    expect(await screen.findByText('Guantes Nitrilo')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Exportar Excel' })).not.toBeInTheDocument();
  });

  it('abre la trazabilidad de la presentación desde la vista Existencias', async () => {
    render(<Reportes />);

    fireEvent.click(await screen.findByRole('button', { name: 'Trazabilidad' }));

    expect(await screen.findByText('Movimiento de prueba página 0')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Presentación' })).toHaveValue('22');

    const request = apiMocks.get.mock.calls.find((call) => call[0] === '/movimientos/paginado');
    expect((request as any[])[1].params).toEqual({ page: 0, size: 10, presentationId: '22' });
  });

  it('ubica las exportaciones del histórico global en el encabezado de resultados', async () => {
    render(<Reportes />);
    fireEvent.click(screen.getByRole('button', { name: 'Histórico global con filtros' }));

    const encabezado = (await screen.findByRole('heading', { name: 'Resultados' })).parentElement;
    expect(encabezado).not.toBeNull();
    expect(within(encabezado as HTMLElement).getByRole('button', { name: 'Exportar PDF' })).toBeInTheDocument();
    expect(within(encabezado as HTMLElement).getByRole('button', { name: 'Exportar Excel' })).toBeInTheDocument();
  });

  it('carga presentaciones desde el catálogo jerárquico y conserva las inactivas para trazabilidad', async () => {
    render(<Reportes />);
    fireEvent.click(screen.getByRole('button', { name: 'Trazabilidad por producto' }));

    const insumo = screen.getByRole('combobox', { name: 'Insumo' });
    fireEvent.change(insumo, { target: { value: 'Guantes' } });
    fireEvent.click(await screen.findByRole('option', { name: 'Guantes Nitrilo' }));

    expect(await screen.findByRole('option', { name: 'Caja 100 unidades' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Bolsa 50 unidades (Inactiva)' })).toBeInTheDocument();
    expect(apiMocks.get).toHaveBeenCalledWith('/items');
  });

  it('muestra las exportaciones en el encabezado de resultados', async () => {
    await abrirTrazabilidad();

    const encabezado = screen.getByRole('heading', { name: 'Resultados' }).parentElement;
    expect(encabezado).not.toBeNull();
    expect(within(encabezado as HTMLElement).getByRole('button', { name: 'Exportar PDF' })).toBeInTheDocument();
    expect(within(encabezado as HTMLElement).getByRole('button', { name: 'Exportar Excel' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Buscar trazabilidad' })).toBeInTheDocument();
  });

  it('muestra los movimientos, el saldo y el total sin romper el render', async () => {
    await abrirTrazabilidad();

    expect(screen.getByText(/Stock actual:/)).toHaveTextContent('45');
    expect(screen.getByText('Página 1 de 2 · 12 movimientos')).toBeInTheDocument();
    expect(screen.getByText('45', { selector: 'td' })).toBeInTheDocument();

    const request = apiMocks.get.mock.calls.find((call) => call[0] === '/movimientos/paginado');
    expect((request as any[])[1].params).toEqual({ page: 0, size: 10, presentationId: '22' });
  });

  it('vuelve a consultar al cambiar de página o tamaño', async () => {
    await abrirTrazabilidad();

    fireEvent.change(screen.getByTitle('Registros por página'), { target: { value: '50' } });
    await waitFor(() => {
      const requests = apiMocks.get.mock.calls.filter((call) => call[0] === '/movimientos/paginado');
      expect((requests[requests.length - 1] as any[])[1].params).toEqual({ page: 0, size: 50, presentationId: '22' });
    });

    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
    expect(await screen.findByText('Movimiento de prueba página 1')).toBeInTheDocument();
    await waitFor(() => {
      const requests = apiMocks.get.mock.calls.filter((call) => call[0] === '/movimientos/paginado');
      expect((requests[requests.length - 1] as any[])[1].params).toEqual({ page: 1, size: 50, presentationId: '22' });
    });
  });

  it.each([
    ['Excel', 'excel'],
    ['PDF', 'pdf'],
  ] as const)('exporta la trazabilidad completa a %s', async (nombre, formato) => {
    Object.defineProperty(window.URL, 'createObjectURL', { configurable: true, value: vi.fn(() => 'blob:test') });
    Object.defineProperty(window.URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    apiMocks.get.mockImplementation((url: string, config?: any) => {
      if (url === `/reportes/kardex/22/${formato}`) {
        return Promise.resolve({ data: new Blob(['archivo']), config });
      }
      if (url === '/movimientos') return Promise.resolve({ data: [] });
      if (url === '/insumos') return Promise.resolve({ data: [{ id: 22, item: 'Guantes Nitrilo', stock: 45 }] });
      if (url === '/items') {
        return Promise.resolve({ data: [{ id: 7, name: 'Guantes Nitrilo', presentations: [{ id: 22, name: 'Caja', size: '100 unidades', stock: 45 }] }] });
      }
      if (url === '/usuarios') return Promise.resolve({ data: [] });
      if (url === '/movimientos/paginado') return paginaTrazabilidad(config?.params?.page ?? 0);
      throw new Error(`Endpoint inesperado: ${url}`);
    });

    await abrirTrazabilidad();
    fireEvent.click(screen.getByRole('button', { name: `Exportar ${nombre}` }));

    await waitFor(() => {
      expect(apiMocks.get).toHaveBeenCalledWith(`/reportes/kardex/22/${formato}`, { responseType: 'blob' });
    });
    expect(click).toHaveBeenCalled();
    click.mockRestore();
  });
});
