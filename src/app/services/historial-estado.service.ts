import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { API_URL } from '../shared/config';
import { HistorialEstado } from '../models/pedido';

// Historial de estados: quién hizo cada cambio de un pedido y a qué hora
@Injectable({ providedIn: 'root' })
export class HistorialEstadoService {
  private http = inject(HttpClient);
  private apiUrl = `${API_URL}/historial-estados`;

  // Atención y admin: línea de tiempo de un pedido
  porPedido(pedidoId: number): Observable<HistorialEstado[]> {
    return this.http.get<HistorialEstado[]>(`${this.apiUrl}/pedido/${pedidoId}`);
  }

  // Admin: eventos de los pedidos de un rango ("2026-11-01")
  listar(desde: string, hasta: string): Observable<HistorialEstado[]> {
    return this.http.get<HistorialEstado[]>(this.apiUrl, { params: { desde, hasta } });
  }
}
