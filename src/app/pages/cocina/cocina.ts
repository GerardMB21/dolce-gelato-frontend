import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { PedidoService } from '../../services/pedido.service';
import { DetallePedido, Pedido } from '../../models/pedido';
import { AvisoSonoro } from '../../shared/aviso-sonoro';
import { horaCorta, horaDe, mensajeConEstado } from '../../shared/utilidades';

const ACTUALIZAR_CADA_MS = 15000;

// Pantalla de cocina (pensada para una tablet): solo lo que prepara el cocinero (línea Burger).
// Cuando termina, toca "Listo" y atención ya puede entregar o despachar el pedido (RN-15)
@Component({
  selector: 'app-cocina',
  templateUrl: './cocina.html',
  styleUrl: './cocina.scss',
})
export class Cocina implements OnInit {
  private pedidoService = inject(PedidoService);

  pedidos = signal<Pedido[]>([]);
  cargando = signal(false);
  error = signal('');
  actualizado = signal('');
  ocupado = signal<number | null>(null);

  readonly sonido = new AvisoSonoro('dolce-gelato-sonido-cocina');
  nuevos = signal<Set<number>>(new Set());
  private idsConocidos: Set<number> | null = null;
  private tituloOriginal = document.title;

  protected horaCorta = horaCorta;
  protected horaDe = horaDe;

  constructor() {
    const intervalo = setInterval(() => this.cargar(true), ACTUALIZAR_CADA_MS);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(intervalo);
      document.title = this.tituloOriginal;
      this.sonido.cerrar();
    });
  }

  ngOnInit(): void {
    this.cargar();
  }

  cargar(silencioso = false): void {
    if (!silencioso) this.cargando.set(true);
    this.pedidoService.listarCocina().subscribe({
      next: (datos) => {
        this.detectarNuevos(datos);
        this.pedidos.set(datos);
        this.error.set('');
        this.cargando.set(false);
        this.actualizado.set(new Date().toLocaleTimeString('es-PE'));
      },
      error: (err) => {
        this.error.set(mensajeConEstado(err));
        this.cargando.set(false);
      },
    });
  }

  // Solo lo que prepara la cocina; los helados del mismo pedido los sirve atención
  deCocina(pedido: Pedido): DetallePedido[] {
    return pedido.detalles.filter((d) => d.cocina);
  }

  otrosProductos(pedido: Pedido): number {
    return pedido.detalles.filter((d) => !d.cocina).reduce((suma, d) => suma + d.cantidad, 0);
  }

  destino(pedido: Pedido): string {
    if (pedido.canal === 'LOCAL') return 'Mostrador';
    return pedido.tipoEntrega === 'DELIVERY' ? 'Delivery' : 'Recojo';
  }

  listo(pedido: Pedido): void {
    this.ocupado.set(pedido.id);
    this.pedidoService.marcarCocinaLista(pedido.id).subscribe({
      next: () => {
        this.ocupado.set(null);
        this.quitarNuevo(pedido.id);
        this.cargar(true);
      },
      error: (err) => {
        this.error.set(mensajeConEstado(err));
        this.ocupado.set(null);
      },
    });
  }

  private detectarNuevos(datos: Pedido[]): void {
    const ids = new Set(datos.map((p) => p.id));
    if (this.idsConocidos) {
      const llegaron = datos.filter((p) => !this.idsConocidos!.has(p.id));
      if (llegaron.length > 0) {
        this.nuevos.update((actual) => new Set([...actual, ...llegaron.map((p) => p.id)]));
        document.title = `(${this.nuevos().size}) Por preparar · Cocina`;
        this.sonido.sonar();
      }
    }
    this.idsConocidos = ids;
  }

  private quitarNuevo(id: number): void {
    const quedan = new Set(this.nuevos());
    quedan.delete(id);
    this.nuevos.set(quedan);
    if (quedan.size === 0) document.title = this.tituloOriginal;
  }
}
