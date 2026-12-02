import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { PedidoService } from '../../services/pedido.service';
import { Pedido } from '../../models/pedido';
import { SolesPipe } from '../../shared/soles.pipe';
import { AvisoSonoro } from '../../shared/aviso-sonoro';
import { horaCorta, horaDe, mensajeConEstado } from '../../shared/utilidades';

const ACTUALIZAR_CADA_MS = 15000;

// Panel de reparto (pensado para el celular del motorizado). Responde "¿quién marca la entrega?":
// el que está en la puerta del cliente. Tres botones: Salí, Entregado y No se pudo entregar.
// El repartidor no cuadra caja: el efectivo que cobra lo entrega en el local y atención pulsa "Recibí"
@Component({
  selector: 'app-reparto',
  imports: [SolesPipe, NgTemplateOutlet],
  templateUrl: './reparto.html',
  styleUrl: './reparto.scss',
})
export class Reparto implements OnInit {
  private pedidoService = inject(PedidoService);

  pedidos = signal<Pedido[]>([]);
  porEntregarEnCaja = signal<Pedido[]>([]); // efectivo que lleva encima
  cargando = signal(false);
  error = signal('');
  actualizado = signal('');
  ocupado = signal<number | null>(null);

  readonly sonido = new AvisoSonoro('dolce-gelato-sonido-reparto');
  private listosConocidos: Set<number> | null = null;

  protected horaCorta = horaCorta;
  protected horaDe = horaDe;

  listos = computed(() => this.pedidos().filter((p) => p.estado === 'LISTO'));
  enCamino = computed(() => this.pedidos().filter((p) => p.estado === 'EN_CAMINO'));
  preparandose = computed(() => this.pedidos().filter((p) => p.estado === 'RECIBIDO' || p.estado === 'EN_PREPARACION'));
  // Sencillo que debe pedir en caja antes de salir (suma de los vueltos de lo que está listo)
  vueltoALlevar = computed(() =>
    this.listos().filter((p) => !p.pagado && p.vuelto).reduce((suma, p) => suma + Number(p.vuelto), 0),
  );
  efectivoEncima = computed(() => this.porEntregarEnCaja().reduce((suma, p) => suma + Number(p.total), 0));

  constructor() {
    const intervalo = setInterval(() => this.cargar(true), ACTUALIZAR_CADA_MS);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(intervalo);
      this.sonido.cerrar();
    });
  }

  ngOnInit(): void {
    this.cargar();
  }

  cargar(silencioso = false): void {
    if (!silencioso) this.cargando.set(true);
    this.pedidoService.listarReparto().subscribe({
      next: (datos) => {
        this.avisarListos(datos);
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
    this.pedidoService.listarPorRendir().subscribe({
      next: (lista) => this.porEntregarEnCaja.set(lista),
      error: () => this.porEntregarEnCaja.set([]),
    });
  }

  // ===== Textos =====

  cobro(pedido: Pedido): string {
    if (pedido.pagado) return 'YA PAGADO con Yape: no cobrar';
    return `COBRAR ${this.soles(pedido.total)} en efectivo`;
  }

  direccion(pedido: Pedido): string {
    return `${pedido.direccion}, ${pedido.zona?.nombre ?? ''}`;
  }

  enlaceMapa(pedido: Pedido): string {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(this.direccion(pedido) + ', Lima')}`;
  }

  enlaceLlamar(pedido: Pedido): string {
    return `tel:+51${pedido.telefono}`;
  }

  enlaceWhatsapp(pedido: Pedido): string {
    const texto = `Hola ${pedido.nombreCliente}, soy el repartidor de Dolce Gelato. Estoy llegando con tu pedido ${pedido.codigoSeguimiento}.`;
    return `https://wa.me/51${pedido.telefono}?text=${encodeURIComponent(texto)}`;
  }

  // ===== Acciones =====

  salir(pedido: Pedido): void {
    this.ejecutar(pedido, this.pedidoService.salir(pedido.id));
  }

  entregado(pedido: Pedido): void {
    if (!pedido.pagado) {
      const vuelto = pedido.vuelto ? ` y diste ${this.soles(pedido.vuelto)} de vuelto` : '';
      if (!confirm(`¿Cobraste ${this.soles(pedido.total)} en efectivo${vuelto}?`)) return;
    }
    this.ejecutar(pedido, this.pedidoService.entregar(pedido.id));
  }

  noEntregado(pedido: Pedido): void {
    const motivo = prompt('¿Por qué no se pudo entregar? (cliente no contesta, dirección errada…)');
    if (motivo === null) return;
    if (!motivo.trim()) {
      this.error.set('Escribe el motivo.');
      return;
    }
    this.ejecutar(pedido, this.pedidoService.noEntregado(pedido.id, motivo.trim()));
  }

  private soles(monto: number | null): string {
    return `S/ ${Number(monto ?? 0).toFixed(2)}`;
  }

  // Suena cuando hay un pedido nuevo listo para salir
  private avisarListos(datos: Pedido[]): void {
    const listos = new Set(datos.filter((p) => p.estado === 'LISTO').map((p) => p.id));
    if (this.listosConocidos && [...listos].some((id) => !this.listosConocidos!.has(id))) {
      this.sonido.sonar();
    }
    this.listosConocidos = listos;
  }

  private ejecutar(pedido: Pedido, peticion: ReturnType<PedidoService['salir']>): void {
    this.ocupado.set(pedido.id);
    peticion.subscribe({
      next: () => {
        this.ocupado.set(null);
        this.cargar(true);
      },
      error: (err) => {
        this.error.set(mensajeConEstado(err));
        this.ocupado.set(null);
      },
    });
  }
}
