# Despliegue en Netlify

El frontend se publica en Netlify. El backend (Spring Boot) está en Render: `https://dolce-gelato-backend.onrender.com`.

## Cómo funciona

El frontend llama siempre a la ruta relativa `/api`, y otra pieza la reenvía al backend:

| Entorno | Quién reenvía `/api` | Destino |
|---|---|---|
| Local (`ng serve`) | `proxy.conf.json` | `http://localhost:8080` |
| Netlify | `netlify.toml` | `https://dolce-gelato-backend.onrender.com` |

El navegador ve la API en el mismo dominio que la web, así que **no hace falta configurar CORS** en el backend para el dominio de Netlify.

## Cambios que se hicieron

1. **`src/app/shared/config.ts`**: `API_URL` pasó de `'http://localhost:8080/api'` a `'/api'`. Con la URL anterior, en producción el navegador de cada usuario intentaba conectarse a `localhost` y todas las llamadas fallaban.
2. **`proxy.conf.json`** (nuevo): en local, `ng serve` reenvía `/api` a `http://localhost:8080`.
3. **`angular.json`**: se añadió `"proxyConfig": "proxy.conf.json"` en `serve.options`, para que `ng serve` use ese proxy.
4. **`netlify.toml`** (nuevo): configuración del build, el proxy a la API y las redirecciones de la SPA:

```toml
[build]
  command = "npm run build"
  publish = "dist/frontend/browser"

[build.environment]
  NODE_VERSION = "24"

# Proxy a la API del backend en Render
[[redirects]]
  from = "/api/*"
  to = "https://dolce-gelato-backend.onrender.com/api/:splat"
  status = 200
  force = true

# SPA: cualquier otra ruta la resuelve el router de Angular
[[redirects]]
  from = "/*"
  to = "/index.html"
  status = 200
```

- `publish` es `dist/frontend/browser` porque el builder `@angular/build:application` deja ahí los archivos.
- La regla de `/api/*` tiene que ir **antes** de la de `/*`: Netlify aplica la primera regla que coincide.
- La regla de `/*` hace falta porque el router usa rutas normales (sin `#`). Sin ella, recargar `/cocina` o `/admin/productos` devuelve 404.

## Variables de entorno

No hacen falta. Angular no lee variables de entorno cuando la app ya está en el navegador, y la única que se usa en el build (`NODE_VERSION`) ya está en `netlify.toml`.

## Pasos para desplegar

1. Sube los cambios a GitHub.
2. En Netlify: **Add new site → Import an existing project** y elige el repositorio.
3. Deja los campos de build tal como aparecen: Netlify los toma de `netlify.toml`.
4. Pulsa **Deploy**.
5. Cada `git push` a `main` genera un despliegue nuevo.

## Comprobaciones después de desplegar

- La página de inicio muestra los productos: el proxy a la API funciona.
- Recargar el navegador estando en `/login` o en `/cocina` no da 404: la redirección de la SPA funciona.
- Iniciar sesión funciona: el token viaja por el proxy.

## Problemas conocidos

- **La primera carga falla o tarda (502/504):** el plan gratuito de Render apaga el backend cuando no recibe visitas, y la primera petición puede tardar más de lo que el proxy de Netlify está dispuesto a esperar. Recarga la página cuando el backend ya esté despierto.
- **Cambia la URL del backend:** edítala solo en `netlify.toml`, en la regla de `/api/*`.
- **Desarrollo local:** abre la app con `ng serve` (o `npm start`) en `http://localhost:4200`. Si abres el frontend de otra forma, `/api` no llega al backend.
