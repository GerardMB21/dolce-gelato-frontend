import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { SaborService } from '../../../services/sabor.service';
import { AuthService } from '../../../services/auth.service';
import { ToppingService } from '../../../services/topping.service';
import { OpcionService } from '../../../services/opcion.service';
import { Opcion } from '../../../models/opcion';
import { Sabor } from '../../../models/sabor';
import { Topping } from '../../../models/topping';
import { SolesPipe } from '../../../shared/soles.pipe';
import { mensajeConEstado } from '../../../shared/utilidades';

// Opción de la carta agrupada: la misma (grupo + nombre) en todos los productos que la usan
interface Ingrediente {
  grupo: string;
  nombre: string;
  disponible: boolean;
  productos: number;
}

// RF-08: marcar sabores, toppings y opciones (frutas, salsas, sabores de alitas…) como agotados o disponibles.
// Lo hacen admin, atención y cocina (la cocina sabe cuándo se acaba algo de la línea Burger).
// Agregar y eliminar sabores o toppings: solo el admin
@Component({
  selector: 'app-admin-disponibilidad',
  imports: [ReactiveFormsModule, SolesPipe],
  templateUrl: './admin-disponibilidad.html',
  styleUrls: ['../admin-comun.scss', './admin-disponibilidad.scss'],
})
export class AdminDisponibilidad implements OnInit {
  private fb = inject(FormBuilder);
  private saborService = inject(SaborService);
  private toppingService = inject(ToppingService);
  private opcionService = inject(OpcionService);
  protected auth = inject(AuthService);

  sabores = signal<Sabor[]>([]);
  toppings = signal<Topping[]>([]);
  opciones = signal<Opcion[]>([]);
  error = signal('');

  // Opciones agrupadas por grupo (Salsas, Frutas, Sabor…) y sin repetir por producto
  ingredientes = computed(() => {
    const porClave = new Map<string, Ingrediente>();
    for (const o of this.opciones()) {
      const clave = `${o.grupo.toLowerCase()}|${o.nombre.toLowerCase()}`;
      const actual = porClave.get(clave);
      if (actual) {
        actual.productos++;
        actual.disponible = actual.disponible && o.disponible;
      } else {
        porClave.set(clave, { grupo: o.grupo, nombre: o.nombre, disponible: o.disponible, productos: 1 });
      }
    }
    const grupos = new Map<string, Ingrediente[]>();
    for (const i of porClave.values()) {
      grupos.set(i.grupo, [...(grupos.get(i.grupo) ?? []), i]);
    }
    return [...grupos.entries()]
      .map(([grupo, lista]) => ({ grupo, lista: lista.sort((a, b) => a.nombre.localeCompare(b.nombre)) }))
      .sort((a, b) => a.grupo.localeCompare(b.grupo));
  });

  liquidos = computed(() => this.toppings().filter((t) => t.tipo === 'LIQUIDO'));
  solidos = computed(() => this.toppings().filter((t) => t.tipo === 'SOLIDO'));
  agotados = computed(
    () => this.sabores().filter((s) => !s.disponible).length + this.toppings().filter((t) => !t.disponible).length
      + this.ingredientes().reduce((suma, g) => suma + g.lista.filter((i) => !i.disponible).length, 0),
  );

  formSabor = this.fb.nonNullable.group({
    nombre: ['', [Validators.required, Validators.maxLength(60)]],
  });

  formTopping = this.fb.nonNullable.group({
    nombre: ['', [Validators.required, Validators.maxLength(60)]],
    tipo: ['LIQUIDO' as 'LIQUIDO' | 'SOLIDO', Validators.required],
    precioExtra: [3, [Validators.required, Validators.min(0)]],
  });

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    this.saborService.listar().subscribe({
      next: (datos) => this.sabores.set(datos),
      error: (err) => this.error.set(mensajeConEstado(err)),
    });
    this.toppingService.listar().subscribe({
      next: (datos) => this.toppings.set(datos),
      error: (err) => this.error.set(mensajeConEstado(err)),
    });
    this.opcionService.listarTodas().subscribe({
      next: (datos) => this.opciones.set(datos),
      error: (err) => this.error.set(mensajeConEstado(err)),
    });
  }

  alternarIngrediente(ingrediente: Ingrediente): void {
    this.opcionService.cambiarDisponibilidadPorNombre(ingrediente.grupo, ingrediente.nombre, !ingrediente.disponible).subscribe({
      next: (actualizadas) => {
        const porId = new Map(actualizadas.map((o) => [o.id, o]));
        this.opciones.update((lista) => lista.map((o) => porId.get(o.id) ?? o));
      },
      error: (err) => this.error.set(mensajeConEstado(err)),
    });
  }

  alternarSabor(sabor: Sabor): void {
    this.saborService.cambiarDisponibilidad(sabor.id!, !sabor.disponible).subscribe({
      next: (actualizado) => this.sabores.update((lista) => lista.map((s) => (s.id === actualizado.id ? actualizado : s))),
      error: (err) => this.error.set(mensajeConEstado(err)),
    });
  }

  alternarTopping(topping: Topping): void {
    this.toppingService.cambiarDisponibilidad(topping.id!, !topping.disponible).subscribe({
      next: (actualizado) => this.toppings.update((lista) => lista.map((t) => (t.id === actualizado.id ? actualizado : t))),
      error: (err) => this.error.set(mensajeConEstado(err)),
    });
  }

  registrarSabor(): void {
    if (this.formSabor.invalid) {
      this.formSabor.markAllAsTouched();
      return;
    }
    this.saborService.registrar({ nombre: this.formSabor.getRawValue().nombre.trim(), disponible: true }).subscribe({
      next: () => {
        this.formSabor.reset();
        this.error.set('');
        this.cargar();
      },
      error: (err) => this.error.set(mensajeConEstado(err)),
    });
  }

  registrarTopping(): void {
    if (this.formTopping.invalid) {
      this.formTopping.markAllAsTouched();
      return;
    }
    const v = this.formTopping.getRawValue();
    this.toppingService.registrar({ nombre: v.nombre.trim(), tipo: v.tipo, precioExtra: Number(v.precioExtra), disponible: true }).subscribe({
      next: () => {
        this.formTopping.reset();
        this.error.set('');
        this.cargar();
      },
      error: (err) => this.error.set(mensajeConEstado(err)),
    });
  }

  eliminarSabor(sabor: Sabor): void {
    if (!confirm(`¿Desea eliminar el sabor "${sabor.nombre}"?`)) return;
    this.saborService.eliminar(sabor.id!).subscribe({
      next: () => this.cargar(),
      error: (err) => this.error.set(mensajeConEstado(err)),
    });
  }

  eliminarTopping(topping: Topping): void {
    if (!confirm(`¿Desea eliminar el topping "${topping.nombre}"?`)) return;
    this.toppingService.eliminar(topping.id!).subscribe({
      next: () => this.cargar(),
      error: (err) => this.error.set(mensajeConEstado(err)),
    });
  }
}
