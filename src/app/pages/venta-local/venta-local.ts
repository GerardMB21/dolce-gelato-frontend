import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { CLAVE_CARRITO, CarritoService, ItemCarrito } from '../../services/carrito.service';
import { ProductoService } from '../../services/producto.service';
import { PedidoService } from '../../services/pedido.service';
import { ArmarProducto } from '../../components/armar-producto/armar-producto';
import { Producto } from '../../models/producto';
import { MetodoPago, Pedido, TipoComprobante } from '../../models/pedido';
import { Linea } from '../../models/categoria';
import { SolesPipe } from '../../shared/soles.pipe';
import { mensajeConEstado } from '../../shared/utilidades';

interface GrupoCarta {
  categoria: string;
  productos: Producto[];
}

// Venta en el mostrador (RN-18): atención registra lo que pide el cliente que está en el local y cobra al momento.
// Usa la misma ventana de armado que la web, pero con su propio carrito (no se mezcla con el de la web)
@Component({
  selector: 'app-venta-local',
  imports: [FormsModule, RouterLink, SolesPipe, ArmarProducto],
  providers: [CarritoService, { provide: CLAVE_CARRITO, useValue: 'dolce-gelato-venta-local' }],
  templateUrl: './venta-local.html',
  styleUrl: './venta-local.scss',
})
export class VentaLocal implements OnInit {
  protected carrito = inject(CarritoService);
  private productoService = inject(ProductoService);
  private pedidoService = inject(PedidoService);

  protected productos = signal<Producto[]>([]);
  protected linea = signal<Linea>('GELATO');
  protected productoArmando = signal<Producto | null>(null);
  protected cargando = signal(true);
  protected error = signal('');
  protected enviando = signal(false);
  protected ultimaVenta = signal<Pedido | null>(null);

  // Cobro
  protected metodo = signal<MetodoPago>('EFECTIVO');
  protected metodos: MetodoPago[] = ['EFECTIVO', 'YAPE', 'PLIN', 'TARJETA'];
  protected pagaCon = signal<number | null>(null);
  protected nombreCliente = signal('');
  protected comprobante = signal<TipoComprobante>('BOLETA');
  protected documento = signal('');
  protected razonSocial = signal('');

  protected grupos = computed<GrupoCarta[]>(() => {
    const mapa = new Map<string, Producto[]>();
    for (const p of this.productos()) {
      if (p.categoria.linea !== this.linea()) continue;
      const lista = mapa.get(p.categoria.nombre) ?? [];
      lista.push(p);
      mapa.set(p.categoria.nombre, lista);
    }
    return [...mapa.entries()].map(([categoria, productos]) => ({ categoria, productos }));
  });

  // Referencial: el backend calcula el total final con promociones (incluidas las "solo en tienda")
  protected vueltoEstimado = computed(() => {
    const paga = this.pagaCon();
    return this.metodo() === 'EFECTIVO' && paga ? paga - this.carrito.subtotal() : null;
  });

  ngOnInit(): void {
    this.productoService.carta().subscribe({
      next: (lista) => {
        this.productos.set(lista);
        this.cargando.set(false);
      },
      error: (err) => {
        this.error.set(mensajeConEstado(err));
        this.cargando.set(false);
      },
    });
  }

  protected detalleItem(item: ItemCarrito): string {
    const partes: string[] = [];
    if (item.sabores.length) partes.push(item.sabores.map((s) => s.nombre).join(', '));
    if (item.toppings.length) partes.push(item.toppings.map((t) => t.topping.nombre + (t.extra ? ' (extra)' : '')).join(', '));
    if (item.opciones.length) partes.push(item.opciones.map((o) => o.nombre).join(', '));
    return partes.join(' · ');
  }

  protected cambiarMetodo(metodo: MetodoPago): void {
    this.metodo.set(metodo);
    if (metodo !== 'EFECTIVO') this.pagaCon.set(null);
  }

  protected cobrar(): void {
    this.error.set('');
    if (this.carrito.items().length === 0) {
      this.error.set('Agrega al menos un producto.');
      return;
    }
    const esFactura = this.comprobante() === 'FACTURA';
    this.enviando.set(true);
    this.pedidoService.venderEnLocal({
      nombreCliente: this.nombreCliente().trim() || null,
      metodoPago: this.metodo(),
      pagaCon: this.metodo() === 'EFECTIVO' ? this.pagaCon() : null,
      tipoComprobante: this.comprobante(),
      documento: this.documento().trim() || null,
      razonSocial: esFactura ? this.razonSocial().trim() || null : null,
      items: this.carrito.paraEnviar(),
    }).subscribe({
      next: (venta) => {
        this.ultimaVenta.set(venta);
        this.carrito.vaciar();
        this.pagaCon.set(null);
        this.nombreCliente.set('');
        this.documento.set('');
        this.razonSocial.set('');
        this.comprobante.set('BOLETA');
        this.metodo.set('EFECTIVO');
        this.enviando.set(false);
      },
      error: (err) => {
        this.error.set(mensajeConEstado(err));
        this.enviando.set(false);
      },
    });
  }
}
