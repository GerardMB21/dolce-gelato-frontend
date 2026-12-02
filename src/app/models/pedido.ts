import { Promocion } from './promocion';
import { ZonaEntrega } from './zona-entrega';

export type TipoEntrega = 'RECOJO' | 'DELIVERY';
export type TipoComprobante = 'BOLETA' | 'FACTURA';
export type MetodoPago = 'EFECTIVO' | 'YAPE' | 'PLIN' | 'TARJETA';
export type EstadoPedido = 'RECIBIDO' | 'EN_PREPARACION' | 'LISTO' | 'EN_CAMINO' | 'ENTREGADO' | 'CANCELADO';
export type Canal = 'WEB' | 'LOCAL';
export type TipoEvento = 'CREADO' | 'CAMBIO_ESTADO' | 'COCINA_LISTA' | 'PAGO';

export interface DetallePedido {
  id: number;
  productoId: number;
  nombreProducto: string;
  precioUnitario: number;
  cantidad: number;
  sabores: string | null;
  toppings: string | null;
  opciones: string | null;
  costoExtras: number;
  subtotal: number;
  cocina: boolean; // lo prepara la cocina (línea Burger)
}

export interface Pedido {
  id: number;
  codigoSeguimiento: string;
  nombreCliente: string;
  telefono: string | null; // vacío en las ventas del mostrador
  canal: Canal | null; // null en pedidos antiguos = WEB
  tipoEntrega: TipoEntrega;
  direccion: string | null;
  referencia: string | null;
  zona: ZonaEntrega | null;
  costoEnvio: number;
  horaSolicitada: string | null;
  subtotal: number;
  descuento: number;
  total: number;
  promocion: Promocion | null;
  estado: EstadoPedido;
  motivoCancelacion: string | null;
  metodoPago: MetodoPago | null; // si no está pagado: con qué piensa pagar
  pagado: boolean;
  pagaCon: number | null; // efectivo: con cuánto paga
  vuelto: number | null; // calculado en el backend
  pagoEnLinea: boolean;
  referenciaPago: string | null; // número de operación del pago con Yape desde la web
  pagadoEn: string | null;
  cobradoPorNombre: string | null; // cuenta de atención que tiene el dinero en su caja
  porRendir: boolean; // delivery en efectivo: el repartidor cobró y aún no entrega la plata a atención
  repartidorNombre: string | null;
  marcadoPorRespaldo: boolean; // atención marcó la salida o la entrega en lugar del repartidor
  llevaCocina: boolean;
  cocinaLista: boolean;
  tipoComprobante: TipoComprobante | null; // null en pedidos antiguos = boleta
  documento: string | null; // DNI o RUC
  razonSocial: string | null;
  minutosEstimados: number | null;
  horaEstimada: string | null; // calculada en el backend
  creadoEn: string;
  detalles: DetallePedido[];
  estadosSiguientes: EstadoPedido[]; // calculado en el backend (RN-10)
}

// Respuesta pública del seguimiento: solo el estado
export interface Seguimiento {
  codigo: string;
  estado: EstadoPedido;
  tipoEntrega: TipoEntrega;
  total: number;
  horaSolicitada: string | null;
  creadoEn: string;
  minutosEstimados: number | null;
  horaEstimada: string | null;
}

// Lo que se envía al crear un pedido (nunca lleva precios)
export interface ItemPedidoRequest {
  productoId: number;
  cantidad: number;
  saborIds: number[];
  toppingIds: number[];
  opcionIds: number[];
}

export interface PedidoRequest {
  nombreCliente: string;
  telefono: string;
  tipoEntrega: TipoEntrega;
  direccion: string | null;
  referencia: string | null;
  zonaId: number | null;
  horaSolicitada: string | null;
  tipoComprobante: TipoComprobante;
  documento: string | null;
  razonSocial: string | null;
  metodoPago?: MetodoPago | null;
  pagaCon?: number | null;
  celularYape?: string | null; // pago con Yape: celular asociado
  codigoAprobacion?: string | null; // pago con Yape: código de 6 dígitos de la app
  items: ItemPedidoRequest[];
}

// Venta en el mostrador: el cliente paga en el momento
export interface VentaLocalRequest {
  nombreCliente: string | null;
  metodoPago: MetodoPago;
  pagaCon: number | null;
  tipoComprobante: TipoComprobante;
  documento: string | null;
  razonSocial: string | null;
  items: ItemPedidoRequest[];
}

// Total calculado por el backend antes de confirmar
export interface Cotizacion {
  subtotal: number;
  descuento: number;
  costoEnvio: number;
  total: number;
  promocion: string | null;
  minutosEstimados: number | null;
}

// Historial de estados: quién hizo cada cambio y a qué hora
export interface HistorialEstado {
  id: number;
  pedidoId: number;
  codigoPedido: string;
  tipo: TipoEvento;
  estadoAnterior: EstadoPedido | null;
  estadoNuevo: EstadoPedido | null;
  descripcion: string;
  realizadoPor: string;
  fecha: string;
}

// ===== Cierre de turno =====

export interface ResumenTurno {
  cuenta: string;
  desde: string | null;
  pedidos: number;
  esperadoEfectivo: number;
  esperadoYapePlin: number;
  esperadoTarjeta: number;
  totalEsperado: number;
  porRendir: Pedido[];
}

export interface CierreTurnoRequest {
  contadoEfectivo: number;
  contadoYapePlin: number;
  contadoTarjeta: number;
  observacion: string | null;
}

export interface CierreTurno {
  id: number;
  nombreUsuario: string;
  desde: string;
  cerradoEn: string;
  pedidos: number;
  esperadoEfectivo: number;
  contadoEfectivo: number;
  esperadoYapePlin: number;
  contadoYapePlin: number;
  esperadoTarjeta: number;
  contadoTarjeta: number;
  totalEsperado: number;
  totalContado: number;
  diferencia: number; // positivo = sobra, negativo = falta
  pendientesPorRendir: number;
  observacion: string | null;
}

// RF-17: reporte de más vendidos
export interface ProductoVendido {
  nombreProducto: string;
  cantidad: number;
}

// ===== Reportes del administrador =====

export interface VentaPorMetodo {
  metodoPago: MetodoPago | null; // null = entregado sin pago registrado
  pedidos: number;
  monto: number;
}

export interface VentaPorPromocion {
  promocion: string;
  usos: number;
  descuento: number;
}

export interface VentaPorDia {
  fecha: string; // "2026-11-10"
  pedidos: number;
  monto: number;
}

export interface ReporteVentas {
  desde: string;
  hasta: string;
  pedidosEntregados: number;
  pedidosCancelados: number;
  pedidosEnCurso: number;
  pedidosRecojo: number;
  pedidosDelivery: number;
  ventas: number;
  descuentos: number;
  envios: number;
  ticketPromedio: number;
  porMetodoPago: VentaPorMetodo[];
  porPromocion: VentaPorPromocion[];
  porDia: VentaPorDia[];
  pedidosLocal: number;
  ventasLocal: number;
  pedidosWeb: number;
  ventasWeb: number;
  ventasEnLinea: number;
  porHora: PedidosPorHora[];
  tiempos: TiemposAtencion;
  deliveriesPorRespaldo: number; // deliveries que atención marcó en lugar del repartidor
}

export interface PedidosPorHora {
  hora: number; // 10 = de 10:00 a 10:59
  pedidos: number;
}

// Promedios en minutos (null = sin datos)
export interface TiemposAtencion {
  hastaListo: number | null;
  cocina: number | null;
  reparto: number | null;
  pedidosMedidos: number;
}

// Respuesta paginada del backend (PaginaResponse)
export interface Pagina<T> {
  contenido: T[];
  pagina: number; // empieza en 0
  tamanio: number;
  totalElementos: number;
  totalPaginas: number;
}
