import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { API_URL } from '../shared/config';
import { CierreTurno, CierreTurnoRequest, ResumenTurno } from '../models/pedido';

// Cierre de turno: cuadre de caja al cambiar de turno
@Injectable({ providedIn: 'root' })
export class CierreTurnoService {
  private http = inject(HttpClient);
  private apiUrl = `${API_URL}/cierres-turno`;

  // Atención: lo que el sistema espera encontrar en caja
  resumen(): Observable<ResumenTurno> {
    return this.http.get<ResumenTurno>(`${this.apiUrl}/resumen`);
  }

  // Atención: cierra el turno con lo que contó
  cerrar(datos: CierreTurnoRequest): Observable<CierreTurno> {
    return this.http.post<CierreTurno>(this.apiUrl, datos);
  }

  // Admin: cierres de un rango ("2026-11-01")
  listar(desde: string, hasta: string): Observable<CierreTurno[]> {
    return this.http.get<CierreTurno[]>(this.apiUrl, { params: { desde, hasta } });
  }
}
