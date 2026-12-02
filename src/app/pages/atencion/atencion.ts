import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PedidoService } from '../../services/pedido.service';
import { HistorialEstadoService } from '../../services/historial-estado.service';
import { EstadoPedido, HistorialEstado, MetodoPago, Pedido } from '../../models/pedido';
import { SolesPipe } from '../../shared/soles.pipe';
import { AvisoSonoro } from '../../shared/aviso-sonoro';
import { NOMBRE_ESTADO, horaCorta, horaDe, mensajeConEstado } from '../../shared/utilidades';

const ACTUALIZAR_CADA_MS = 15000;

interface Columna {
  estado: EstadoPedido;
  pedidos: Pedido[];
}

// Panel de atención (mostrador): cola de pedidos en curso y avisos (RF-07, RF-11, RF-16).
// Lo usa la cuenta de atención de cada turno. Las hamburguesas las confirma la cocina desde su pantalla
// y el delivery lo marca el repartidor desde la suya. El pago no tiene botón suelto: va dentro de entregar
@Component({
  selector: 'app-atencion',
  imports: [SolesPipe, RouterLink],
  templateUrl: './atencion.html',
  styleUrl: './atencion.scss',
})
export class Atencion implements OnInit {
  private pedidoService = inject(PedidoService);
  private historialService = inject(HistorialEstadoService);

  pedidos = signal<Pedido[]>([]);
  // Efectivo que el repartidor cobró y todavía no entrega en caja
  porRecibir = signal<Pedido[]>([]);
  totalPorRecibir = computed(() => this.porRecibir().reduce((suma, p) => suma + Number(p.total), 0));
  cargando = signal(false);
  error = signal('');
  aviso = signal(''); // ej. el vuelto que hay que entregar
  actualizado = signal('');
  ocupado = signal<number | null>(null); // id del pedido que se está actualizando

  // Línea de tiempo abierta (un pedido a la vez)
  historialAbierto = signal<number | null>(null);
  historial = signal<HistorialEstado[]>([]);

  // Aviso de pedidos web nuevos: sonido + mensaje + tarjeta resaltada
  readonly sonido = new AvisoSonoro('dolce-gelato-sonido-atencion');
  nuevos = signal<Set<number>>(new Set());
  avisoNuevos = signal('');
  private idsConocidos: Set<number> | null = null; // null = aún no se cargó la primera vez
  private tituloOriginal = document.title;

  protected nombreEstado = NOMBRE_ESTADO;
  protected horaCorta = horaCorta;
  protected horaDe = horaDe;
  protected metodos: MetodoPago[] = ['EFECTIVO', 'YAPE', 'PLIN', 'TARJETA'];
  protected nombreMetodo: Record<MetodoPago, string> = { EFECTIVO: 'Efectivo', YAPE: 'Yape', PLIN: 'Plin', TARJETA: 'Tarjeta' };
  // Respaldo: si el repartidor no tiene celular a la mano, atención marca por él (queda registrado)
  respaldoAbierto = signal<number | null>(null);

  columnas = computed<Columna[]>(() =>
    (['RECIBIDO', 'EN_PREPARACION', 'LISTO', 'EN_CAMINO'] as EstadoPedido[]).map((estado) => ({
      estado,
      pedidos: this.pedidos().filter((p) => p.estado === estado),
    })),
  );

  constructor() {
    // Refresco periódico en lugar de WebSockets
    const intervalo = setInterval(() => this.cargarPedidos(true), ACTUALIZAR_CADA_MS);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(intervalo);
      document.title = this.tituloOriginal;
      this.sonido.cerrar();
    });
  }

  ngOnInit(): void {
    this.cargarPedidos();
  }

  cargarPedidos(silencioso = false): void {
    if (!silencioso) this.cargando.set(true);
    this.pedidoService.listar().subscribe({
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
    this.pedidoService.listarPorRendir().subscribe({
      next: (lista) => this.porRecibir.set(lista),
      error: () => this.porRecibir.set([]),
    });
  }

  // ===== Aviso de pedidos nuevos =====

  // Compara con los pedidos que ya se conocían. La primera carga no avisa (son los que ya estaban)
  private detectarNuevos(datos: Pedido[]): void {
    const ids = new Set(datos.map((p) => p.id));
    if (this.idsConocidos) {
      const llegaron = datos.filter((p) => p.estado === 'RECIBIDO' && !this.idsConocidos!.has(p.id));
      if (llegaron.length > 0) {
        this.nuevos.update((actual) => new Set([...actual, ...llegaron.map((p) => p.id)]));
        const codigos = llegaron.map((p) => p.codigoSeguimiento).join(', ');
        this.avisoNuevos.set(llegaron.length === 1 ? `Llegó un pedido web: ${codigos}` : `Llegaron ${llegaron.length} pedidos web: ${codigos}`);
        document.title = `(${this.nuevos().size}) Nuevo pedido · Atención`;
        this.sonido.sonar();
      }
    }
    this.idsConocidos = ids;
  }

  marcarVisto(): void {
    this.nuevos.set(new Set());
    this.avisoNuevos.set('');
    document.title = this.tituloOriginal;
  }

  // ===== Textos =====

  textoComprobante(pedido: Pedido): string {
    if (pedido.tipoComprobante === 'FACTURA') {
      return `Factura · RUC ${pedido.documento} · ${pedido.razonSocial}`;
    }
    return pedido.documento ? `Boleta · DNI ${pedido.documento}` : 'Boleta';
  }

  // Estado del pago en palabras: siempre se sabe quién tiene el dinero
  textoPago(pedido: Pedido): string {
    if (pedido.pagoEnLinea) return 'Pagado con Yape';
    if (pedido.porRendir) return 'Cobrado por el repartidor · falta recibir';
    if (pedido.pagado) {
      return `Pagado con ${this.nombreMetodo[pedido.metodoPago!]}` + (pedido.cobradoPorNombre ? ` · ${pedido.cobradoPorNombre}` : '');
    }
    return pedido.tipoEntrega === 'DELIVERY' ? 'Efectivo contra entrega' : 'Paga al recoger';
  }

  // Recojo sin pagar: el botón de entregar pide cómo pagó ("Cobrar y entregar")
  cobraAlEntregar(pedido: Pedido): boolean {
    return pedido.tipoEntrega === 'RECOJO' && !pedido.pagado && pedido.estadosSiguientes.includes('ENTREGADO');
  }

  // Delivery listo o en camino: lo marca el repartidor; atención solo tiene el respaldo
  esDeReparto(pedido: Pedido): boolean {
    return pedido.tipoEntrega === 'DELIVERY' && (pedido.estado === 'LISTO' || pedido.estado === 'EN_CAMINO');
  }

  // Botones para avanzar (sin "Cancelar", que va aparte)
  avances(pedido: Pedido): EstadoPedido[] {
    if (this.cobraAlEntregar(pedido) || this.esDeReparto(pedido)) return [];
    return pedido.estadosSiguientes.filter((e) => e !== 'CANCELADO');
  }

  puedeCancelar(pedido: Pedido): boolean {
    return pedido.estadosSiguientes.includes('CANCELADO');
  }

  // RN-15: con hamburguesas, el pedido espera a la cocina antes de pasar a listo
  esperaCocina(pedido: Pedido): boolean {
    return pedido.estado === 'EN_PREPARACION' && pedido.llevaCocina && !pedido.cocinaLista;
  }

  textoBoton(estado: EstadoPedido): string {
    switch (estado) {
      case 'EN_PREPARACION': return 'Aceptar y preparar';
      case 'LISTO': return 'Marcar como listo';
      case 'EN_CAMINO': return 'Salió con el repartidor';
      case 'ENTREGADO': return 'Entregar';
      default: return NOMBRE_ESTADO[estado];
    }
  }

  // ===== Acciones =====

  avanzar(pedido: Pedido, estado: EstadoPedido): void {
    this.quitarNuevo(pedido.id);
    this.ejecutar(pedido, this.pedidoService.cambiarEstado(pedido.id, estado));
  }

  cancelar(pedido: Pedido): void {
    const motivo = prompt(`¿Por qué se cancela el pedido ${pedido.codigoSeguimiento}?`);
    if (motivo === null) return;
    if (!motivo.trim()) {
      this.error.set('Para cancelar un pedido escribe el motivo.');
      return;
    }
    this.ejecutar(pedido, this.pedidoService.cambiarEstado(pedido.id, 'CANCELADO', motivo.trim()));
  }

  // Recojo: cobra y entrega en un solo paso. En efectivo se anota con cuánto pagó (vacío = exacto)
  cobrarYEntregar(pedido: Pedido, metodo: MetodoPago): void {
    let pagaCon: number | null = null;
    if (metodo === 'EFECTIVO') {
      const texto = prompt(`Total S/ ${Number(pedido.total).toFixed(2)}. ¿Con cuánto pagó? (vacío si pagó exacto)`);
      if (texto === null) return;
      if (texto.trim()) {
        pagaCon = Number(texto.replace(',', '.'));
        if (!Number.isFinite(pagaCon) || pagaCon < pedido.total) {
          this.error.set('El monto con el que paga debe ser un número igual o mayor al total.');
          return;
        }
      }
    }
    this.ejecutar(pedido, this.pedidoService.entregar(pedido.id, metodo, pagaCon), () => {
      if (pagaCon && pagaCon > pedido.total) {
        this.aviso.set(`${pedido.codigoSeguimiento}: entrega S/ ${(pagaCon - pedido.total).toFixed(2)} de vuelto.`);
      }
    });
  }

  // Ya pagado (Yape desde la web): solo se entrega
  entregar(pedido: Pedido): void {
    this.ejecutar(pedido, this.pedidoService.entregar(pedido.id));
  }

  // "Recibí S/ X": el efectivo del repartidor entra a la caja de este turno
  recibir(pedido: Pedido): void {
    this.ejecutar(pedido, this.pedidoService.recibirEfectivo(pedido.id));
  }

  recibirTodo(): void {
    const lista = this.porRecibir();
    if (!lista.length) return;
    if (!confirm(`¿Recibiste S/ ${this.totalPorRecibir().toFixed(2)} del repartidor (${lista.length} pedidos)?`)) return;
    lista.forEach((p) => this.recibir(p));
  }

  // ===== Respaldo del repartidor =====

  alternarRespaldo(pedido: Pedido): void {
    this.respaldoAbierto.set(this.respaldoAbierto() === pedido.id ? null : pedido.id);
  }

  salioRespaldo(pedido: Pedido): void {
    this.ejecutar(pedido, this.pedidoService.salir(pedido.id));
  }

  entregadoRespaldo(pedido: Pedido): void {
    const cobro = pedido.pagado ? '' : ` ¿El repartidor cobró S/ ${Number(pedido.total).toFixed(2)} en efectivo?`;
    if (!confirm(`Marcar ${pedido.codigoSeguimiento} como entregado.${cobro}`)) return;
    this.ejecutar(pedido, this.pedidoService.entregar(pedido.id));
  }

  noEntregadoRespaldo(pedido: Pedido): void {
    const motivo = prompt(`¿Por qué no se pudo entregar ${pedido.codigoSeguimiento}? (cliente ausente, dirección errada…)`);
    if (motivo === null) return;
    if (!motivo.trim()) {
      this.error.set('Escribe el motivo.');
      return;
    }
    this.ejecutar(pedido, this.pedidoService.noEntregado(pedido.id, motivo.trim()));
  }

  verHistorial(pedido: Pedido): void {
    if (this.historialAbierto() === pedido.id) {
      this.historialAbierto.set(null);
      return;
    }
    this.historialAbierto.set(pedido.id);
    this.historial.set([]);
    this.historialService.porPedido(pedido.id).subscribe({
      next: (eventos) => this.historial.set(eventos),
      error: (err) => this.error.set(mensajeConEstado(err)),
    });
  }

  // RF-16: aviso al cliente por WhatsApp con mensaje prellenado
  enlaceAviso(pedido: Pedido): string {
    const texto = pedido.estado === 'EN_CAMINO'
      ? `Hola ${pedido.nombreCliente}, tu pedido ${pedido.codigoSeguimiento} de Dolce Gelato ya va en camino.`
      : `Hola ${pedido.nombreCliente}, tu pedido ${pedido.codigoSeguimiento} de Dolce Gelato está listo para recoger.`;
    return `https://wa.me/51${pedido.telefono}?text=${encodeURIComponent(texto)}`;
  }

  private quitarNuevo(id: number): void {
    if (!this.nuevos().has(id)) return;
    const quedan = new Set(this.nuevos());
    quedan.delete(id);
    this.nuevos.set(quedan);
    if (quedan.size === 0) this.marcarVisto();
  }

  private ejecutar(pedido: Pedido, peticion: ReturnType<PedidoService['cambiarEstado']>, alTerminar?: () => void): void {
    this.ocupado.set(pedido.id);
    this.aviso.set('');
    peticion.subscribe({
      next: () => {
        this.ocupado.set(null);
        this.respaldoAbierto.set(null);
        alTerminar?.();
        this.cargarPedidos(true);
        if (this.historialAbierto() === pedido.id) {
          this.historialAbierto.set(null);
        }
      },
      error: (err) => {
        this.error.set(mensajeConEstado(err));
        this.ocupado.set(null);
      },
    });
  }
}
