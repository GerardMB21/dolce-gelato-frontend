import { signal } from '@angular/core';

// Aviso sonoro para los paneles internos (atención y cocina): un "ding-dong" generado con Web Audio.
// El navegador solo deja reproducir sonido después de un clic: por eso hay un botón para activarlo
export class AvisoSonoro {
  readonly activo = signal(false);
  private audio: AudioContext | null = null;

  constructor(private readonly clave: string) {
    try {
      this.activo.set(localStorage.getItem(clave) === 'si');
    } catch {
      // sin almacenamiento empieza apagado
    }
  }

  alternar(): void {
    const activo = !this.activo();
    this.activo.set(activo);
    try {
      localStorage.setItem(this.clave, activo ? 'si' : 'no');
    } catch {
      // si no se puede guardar, igual funciona mientras la página esté abierta
    }
    if (activo) this.sonar(); // sonido de prueba
  }

  sonar(): void {
    if (!this.activo()) return;
    try {
      this.audio ??= new AudioContext();
      const ctx = this.audio;
      if (ctx.state === 'suspended') void ctx.resume();
      [880, 660].forEach((frecuencia, i) => {
        const inicio = ctx.currentTime + i * 0.25;
        const oscilador = ctx.createOscillator();
        const volumen = ctx.createGain();
        oscilador.type = 'sine';
        oscilador.frequency.value = frecuencia;
        volumen.gain.setValueAtTime(0.0001, inicio);
        volumen.gain.exponentialRampToValueAtTime(0.4, inicio + 0.02);
        volumen.gain.exponentialRampToValueAtTime(0.0001, inicio + 0.45);
        oscilador.connect(volumen).connect(ctx.destination);
        oscilador.start(inicio);
        oscilador.stop(inicio + 0.5);
      });
    } catch {
      // navegador sin Web Audio: queda el aviso visual
    }
  }

  cerrar(): void {
    void this.audio?.close();
  }
}
