import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CierreTurnoService } from '../../../services/cierre-turno.service';
import { CierreTurno } from '../../../models/pedido';
import { SolesPipe } from '../../../shared/soles.pipe';
import { fechaDe, fechaIso, horaDe, mensajeConEstado } from '../../../shared/utilidades';

// Cierres de turno (RN-17): el dueño revisa si la caja cuadró en cada cambio de turno
@Component({
  selector: 'app-admin-cierres',
  imports: [SolesPipe],
  templateUrl: './admin-cierres.html',
  styleUrls: ['../admin-comun.scss', './admin-cierres.scss'],
})
export class AdminCierres implements OnInit {
  private cierreService = inject(CierreTurnoService);

  desde = signal(this.haceDias(6));
  hasta = signal(fechaIso(new Date()));
  cierres = signal<CierreTurno[]>([]);
  cargando = signal(false);
  error = signal('');

  protected fechaDe = fechaDe;
  protected horaDe = horaDe;

  diferenciaTotal = computed(() => this.cierres().reduce((suma, c) => suma + Number(c.diferencia), 0));
  conDiferencia = computed(() => this.cierres().filter((c) => Number(c.diferencia) !== 0).length);

  ngOnInit(): void {
    this.cargar();
  }

  aplicar(desde: string, hasta: string): void {
    if (!desde || !hasta) {
      this.error.set('Elige las dos fechas.');
      return;
    }
    this.desde.set(desde);
    this.hasta.set(hasta);
    this.cargar();
  }

  cargar(): void {
    this.cargando.set(true);
    this.error.set('');
    this.cierreService.listar(this.desde(), this.hasta()).subscribe({
      next: (datos) => {
        this.cierres.set(datos);
        this.cargando.set(false);
      },
      error: (err) => {
        this.error.set(mensajeConEstado(err));
        this.cargando.set(false);
      },
    });
  }

  textoDiferencia(diferencia: number): string {
    const valor = Number(diferencia);
    if (valor === 0) return 'Cuadra';
    return valor < 0 ? `Falta S/ ${(-valor).toFixed(2)}` : `Sobra S/ ${valor.toFixed(2)}`;
  }

  private haceDias(dias: number): string {
    const fecha = new Date();
    fecha.setDate(fecha.getDate() - dias);
    return fechaIso(fecha);
  }
}
