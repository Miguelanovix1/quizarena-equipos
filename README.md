# 🎮 QuizArena — Plataforma de Juegos Cooperativos por Equipos

Plataforma en tiempo real (WebSockets + React + Express) para organizar concursos y juegos cooperativos por equipos con tablero de categorías y puntos (100–500), pulsador **BUZZ** en móvil, sistema de **rebotes a mitad de puntos**, **Modo Batalla ⚔️** y consola completa de administración (también adaptada a móvil).

---

## ✨ Características Principales

- **Tablero personalizable por columnas y filas**: Viene precargado con 5 categorías × 5 filas (100 a 500 pts) de preguntas, acertijos, minipruebas físicas, cine/música y retos cooperativos. Todo editable en directo y exportable/importable en JSON.
- **Códigos separados tipo Kahoot + Códigos QR automáticos**:
  - **Código de Jugadores** (6 dígitos, ej. `482910`): permite escribir nombre y elegir equipo.
  - **Código de Administradores** (ej. `ADM-7X2P`): permite conectar uno o varios administradores a la vez (PC, tablet o móvil) con respuestas secretas siempre visibles.
  - **Modo Pantalla TV / Proyector**: vista limpia sin spoilers para mostrar en televisión o proyector.
- **Sistema de Cuenta Atrás y Pulsador BUZZ en Directo**:
  - El administrador lanza la cuenta atrás (3-2-1-¡YA!) -> aparece un botón gigante de **¡BUZZ!** con vibración y medición en milisegundos.
  - El equipo ganador desbloquea el tablero para elegir tarjeta; al completarse la tarjeta el tablero vuelve a bloquearse automáticamente hasta la próxima cuenta atrás.
- **Rebotes con reducción a la mitad**:
  - Si un equipo falla, el admin pulsa **Fallo + Rebote**: el equipo que falló queda bloqueado en esa tarjeta, los puntos se reducen automáticamente a la mitad (500 → 250 → 125...) y se vuelve a lanzar la cuenta atrás solo para los equipos restantes.
- **Modo Batalla ⚔️**:
  - Al elegir tarjeta, un equipo puede activar **⚔️ Declarar Batalla**, seleccionar al equipo rival y elegir la tarjeta.
  - El ganador de la batalla suma los puntos de la tarjeta y **se los resta al equipo perdedor**.
- **Vista de Jugador (Mobile-First)**:
  - Tablero interactivo/bloqueado según turno, pulsador BUZZ, pestaña **Mi Equipo** con integrantes y el **historial completo de preguntas a las que ha dado buzz cada jugador**, y pestaña **Clasificación General** en vivo.
- **Control total del Administrador**:
  - Puntuación manual (`±50`, `±100` o personalizada con motivo), gestión de equipos y jugadores (crear, editar, mover de equipo, expulsar), temporizador por prueba, revelar pistas/respuestas, proyectar clasificación en todos los móviles a la vez y ajustes de reglas.

---

## 🚀 Cómo Arrancar la Plataforma

### Opción rápida (Windows)
Haz doble clic en **`iniciar-plataforma.bat`** (o ejecuta desde terminal):

```bash
npm run build
node dist-server/index.js
```

> Si quieres modo desarrollo con recarga en caliente: `npm run dev`.

Al arrancar, la consola mostrará dos direcciones, por ejemplo:
- **Local (tu PC)**: `http://localhost:3000`
- **Red Wi-Fi (móviles)**: `http://192.168.1.33:3000`

---

## 📱 Cómo Conectar los Móviles (Restaurante / 4G / 5G / iOS y Android)

### Opción 1 (RECOMENDADA PARA RESTAURANTES — 24/7 sin PC): Render.com + Neon PostgreSQL (100% gratis)
Para tener una URL pública permanente (`https://tu-app.onrender.com`) que funcione con **datos móviles (4G/5G)**, **iPhone (iOS) y Android**, y donde **nunca se borren tus partidas, preguntas ni imágenes**:
1. Sube este proyecto a un repositorio de **GitHub**.
2. Crea una base de datos PostgreSQL gratuita en **[neon.tech](https://neon.tech)** (inicias sesión con GitHub, sin tarjeta, nunca caduca) y copia su **Connection String** (`postgresql://...`).
3. Entra en **[render.com](https://render.com)** (inicias sesión con GitHub, plan Free) → **New + → Blueprint** (o **Web Service**) y selecciona tu repositorio.
4. Pega la Connection String de Neon en la variable de entorno **`DATABASE_URL`** y pulsa **Deploy**.
5. En ~2 minutos tendrás tu URL permanente **`https://quizarena-equipos.onrender.com`** con el aviso **`☁️ Base de datos en la nube (guardado permanente)`** dentro de tu panel de administrador.

### Opción 2 (1 Clic desde tu PC — Modo Online HTTPS con Túnel Cloudflare):
Si dejas el PC encendido en casa (o llevas un portátil conectado al punto de acceso de tu móvil):
1. Haz doble clic en **`iniciar-online.bat`** (o ejecuta `npm run start:online`).
2. En 4 segundos aparecerá una dirección pública **`https://xxxx.trycloudflare.com`**.
3. **Automáticamente**, todos los códigos QR dentro de la app apuntarán a esa URL HTTPS pública. Funciona con **4G/5G**, **iPhone (iOS)** y **Android** sin estar en el mismo Wi-Fi.

### Opción 3 (Solo mismo Wi-Fi en casa):
1. Haz doble clic en **`iniciar-plataforma.bat`** y entra en `http://localhost:3000`.
2. Pulsa **"Códigos / QR"** y escanea desde los móviles conectados al mismo Wi-Fi.
> *Nota para iPhone en Wi-Fi local*: iOS Safari a veces intenta forzar `https://` o bloquea IPs locales si no se acepta el permiso de "Red local". Usar la **Opción 1 o 2 (HTTPS)** elimina ese problema por completo.
