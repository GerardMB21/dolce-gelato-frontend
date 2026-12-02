import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { CarritoService, ItemCarrito } from '../../services/carrito.service';
import { ZonaEntregaService } from '../../services/zona-entrega.service';
import { PedidoService } from '../../services/pedido.service';
import { AuthService } from '../../services/auth.service';
import { SaborService } from '../../services/sabor.service';
import { ToppingService } from '../../services/topping.service';
import { OpcionService } from '../../services/opcion.service';
import { NEGOCIO } from '../../shared/config';
import { PedidoRequest, TipoComprobante, TipoEntrega } from '../../models/pedido';
import { ZonaEntrega } from '../../models/zona-entrega';
import { SolesPipe } from '../../shared/soles.pipe';
import { MONTO_BOLETA_CON_DNI, aMinutos, horaCorta, mensajeDeError, minutosAhora } from '../../shared/utilidades';

@Component({
  selector: 'app-pedido',
  imports: [RouterLink, ReactiveFormsModule, SolesPipe],
  templateUrl: './pedido.html',
  styleUrl: './pedido.scss',
})
export class Pedido implements OnInit {
  protected carrito = inject(CarritoService);
  private fb = inject(FormBuilder);
  private zonaService = inject(ZonaEntregaService);
  private pedidoService = inject(PedidoService);
  private router = inject(Router);
  protected auth = inject(AuthService);
  private saborService = inject(SaborService);
  private toppingService = inject(ToppingService);
  private opcionService = inject(OpcionService);

  // RF-08: lo que se agotó mientras el cliente armaba su pedido (ids de sabores, toppings y opciones agotados)
  private saboresAgotados = signal<Set<number>>(new Set());
  private toppingsAgotados = signal<Set<number>>(new Set());
  private opcionesAgotadas = signal<Set<number>>(new Set());

  protected negocio = NEGOCIO;

  // Formulario reactivo con los datos del cliente
  form = this.fb.nonNullable.group({
    nombre: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(80)]],
    telefono: ['', [Validators.required, Validators.pattern(/^9\d{8}$/)]],
    zonaId: [0],
    direccion: ['', Validators.maxLength(150)],
    referencia: ['', Validators.maxLength(150)],
    hora: [''],
    documento: [''], // DNI (boleta) o RUC (factura)
    razonSocial: ['', Validators.maxLength(120)],
    pagaCon: [null as number | null], // delivery en efectivo: con cuánto paga (para el vuelto)
    celularYape: [''], // Yape: celular asociado a su Yape
    codigoYape: [''], // Yape: código de aprobación de 6 dígitos (vence en 2 minutos)
  });
  private valores = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });

  // Opciones con botones (fuera del formulario)
  protected tipoEntrega = signal<TipoEntrega>('RECOJO');
  protected programar = signal(false);
  protected comprobante = signal<TipoComprobante>('BOLETA');
  protected readonly montoBoletaConDni = MONTO_BOLETA_CON_DNI;

  // Pago (RN-11): Yape ahora desde la web, o al recibir (recojo: en caja; delivery: efectivo al repartidor)
  protected pagaConYape = signal(false);
  // Modo prueba: la pasarela Yape está simulada en el backend; este código aprueba el pago
  protected readonly codigoPrueba = '123456';
  // El repartidor sale con el vuelto exacto, hasta este monto
  protected readonly vueltoMaximo = 100;

  protected zonas = signal<ZonaEntrega[]>([]);
  protected intentoEnviar = signal(false);
  protected enviando = signal(false);
  protected errorServidor = signal('');

  protected esDelivery = computed(() => this.tipoEntrega() === 'DELIVERY');
  protected zona = computed(() => this.zonas().find((z) => z.id === Number(this.valores().zonaId)) ?? null);
  protected envio = computed(() => (this.esDelivery() ? (this.zona()?.costoEnvio ?? 0) : 0));
  protected totalEstimado = computed(() => this.carrito.subtotal() + this.envio());
  // Cuánto falta para el pedido mínimo de delivery de la zona (0 si ya llega)
  protected faltaParaMinimo = computed(() => {
    const zona = this.zona();
    if (!this.esDelivery() || !zona) return 0;
    return Math.max(0, Number(zona.pedidoMinimo) - this.carrito.subtotal());
  });
  protected esFactura = computed(() => this.comprobante() === 'FACTURA');
  // SUNAT: desde S/ 700 la boleta lleva DNI. Se usa el total sin descuento; el backend valida con el total final
  protected dniObligatorio = computed(() => !this.esFactura() && this.totalEstimado() >= MONTO_BOLETA_CON_DNI);

  // Aviso antes de confirmar: qué tiene agotado cada producto del carrito
  protected agotadosEnCarrito = computed(() => {
    const avisos: { clave: string; texto: string }[] = [];
    for (const item of this.carrito.items()) {
      const nombres = [
        ...item.sabores.filter((s) => this.saboresAgotados().has(s.id!)).map((s) => s.nombre),
        ...item.toppings.filter((t) => this.toppingsAgotados().has(t.topping.id!)).map((t) => t.topping.nombre),
        ...item.opciones.filter((o) => this.opcionesAgotadas().has(o.id)).map((o) => o.nombre),
      ];
      if (nombres.length) {
        avisos.push({ clave: item.clave, texto: `${item.producto.nombre}: se agotó ${nombres.join(', ')}` });
      }
    }
    return avisos;
  });

  protected agotadoDe(clave: string): string | null {
    return this.agotadosEnCarrito().find((a) => a.clave === clave)?.texto ?? null;
  }

  // RN-07: productos que no se pueden enviar por delivery
  protected noAptos = computed(() =>
    this.esDelivery() ? this.carrito.items().filter((i) => !i.producto.aptoDelivery) : [],
  );

  // Si hay productos que abren más tarde (ej. burgers), la hora mínima es la de apertura
  protected horaMinima = computed(() => {
    const ahora = minutosAhora();
    let minima: string | null = null;
    for (const item of this.carrito.items()) {
      const inicio = item.producto.horaInicio;
      if (ahora < aMinutos(inicio) && (!minima || aMinutos(inicio) > aMinutos(minima))) {
        minima = horaCorta(inicio);
      }
    }
    return minima;
  });
  protected debeProgramar = computed(() => this.horaMinima() !== null);
  protected usaHora = computed(() => this.programar() || this.debeProgramar());

  // Validaciones que dependen de varias cosas a la vez (el backend vuelve a validar todo)
  protected errores = computed(() => {
    const v = this.valores();
    const lista: string[] = [];
    if (this.agotadosEnCarrito().length) {
      lista.push('Algo de tu pedido se agotó: quita ese producto y vuelve a armarlo desde la carta.');
    }
    if (!v.nombre || v.nombre.trim().length < 2) lista.push('Escribe tu nombre.');
    if (!/^9\d{8}$/.test(v.telefono ?? '')) lista.push('El celular debe tener 9 dígitos y empezar con 9.');
    if (this.esDelivery()) {
      if (!this.zona()) lista.push('Elige tu zona de delivery.');
      if (!v.direccion?.trim()) lista.push('Escribe la dirección de entrega.');
      if (!v.referencia?.trim()) lista.push('Escribe una referencia para encontrar tu casa.');
      if (this.noAptos().length > 0) lista.push('Quita los productos que son solo para recoger, o elige recojo en tienda.');
      const zona = this.zona();
      if (zona && this.carrito.subtotal() < zona.pedidoMinimo) {
        lista.push(`El pedido mínimo para delivery a ${zona.nombre} es S/ ${Number(zona.pedidoMinimo).toFixed(2)}.`);
      }
    }
    const documento = (v.documento ?? '').trim();
    if (this.esFactura()) {
      if (!/^(10|15|17|20)\d{9}$/.test(documento)) lista.push('El RUC debe tener 11 dígitos y empezar con 10, 15, 17 o 20.');
      if (!v.razonSocial?.trim()) lista.push('Escribe la razón social para la factura.');
    } else if (documento && !/^\d{8}$/.test(documento)) {
      lista.push('El DNI debe tener 8 dígitos.');
    } else if (!documento && this.dniObligatorio()) {
      lista.push(`Para boletas desde S/ ${MONTO_BOLETA_CON_DNI} escribe tu DNI.`);
    }
    if (this.pagaConYape()) {
      if (!/^9\d{8}$/.test((v.celularYape ?? '').trim())) lista.push('Escribe el celular de tu Yape (9 dígitos).');
      if (!/^\d{6}$/.test((v.codigoYape ?? '').trim())) lista.push('Escribe el código de aprobación de Yape (6 dígitos).');
      if (this.totalEstimado() > 500) lista.push('Yape permite hasta S/ 500 por compra en internet. Elige pagar al recibir.');
    }
    const pagaCon = v.pagaCon;
    if (this.esDelivery() && !this.pagaConYape() && pagaCon !== null && pagaCon !== undefined
        && String(pagaCon) !== '' && Number(pagaCon) < this.totalEstimado()) {
      lista.push('El monto con el que pagas es menor que el total.');
    } else if (this.esDelivery() && !this.pagaConYape() && pagaCon !== null && pagaCon !== undefined
        && String(pagaCon) !== '' && Number(pagaCon) - this.totalEstimado() > this.vueltoMaximo) {
      lista.push(`El repartidor lleva como máximo S/ ${this.vueltoMaximo} de vuelto. Indica un monto menor o paga con Yape.`);
    }
    if (this.usaHora()) {
      const hora = v.hora ?? '';
      if (!hora) {
        lista.push('Elige la hora a la que quieres tu pedido.');
      } else if (this.horaMinima() && aMinutos(hora) < aMinutos(this.horaMinima()!)) {
        lista.push(`Algunos productos están disponibles desde las ${this.horaMinima()}. Elige esa hora o una más tarde.`);
      } else if (aMinutos(hora) <= minutosAhora()) {
        lista.push('La hora elegida ya pasó.');
      }
    }
    return lista;
  });

  ngOnInit(): void {
    // Cliente con cuenta: sus datos se llenan solos (su usuario es su celular)
    const sesion = this.auth.sesion();
    if (sesion && this.auth.esCliente()) {
      this.form.patchValue({ nombre: sesion.nombre, telefono: sesion.username });
    }
    this.zonaService.listar(true).subscribe({ next: (z) => this.zonas.set(z), error: () => this.zonas.set([]) });
    this.revisarAgotados();
    if (this.debeProgramar()) {
      this.programar.set(true);
      this.form.controls.hora.setValue(this.horaMinima()!);
    }
  }

  // Si algo se agotó desde que se agregó al carrito, se avisa antes de confirmar (el backend también lo rechaza)
  protected revisarAgotados(): void {
    this.saborService.listar().subscribe({
      next: (lista) => this.saboresAgotados.set(new Set(lista.filter((s) => !s.disponible).map((s) => s.id!))),
      error: () => undefined,
    });
    this.toppingService.listar().subscribe({
      next: (lista) => this.toppingsAgotados.set(new Set(lista.filter((t) => !t.disponible).map((t) => t.id!))),
      error: () => undefined,
    });
    this.opcionService.listarTodas().subscribe({
      next: (lista) => this.opcionesAgotadas.set(new Set(lista.filter((o) => !o.disponible).map((o) => o.id))),
      error: () => undefined,
    });
  }

  protected invalido(campo: 'nombre' | 'telefono'): boolean {
    const control = this.form.controls[campo];
    return control.invalid && (control.touched || this.intentoEnviar());
  }

  // Al cambiar de boleta a factura (o al revés) se limpia el documento: DNI y RUC no son intercambiables
  protected cambiarComprobante(tipo: TipoComprobante): void {
    if (tipo !== this.comprobante()) {
      this.comprobante.set(tipo);
      this.form.controls.documento.setValue('');
    }
  }

  // Yape: el celular de Yape suele ser el mismo del pedido, se propone para no escribirlo dos veces
  protected elegirYape(yape: boolean): void {
    this.pagaConYape.set(yape);
    if (yape) {
      this.form.controls.pagaCon.setValue(null);
      if (!this.form.controls.celularYape.value) {
        this.form.controls.celularYape.setValue(this.form.controls.telefono.value);
      }
    } else {
      this.form.controls.codigoYape.setValue('');
    }
  }

  protected elegirEntrega(tipo: TipoEntrega): void {
    this.tipoEntrega.set(tipo);
    if (tipo === 'RECOJO') this.form.controls.pagaCon.setValue(null);
  }

  protected detalleItem(item: ItemCarrito): string {
    const partes: string[] = [];
    if (item.sabores.length) partes.push(item.sabores.map((s) => s.nombre).join(', '));
    if (item.toppings.length) {
      partes.push(item.toppings.map((t) => t.topping.nombre + (t.extra ? ' (extra)' : '')).join(', '));
    }
    if (item.opciones.length) partes.push(item.opciones.map((o) => o.nombre).join(', '));
    return partes.join(' · ');
  }

  guardar(): void {
    this.intentoEnviar.set(true);
    this.form.markAllAsTouched();
    this.errorServidor.set('');
    if (this.errores().length > 0 || this.carrito.items().length === 0) {
      return;
    }

    const v = this.form.getRawValue();
    const yape = this.pagaConYape();
    const efectivoDelivery = this.esDelivery() && !yape;
    const pedido: PedidoRequest = {
      nombreCliente: v.nombre.trim(),
      telefono: v.telefono.trim(),
      tipoEntrega: this.tipoEntrega(),
      direccion: this.esDelivery() ? v.direccion.trim() : null,
      referencia: this.esDelivery() ? v.referencia.trim() : null,
      zonaId: this.esDelivery() ? Number(v.zonaId) : null,
      horaSolicitada: this.usaHora() ? v.hora : null,
      tipoComprobante: this.comprobante(),
      documento: v.documento.trim() || null,
      razonSocial: this.esFactura() ? v.razonSocial.trim() : null,
      // Recojo sin Yape: no se envía método, se paga en caja al recoger
      metodoPago: yape ? 'YAPE' : efectivoDelivery ? 'EFECTIVO' : null,
      pagaCon: efectivoDelivery && v.pagaCon !== null && String(v.pagaCon) !== '' ? Number(v.pagaCon) : null,
      celularYape: yape ? v.celularYape.trim() : null,
      codigoAprobacion: yape ? v.codigoYape.trim() : null,
      items: this.carrito.paraEnviar(),
    };
    this.enviar(pedido);
  }

  // Con Yape, el backend cobra el total que él calcula (con la promoción) en el mismo momento.
  // Si la pasarela rechaza el código, el pedido no se crea y se muestra el motivo
  private enviar(pedido: PedidoRequest): void {
    this.enviando.set(true);
    this.pedidoService.registrar(pedido).subscribe({
      next: (creado) => {
        this.carrito.vaciar();
        this.router.navigate(['/pedido', creado.codigoSeguimiento]);
      },
      error: (err) => {
        this.errorServidor.set(mensajeDeError(err));
        this.enviando.set(false);
        this.revisarAgotados();
        // Un código de Yape no sirve dos veces: se pide uno nuevo
        if (this.pagaConYape()) this.form.controls.codigoYape.setValue('');
      },
    });
  }
}
