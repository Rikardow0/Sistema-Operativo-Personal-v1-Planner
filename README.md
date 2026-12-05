# S.O.P. V6 — Sistema Operativo Personal

Aplicación web **offline-first** para gestión estratégica del tiempo en ciclos de 16 años (4 periodos de 4 años), agenda horaria de 24 horas indexada por fecha ISO, tablero doble de cumplimiento (24h + matriz de objetivos diarios estilo Franklin), clúster de habilidad de 9 espacios, rangos de tiempo dinámicos, diario con pizarra táctil y control financiero.

## Características principales

- **Agenda 24h indexada por fecha ISO (`YYYY-MM-DD`):** Elimina conflictos en los bordes de mes; soporta sub-bloques de 60 minutos, clonado rápido entre horas/días y propagación de bloques fijos.
- **Tablero Doble y Lectura Matutina:** Matriz de cumplimiento de 24 horas + Matriz de Objetivos Diarios (estilo Franklin) con meta óptima del 80% y gráfica comparativa dual.
- **Bot Matrix:** Enfoques multinivel (Periodo hasta Día), Clúster de Habilidad de 9 espacios, Diario y Proyecto semanal, Rangos de Tiempo (10d, 15d y personalizados), Festivos/Reglas recurrentes, Bloques del día, Cola de Tareas y Analítica (Chart.js).
- **Diario con Pizarra:** Notas subrayables por color y canon, pizarra `<canvas>` comprimida, buscador multicriterio e integración con la barra de noticias.
- **Almacenamiento seguro y respaldos:**
  - **IndexedDB** como almacenamiento local principal (sin límite de 5 MB de `localStorage`), con migración automática de datos previos.
  - Exportación e importación **JSON validado** y exportación a **Excel (`.xlsx`) de 9 hojas**.
  - **Firebase Auth + Firestore por usuario** (opcional, configurado vía variables de entorno).
  - **Puente Google Apps Script** con verificación obligatoria por token secreto (`docs/google-apps-script.gs`).

## Stack tecnológico

- React 19 + TypeScript + Vite
- Tailwind CSS v4
- Chart.js + SheetJS (`xlsx`) + Lucide Icons
- Firebase SDK modular (opcional)
- Pruebas unitarias nativas con `node:test` + `tsx`

## Inicio rápido

```bash
# 1. Instalar dependencias
npm install

# 2. Ejecutar en desarrollo
npm run dev

# 3. Ejecutar pruebas unitarias
npx tsx --test src/utils/sop.test.ts

# 4. Compilar para producción
npm run build
```

## Configuración opcional de Firebase (Respaldo en la nube)

La app funciona 100% en modo local sin configurar nada. Para activar respaldo autenticado en Firestore:

1. Copia `.env.example` a `.env.local` y completa tus claves web de Firebase (`VITE_FIREBASE_*`).
2. Habilita **Firebase Authentication** (Google o Correo/Contraseña) y **Cloud Firestore** en tu consola de Firebase.
3. Despliega las reglas de seguridad incluidas en `docs/firestore.rules` para garantizar que cada usuario solo acceda a `users/{uid}/sop/*`.

## Configuración opcional de Google Sheets (Apps Script)

1. Copia el código de `docs/google-apps-script.gs` en **Extensiones → Apps Script** de tu hoja de cálculo.
2. En **Configuración del proyecto → Propiedades de la secuencia de comandos**, crea la propiedad `SOP_WEBHOOK_TOKEN` con una clave secreta larga.
3. Implementa como **Aplicación web** y pega la URL + tu token en **Herramientas → Respaldo**.

## Publicación en GitHub Pages

El proyecto incluye rutas relativas (`base: './'`) y el flujo automático `.github/workflows/deploy-pages.yml` para compilar y publicar `dist/` en GitHub Pages (`https://<tu-usuario>.github.io/<tu-repo>/`):

1. Sube el repositorio a GitHub en la rama `main`.
2. En tu repositorio de GitHub entra a **Settings → Pages → Build and deployment → Source** y selecciona **GitHub Actions**.
3. Al finalizar el flujo **Deploy S.O.P. V6 to GitHub Pages**, el enlace de GitHub Pages quedará activo.
4. Para usar el inicio de sesión con **Google** desde GitHub Pages, agrega `<tu-usuario>.github.io` en **Firebase Console → Authentication → Settings → Authorized domains**.

## Licencia

Distribuido bajo licencia [MIT](./LICENSE).
