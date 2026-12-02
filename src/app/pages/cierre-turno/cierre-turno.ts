import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { CierreTurnoService } from '../../services/cierre-turno.service';
import { CierreTurno, ResumenTurno } from '../../models/pedido';
import { SolesPipe } from '../../shared/soles.pipe';
import { fechaDe, horaDe, mensajeConEstado } from '../../shared/utilidades';

// Cierre de turno (RN-17): al cambiar de turno, atención cuenta la caja y la compara con lo que registró el sistema
@Component({
  selector: 'app-cierre-turno',
  imports: [FormsModule, RouterLink, SolesPipe],
  templateUrl: './cierre-turno.html',
  styleUrl: './cierre-turno.scss',
})
export class CierreTurnoPagina implements OnInit {
  private cierreService = inject(CierreTurnoService);

  protected resumen = signal<ResumenTurno | null>(null);
  protected cierre = signal<CierreTurno | null>(null);
  protected cargando = signal(true);
  protected enviando = signal(false);
  protected error = signal('');

  protected efectivo = signal<number | null>(null);
  protected yapePlin = signal<number | null>(null);
  protected tarjeta = signal<number | null>(null);
  protected observacion = signal('');

  protected horaDe = horaDe;
  protected fechaDe = fechaDe;

  // Diferencia en vivo mientras escriben (positivo = sobra, negativo = falta)
  protected diferencia = computed(() => {
    const r = this.resumen();
    if (!r) return 0;
    const contado = (this.efectivo() ?? 0) + (this.yapePlin() ?? 0) + (this.tarjeta() ?? 0);
    return contado - r.totalEsperado;
  });

  protected completo = computed(() => this.efectivo() !== null && this.yapePlin() !== null && this.tarjeta() !== null);

  ngOnInit(): void {
    this.cargar();
  }

  protected cargar(): void {
    this.cargando.set(true);
    this.cierreService.resumen().subscribe({
      next: (r) => {
        this.resumen.set(r);
        this.cargando.set(false);
      },
      error: (err) => {
        this.error.set(mensajeConEstado(err));
        this.cargando.set(false);
      },
    });
  }

  protected cerrar(): void {
    if (!this.completo()) {
      this.error.set('Escribe lo contado en efectivo, Yape/Plin y tarjeta (0 si no hubo).');
      return;
    }
    if (Math.abs(this.diferencia()) >= 0.01 && !this.observacion().trim()
        && !confirm('La caja no cuadra y no escribiste una observación. ¿Cerrar igual?')) {
      return;
    }
    this.enviando.set(true);
    this.error.set('');
    this.cierreService.cerrar({
      contadoEfectivo: this.efectivo()!,
      contadoYapePlin: this.yapePlin()!,
      contadoTarjeta: this.tarjeta()!,
      observacion: this.observacion().trim() || null,
    }).subscribe({
      next: (c) => {
        this.cierre.set(c);
        this.enviando.set(false);
      },
      error: (err) => {
        this.error.set(mensajeConEstado(err));
        this.enviando.set(false);
      },
    });
  }
}
