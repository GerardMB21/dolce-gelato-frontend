import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { API_URL } from '../shared/config';
import {
  Cotizacion, EstadoPedido, MetodoPago, Pagina, Pedido, PedidoRequest, ReporteVentas, Seguimiento, VentaLocalRequest,
} from '../models/pedido';

const CLAVE_ULTIMO = 'dolce-gelato-ultimo-pedido';

@Injectable({ providedIn: 'root' })
export class PedidoService {
  private http = inject(HttpClient);
  private apiUrl = `${API_URL}/pedidos`;

  // El último pedido hecho en este navegador (para la página de confirmación)
  readonly ultimoPedido = signal<Pedido | null>(this.leerUltimo());

  // Público: el cliente hace su pedido
  registrar(pedido: PedidoRequest): Observable<Pedido> {
    return this.http.post<Pedido>(this.apiUrl, pedido).pipe(
      tap((creado) => {
        this.ultimoPedido.set(creado);
        try {
          sessionStorage.setItem(CLAVE_ULTIMO, JSON.stringify(creado));
        } catch {
          // no es crítico
        }
      }),
    );
  }

  // Público: total calculado por el backend antes de confirmar
  cotizar(pedido: PedidoRequest): Observable<Cotizacion> {
    return this.http.post<Cotizacion>(`${this.apiUrl}/cotizar`, pedido);
  }

  // Atención: venta en el mostrador
  venderEnLocal(venta: VentaLocalRequest): Observable<Pedido> {
    return this.http.post<Pedido>(`${this.apiUrl}/local`, venta);
  }

  // Cocina: pedidos con algo de la línea Burger por preparar
  listarCocina(): Observable<Pedido[]> {
    return this.http.get<Pedido[]>(`${this.apiUrl}/cocina`);
  }

  // Cocina (o atención): la cocina terminó su parte
  marcarCocinaLista(id: number): Observable<Pedido> {
    return this.http.patch<Pedido>(`${this.apiUrl}/${id}/cocina-lista`, null);
  }

  // Público: consulta con el código
  seguimiento(codigo: string): Observable<Seguimiento> {
    return this.http.get<Seguimiento>(`${this.apiUrl}/seguimiento/${encodeURIComponent(codigo.trim())}`);
  }

  // Atención: sin estado devuelve los pedidos en curso
  listar(estado?: EstadoPedido): Observable<Pedido[]> {
    const params: Record<string, string> = estado ? { estado } : {};
    return this.http.get<Pedido[]>(this.apiUrl, { params });
  }

  // Cliente con sesión: sus pedidos
  misPedidos(): Observable<Pedido[]> {
    return this.http.get<Pedido[]>(`${this.apiUrl}/mios`);
  }

  // Admin: reporte de ventas de un rango de fechas ("2026-11-01")
  reporte(desde: string, hasta: string): Observable<ReporteVentas> {
    return this.http.get<ReporteVentas>(`${this.apiUrl}/reporte`, { params: { desde, hasta } });
  }

  // Admin: historial paginado
  historial(desde: string, hasta: string, pagina: number, tamanio: number, estado?: EstadoPedido): Observable<Pagina<Pedido>> {
    const params: Record<string, string | number> = { desde, hasta, pagina, tamanio };
    if (estado) params['estado'] = estado;
    return this.http.get<Pagina<Pedido>>(`${this.apiUrl}/historial`, { params });
  }

  buscarPorId(id: number): Observable<Pedido> {
    return this.http.get<Pedido>(`${this.apiUrl}/${id}`);
  }

  cambiarEstado(id: number, estado: EstadoPedido, motivo?: string): Observable<Pedido> {
    return this.http.patch<Pedido>(`${this.apiUrl}/${id}/estado`, { estado, motivo: motivo ?? null });
  }

  // ===== Entrega y pago: el pago va dentro de la entrega =====

  // Repartidor (o atención): deliveries por preparar, listos para salir y en camino
  listarReparto(): Observable<Pedido[]> {
    return this.http.get<Pedido[]>(`${this.apiUrl}/reparto`);
  }

  // Efectivo que el repartidor cobró y todavía no entrega a atención
  listarPorRendir(): Observable<Pedido[]> {
    return this.http.get<Pedido[]>(`${this.apiUrl}/por-rendir`);
  }

  // Repartidor: "Salí"
  salir(id: number): Observable<Pedido> {
    return this.http.patch<Pedido>(`${this.apiUrl}/${id}/salida`, null);
  }

  // Recojo: "Cobrar y entregar" con el método. Delivery o ya pagado: sin método
  entregar(id: number, metodoPago: MetodoPago | null = null, pagaCon: number | null = null): Observable<Pedido> {
    return this.http.patch<Pedido>(`${this.apiUrl}/${id}/entregar`, metodoPago ? { metodoPago, pagaCon } : null);
  }

  // Repartidor: "No se pudo entregar"
  noEntregado(id: number, motivo: string): Observable<Pedido> {
    return this.http.patch<Pedido>(`${this.apiUrl}/${id}/no-entregado`, { motivo });
  }

  // Atención: "Recibí" el efectivo del repartidor
  recibirEfectivo(id: number): Observable<Pedido> {
    return this.http.patch<Pedido>(`${this.apiUrl}/${id}/recibir-efectivo`, null);
  }

  private leerUltimo(): Pedido | null {
    try {
      const guardado = sessionStorage.getItem(CLAVE_ULTIMO);
      return guardado ? (JSON.parse(guardado) as Pedido) : null;
    } catch {
      return null;
    }
  }
}
