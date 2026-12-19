// SanFerGo — servidor público (Node.js sin dependencias, SQLite persistente)
// Uso:  node server.js        (PORT=3000, datos en ./data/sanfergo.db)
//       PORT=8080 DATA_DIR=/ruta node server.js
//
// Estado del spec: 2026-11-23 (v1.4.17: registro con código de 6 dígitos por
// correo (Resend, sin SMS) + entrar con Google (Google Identity Services;
// el servidor verifica el id_token con tokeninfo); v1.4.16: carrusel de
// anuncios en Negocios; v1.4.15: detalles sin aplastar + encuadre del mapa en vivo del chofer por etapa; v1.4.14: banner de viaje activo en Inicio (chofer y pasajero); v1.4.13: el paso de destino "¿A dónde vas?"
// va igual que en la app real (fila Regresar + píldora de origen con Cambiar,
// tarjeta de búsqueda aparte, tiras transparentes) y el anuncio flotante
// lleva la geometría exacta de la app (tarjeta 340 px, imagen a todo lo
// ancho a su proporción natural); v1.4.12: el anuncio flotante de entrada va
// SIN marco — la tarjeta se ciñe al ancho de la imagen, sin borde ámbar
// ni franjas blancas a los lados; el botón "Ver negocio" sale solo en el
// anuncio vinculado (el libre muestra solo "Publicidad" por diseño, sin
// carrera: el payload trae business_id/business_name ya resueltos);
// v1.4.11: el bearing del giro es +rumbo en
// MapLibre (signo opuesto al rotate() de CSS de la app real) y el inicio
// muestra "Versión 1.4.11" en el pie; v1.4.10: el anuncio flotante de
// entrada va a sangre como en la app real — sin padding en la tarjeta ni
// radio en la imagen, solo el pie con padding; v1.4.9: el giro del
// taxímetro usa la referencia estable de la app real para que la línea
// azul quede abajo; nunca la brújula del teléfono — el rumbo es siempre
// el del
// desplazamiento entre lecturas; la brújula apuntaba al revés del viaje
// y el mapa giraba 180° al revés, la moto parecía ir hacia abajo.
// Antes v1.4.7: rediseño compacto del taxímetro
// corriendo igual que la app real con EL MISMO ícono (MototaxiTopIcon),
// giro calculado del desplazamiento entre lecturas cuando iOS no trae
// coords.speed, etiqueta de inicio que nunca tapa el
// círculo de velocidad, y arreglo del chofer que no podía ponerse en
// línea (el cliente revisaba status 'activo' en vez de 'aprobado').
// Antes v1.4.6: giro y centrado del taxímetro y del
// viaje en vivo en UN SOLO easeTo por actualización — en MapLibre cada
// easeTo cancela la animación anterior, así que el giro separado lo mataba
// el centrado y el mapa quedaba siempre en norte-arriba (mototaxi de lado);
// la etiqueta "Inicio del recorrido" va 34 px abajo del punto para no
// tapar la píldora de la mototaxi. Antes v1.4.5: el taxímetro gira derecho
// — el movimiento del mapa (marcador, centrado y giro heading-up) ya no
// depende del umbral de 4 m de la tarifa, que queda solo para cobrar;
// rumbo del GPS (coords.heading) o de puntos con ≥ 2 m, suavizado 0.7 y
// giro en 300 ms; en taxímetro y viaje en vivo se ocultan los rótulos de
// negocios del estilo vectorial y se achicaron brújula, círculo de
// velocidad y píldoras.
// Antes v1.4.4: seguimiento del taxímetro — el giro heading-up ya no apaga
// el seguimiento (los handlers solo reaccionan a gestos reales con
// e.originalEvent) y la mototaxi queda centrada en la franja libre entre
// las tarjetas, con padding medido desde el DOM; lo mismo en el viaje en
// vivo. Antes v1.4.3: botón para borrar el historial del taxímetro — el
// conteo diario se reinicia al borrarlo, solo local en el teléfono, y
// límites gratis a 5/día (valor final pre-lanzamiento, decisión del usuario 2026-11-24): taxímetro y servicios
// (viajes/mandados). Antes v1.4.2: index.html y manifest sin caché —
// los teléfonos siempre bajan la versión nueva tras cada despliegue.
// Antes v1.4.1: taxímetro igual que la app real — tarjetas oscuras,
// mototaxi con "Vas aquí"/"Estás aquí", círculo de velocidad, zoom propio
// y barra inferior del modo chofer; la tarifa y la lógica no cambian.
// Antes v1.4.0: revisión completa contra la app real v104)
// v1.3.9: el admin entra DIRECTO a su panel al
// iniciar sesión; chofer nuevo nace PENDIENTE hasta que el admin lo aprueba;
// Negocios desbloqueado con modelo por tipo (entrega/catálogo/citas) y
// paquete Premium $100/mes; anuncios de entrada flotantes, uno al azar por
// entrada, precargados; cada opción del panel abre su propia pantalla;
// sin tarjeta Cosas perdidas en el inicio, igual que la app real; paso de
// origen "¿De dónde sales?" con dos tarjetas como en la app real;
// confirmación del pin tras "Usar ubicación actual" igual que la app real
// (instrucciones, sin buscador, píldoras "Tu punto de salida" y "Estás aquí",
// "Punto marcado · cerca de <zona>").
// Tarifa: $10 de salida + $2.50 cada 300 m; espera $1.25/min (parado, < ~5 km/h);
// mínimo por viaje $20; cada parada extra de mandado +$10.
// Cuentas: nombre, usuario, número y/o correo, contraseña con hash scrypt.
// Registro con correo verificado por código de 6 dígitos (Resend, v1.4.17)
// y entrar con Google (v1.4.17); sin SMS.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib'); // v1.10.5: gzip en send() para las listas del admin
const { DatabaseSync } = require('node:sqlite');

const PORT = parseInt(process.env.PORT || '3000', 10);
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
// v1.4.17: código por correo (Resend) y entrar con Google. Sin estas
// variables el servidor sigue funcionando como antes: el código por correo
// queda desactivado (el registro con correo no pide código) y el botón de
// Google muestra su aviso de siempre, sin romperse nada.
const RESEND_API_KEY = process.env.RESEND_API_KEY || '';
const RESEND_FROM = process.env.RESEND_FROM || 'SanFerGo <onboarding@resend.dev>';
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';
// v1.10.41: entrar con Facebook. Sin estas variables el botón no aparece
// y /api/facebook-login responde facebook_unavailable (como Google).
const FACEBOOK_APP_ID = process.env.FACEBOOK_APP_ID || '';
const FACEBOOK_APP_SECRET = process.env.FACEBOOK_APP_SECRET || '';
// v1.4.91 (detalle 2): Web Push para el chat. La llave PRIVADA solo
// viene de la variable de entorno VAPID_PRIVATE_KEY (nunca se guarda en
// el repo); la pública se sirve en /api/config. Sin llaves, el push
// queda desactivado y el chat sigue igual. FCM (app nativa) solo guarda
// el token en /api/push/fcm-token: el envío por Firebase NO está
// implementado (no hay llave de cuenta de servicio) — ver DEPLOY.md.
const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY || '';
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY || '';
const VAPID_SUBJECT = process.env.VAPID_SUBJECT || 'mailto:contacto@sanfernandogo.com';
let webpush = null, pushEnabled = false;
try {
  webpush = require('web-push');
  if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) {
    webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
    pushEnabled = true;
  }
} catch (e) { webpush = null; pushEnabled = false; }
// Registro en memoria de los intentos de push (solo para la suite:
// GET /api/push/log solo responde si SANFERGO_PUSH_LOG=1).
const PUSH_LOG = [];
function pushLog(entry) { PUSH_LOG.push({ ...entry, at: new Date().toISOString() }); if (PUSH_LOG.length > 50) PUSH_LOG.shift(); }
const PUBLIC_DIR = path.join(__dirname, 'public');
fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, 'sanfergo.db'));
db.exec('PRAGMA journal_mode=WAL');
db.exec(`
CREATE TABLE IF NOT EXISTS drivers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, phone TEXT NOT NULL, vehicle TEXT NOT NULL,
  unit TEXT, online INTEGER DEFAULT 0, plan TEXT DEFAULT 'gratis',
  subscription_until TEXT, selfie TEXT, vehicle_photo TEXT,
  is_blocked INTEGER DEFAULT 0, block_reason TEXT, blocked_at TEXT,
  status TEXT DEFAULT 'pendiente',
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS passengers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, phone TEXT NOT NULL, face_photo TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL, passenger_id INTEGER, passenger_name TEXT, passenger_phone TEXT, passenger_photo TEXT,
  origin_zone TEXT, origin_detail TEXT, origin_lat REAL, origin_lng REAL,
  dest_zone TEXT, dest_detail TEXT, dest_lat REAL, dest_lng REAL,
  distance_km REAL, eta_minutes INTEGER, price REAL, final_price REAL,
  payment_method TEXT, description TEXT,
  recipient_phone TEXT, items_json TEXT, stops_json TEXT, extra_stops INTEGER DEFAULT 0,
  status TEXT DEFAULT 'buscando', trip_stage TEXT, trip_stage_at TEXT,
  trip_started_at TEXT, finished_at TEXT, accepted_at TEXT,
  driver_id INTEGER, driver_name TEXT, driver_phone TEXT, driver_photo TEXT,
  driver_unit TEXT, driver_vehicle TEXT, vehicle_photo TEXT,
  driver_lat REAL, driver_lng REAL, driver_loc_at TEXT,
  price_improved INTEGER DEFAULT 0, previous_price REAL, republished_at TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS offers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id INTEGER NOT NULL, driver_id INTEGER NOT NULL,
  driver_name TEXT, driver_phone TEXT, driver_photo TEXT, driver_plan TEXT,
  driver_unit TEXT, driver_vehicle TEXT, vehicle_photo TEXT,
  eta_minutes INTEGER, kind TEXT NOT NULL, price REAL NOT NULL,
  status TEXT DEFAULT 'pendiente', passenger_counter_price REAL,
  is_premium INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS driver_dismissed (
  driver_id INTEGER NOT NULL, request_id INTEGER NOT NULL,
  created_at TEXT DEFAULT (datetime('now')),
  PRIMARY KEY(driver_id, request_id)
);
-- v1.4.67: viajes gratis por recomendación — una fila por cuenta
-- referida (un solo referidor por cuenta: el primero que se registra);
-- 'earned' cuando el referido termina su primer viaje pagado.
-- v1.4.68: 'capped' cuando el referido termina su primer viaje pero su
-- referidor ya ganó su único viaje gratis (TOPE de 1 por referidor).
CREATE TABLE IF NOT EXISTS referrals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  referrer_account_id INTEGER NOT NULL, referred_account_id INTEGER NOT NULL UNIQUE,
  status TEXT DEFAULT 'pending', created_at TEXT DEFAULT (datetime('now')), earned_at TEXT
);
-- v1.4.66: recorridos de taxímetro terminados, para la ficha del chofer
-- (total y hoy) en el panel de admin. El historial del taxímetro vive en
-- el teléfono del chofer (localStorage); el servidor solo guarda el
-- conteo. No toca el límite gratis: ese se sigue contando en el teléfono.
CREATE TABLE IF NOT EXISTS taxi_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  driver_id INTEGER NOT NULL, price REAL, km REAL, secs INTEGER,
  created_at TEXT DEFAULT (datetime('now'))
);
-- v1.4.78: chat pasajero ⇄ chofer del servicio aceptado (texto y foto
-- del chofer). Solo los dos del servicio pueden leer y escribir.
CREATE TABLE IF NOT EXISTS chat_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id INTEGER NOT NULL, sender_account_id INTEGER NOT NULL, sender_role TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'texto', text TEXT, photo TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_chat_request ON chat_messages (request_id, id);
-- v1.4.92: acuse de lectura del chat POR ROL (el distintivo de no leídos
-- del chofer nunca aparecía: el seed del cliente marcaba como leído todo
-- lo que existía al entrar a la pantalla en vivo, así que el mensaje que
-- llegó antes de cambiar a la vista del chofer se tragaba. Ahora el
-- servidor guarda hasta dónde leyó cada lado; GET /api/chat devuelve
-- 'unread' y POST /api/chat/read lo marca).
CREATE TABLE IF NOT EXISTS chat_read (
  request_id INTEGER NOT NULL, role TEXT NOT NULL,
  last_read_id INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(request_id, role)
);
-- v1.4.91 (detalle 2): suscripciones Web Push por cuenta (endpoint +
-- llaves) y tokens FCM de la app nativa (solo se guardan: el envío por
-- Firebase no está implementado, no hay llave de cuenta de servicio).
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL, endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL, auth TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS fcm_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL, token TEXT NOT NULL UNIQUE,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS lost_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reporter_type TEXT NOT NULL, reporter_name TEXT, reporter_phone TEXT,
  item TEXT NOT NULL, service TEXT, date_text TEXT, contact TEXT,
  status TEXT DEFAULT 'perdido',
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, username TEXT NOT NULL, phone TEXT, email TEXT,
  password_salt TEXT NOT NULL, password_hash TEXT NOT NULL,
  role TEXT DEFAULT 'user', passenger_id INTEGER, driver_id INTEGER,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_accounts_username ON accounts (username);
CREATE UNIQUE INDEX IF NOT EXISTS idx_accounts_phone ON accounts (phone);
CREATE UNIQUE INDEX IF NOT EXISTS idx_accounts_email ON accounts (email);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY, account_id INTEGER NOT NULL,
  created_at TEXT DEFAULT (datetime('now'))
);
-- Estado del administrador (v1.4.26): pares clave/valor, p. ej.
-- 'users_seen_at' guarda cuándo revisó por última vez los usuarios
-- nuevos registrados (para el aviso 'Se registraron N usuarios nuevos').
CREATE TABLE IF NOT EXISTS admin_state (
  key TEXT PRIMARY KEY, value TEXT
);
-- Verificación por correo (v1.4.17): el código va hasheado, vence en 10
-- minutos y se agota a los 5 intentos; verified_token es el pase de un solo
-- uso que el registro con correo debe presentar (vale 15 minutos).
CREATE TABLE IF NOT EXISTS email_verifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  attempts INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL,
  used INTEGER DEFAULT 0,
  verified_token TEXT,
  verified_at TEXT
);
CREATE TABLE IF NOT EXISTS ads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT, text TEXT, image TEXT,
  business_id INTEGER, label TEXT, entries TEXT,
  active INTEGER DEFAULT 1,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS stores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, description TEXT, phone TEXT, image TEXT,
  active INTEGER DEFAULT 1,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS store_products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  store_id INTEGER NOT NULL, name TEXT NOT NULL, price REAL, image TEXT
);
-- Negocios (v1.3.5): el negocio nace con solicitud PENDIENTE; solo cuando el
-- admin lo activa aparece en Negocios. Tipo: 'entrega' (productos, carrito,
-- pedido con envío separado), 'catalogo' (productos y servicios visibles;
-- WhatsApp y llamada son solo botones de contacto, NADA de catálogo por
-- WhatsApp) o 'citas' (servicios con precio y duración, reserva por día y
-- hora sin encimes). La cuenta que lo crea queda como dueña.
CREATE TABLE IF NOT EXISTS businesses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_account_id INTEGER NOT NULL, name TEXT NOT NULL, type TEXT NOT NULL,
  description TEXT, whatsapp TEXT, photo TEXT,
  status TEXT DEFAULT 'pendiente', open INTEGER DEFAULT 1,
  category TEXT, colony TEXT, schedule TEXT, delivery_fee REAL DEFAULT 20,
  views INTEGER DEFAULT 0,
  premium_until TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS business_products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id INTEGER NOT NULL, name TEXT NOT NULL, price REAL NOT NULL, image TEXT, available INTEGER DEFAULT 1, description TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS business_services (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id INTEGER NOT NULL, name TEXT NOT NULL, price REAL NOT NULL,
  duration_minutes INTEGER, image TEXT, available INTEGER DEFAULT 1, description TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS business_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id INTEGER NOT NULL, account_id INTEGER, passenger_name TEXT, passenger_phone TEXT,
  items_json TEXT NOT NULL, products_total REAL NOT NULL, delivery_fee REAL NOT NULL,
  total REAL NOT NULL, status TEXT DEFAULT 'pendiente', detail TEXT,
  delivery_zone TEXT, delivery_address TEXT, payment_method TEXT, note TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS business_appointments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id INTEGER NOT NULL, service_id INTEGER NOT NULL, account_id INTEGER,
  client_name TEXT, client_phone TEXT, date TEXT NOT NULL, time TEXT NOT NULL,
  status TEXT DEFAULT 'reservada',
  created_at TEXT DEFAULT (datetime('now'))
);
-- v1.8.3 (wizard): una cita puede llevar VARIOS servicios en una sola
-- sesión (Manicura + Gelish a la vez). service_id queda como el primer
-- servicio (compat con citas viejas); aquí van todos.
CREATE TABLE IF NOT EXISTS appointment_services (
  appointment_id INTEGER NOT NULL,
  service_id INTEGER NOT NULL,
  PRIMARY KEY (appointment_id, service_id)
);
-- Seguir / Me gusta de negocios (v1.6.0): un cliente sigue a un negocio
-- o le da me gusta; cada par (negocio, cuenta) aparece una sola vez.
CREATE TABLE IF NOT EXISTS business_follows (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id INTEGER NOT NULL, account_id INTEGER NOT NULL,
  created_at TEXT DEFAULT (datetime('now')),
  UNIQUE(business_id, account_id)
);
CREATE TABLE IF NOT EXISTS business_likes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id INTEGER NOT NULL, account_id INTEGER NOT NULL,
  created_at TEXT DEFAULT (datetime('now')),
  UNIQUE(business_id, account_id)
);
-- Fotos del negocio (v1.6.0): galería aparte de la portada (photo).
CREATE TABLE IF NOT EXISTS business_photos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id INTEGER NOT NULL, image TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now'))
);
-- Publicidad subida por el negocio (v1.6.3): la dueña sube imagen +
-- texto corto; desde v1.6.8 queda 'aprobado' desde ahorita (sin
-- revisión) y sale en su propio perfil; si el negocio es Premium,
-- también en toda la app. ads_id enlaza el anuncio del carrusel.
-- Reclamos de pago por transferencia (v1.9.2): "Ya hice la
-- transferencia" SOLO registra el reclamo PENDIENTE; la suscripción
-- (chofer o Premium de negocio) la activa únicamente el administrador
-- desde su panel. Nada se activa solo.
CREATE TABLE IF NOT EXISTS payment_claims (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL, driver_id INTEGER, business_id INTEGER,
  account_id INTEGER, plan TEXT, price REAL,
  status TEXT DEFAULT 'pendiente',
  created_at TEXT DEFAULT (datetime('now')), resolved_at TEXT
);
-- Colecciones de productos (v1.9.3): entidades REALES y persistentes.
-- Una colección existe si la dueña la creó directo en Colecciones o
-- al subir/editar un producto con un nombre nuevo; aunque quede vacía
-- sigue existiendo (encabezado en Colecciones + opción en el alta).
CREATE TABLE IF NOT EXISTS business_collections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id INTEGER NOT NULL, name TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now')),
  UNIQUE(business_id, name)
);
-- v1.10.1: avisos en la app para la dueña (visitas a su negocio).
-- visitor_key SOLO para el tope anti-spam (1 por visitante+negocio
-- por hora); nunca se devuelve a la dueña (el texto dice 'Alguien').
CREATE TABLE IF NOT EXISTS owner_notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_account_id INTEGER NOT NULL, business_id INTEGER NOT NULL,
  type TEXT NOT NULL DEFAULT 'visit', title TEXT NOT NULL, body TEXT NOT NULL,
  visitor_key TEXT, read_at TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_owner_notif_owner ON owner_notifications (owner_account_id, id DESC);
-- v1.10.20: notificaciones del administrador (ahora o programadas).
CREATE TABLE IF NOT EXISTS admin_notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL, body TEXT NOT NULL,
  audience TEXT NOT NULL DEFAULT 'todos',
  account_ids TEXT,
  scheduled_at TEXT,
  status TEXT NOT NULL DEFAULT 'pendiente',
  recipients INTEGER DEFAULT 0,
  created_by INTEGER,
  created_at TEXT DEFAULT (datetime('now')),
  sent_at TEXT
);
-- v1.10.4: promoción cita = viaje/mandado $30. Una fila por
-- (cuenta, negocio) PARA SIEMPRE (UNIQUE): si la cita se cancela antes
-- de usar el crédito, la fila pasa a 'revoked' y se REUSA si el cliente
-- gana otra vez con una cita aceptada después; si ya se usó ('used'),
-- nunca vuelve a ganar en ese negocio.
CREATE TABLE IF NOT EXISTS promo_credits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL, passenger_id INTEGER,
  business_id INTEGER NOT NULL, appointment_id INTEGER,
  amount INTEGER DEFAULT 30,
  status TEXT DEFAULT 'available',
  request_id INTEGER,
  created_at TEXT DEFAULT (datetime('now')), used_at TEXT,
  UNIQUE(account_id, business_id)
);
CREATE INDEX IF NOT EXISTS idx_promo_credits_account ON promo_credits (account_id, status);
CREATE TABLE IF NOT EXISTS business_ads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id INTEGER NOT NULL, image TEXT NOT NULL, text TEXT,
  status TEXT DEFAULT 'pendiente', ads_id INTEGER,
  created_at TEXT DEFAULT (datetime('now'))
);
`);
// Migración para bases creadas antes de estos campos (no falla si ya existen).
function addCol(table, col, def) {
  try { db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`); } catch (e) { /* ya existe */ }
}
addCol('drivers', 'is_blocked', 'INTEGER DEFAULT 0');
addCol('drivers', 'subscription_start', 'TEXT');
addCol('requests', 'price_improved', 'INTEGER DEFAULT 0');
addCol('requests', 'previous_price', 'REAL');
addCol('requests', 'republished_at', 'TEXT');
addCol('drivers', 'block_reason', 'TEXT');
addCol('drivers', 'blocked_at', 'TEXT');
addCol('drivers', 'status', "TEXT DEFAULT 'pendiente'");
addCol('drivers', 'reject_reason', 'TEXT'); // v1.5.0: motivo del rechazo de la solicitud (lo ve el chofer para corregir y reenviar)
addCol('ads', 'business_id', 'INTEGER');
addCol('ads', 'label', 'TEXT');
addCol('ads', 'entries', 'TEXT');
// v1.4.30: la segunda imagen del anuncio (banner horizontal del panel
// de Negocios). Al crear la columna, los anuncios que ya existen copian
// su imagen vertical como banner, para que no desaparezcan del carrusel
// hasta que el admin los vuelva a subir en horizontal. Solo se hace esa
// vez: en los arranques siguientes la columna ya existe y no se toca nada.
(function addBannerImageCol(){
  try {
    const cols = db.prepare(`PRAGMA table_info(ads)`).all().map(c=>c.name);
    if (!cols.includes('banner_image')) {
      db.exec(`ALTER TABLE ads ADD COLUMN banner_image TEXT`);
      db.exec(`UPDATE ads SET banner_image = image WHERE image IS NOT NULL AND image <> ''`);
    }
  } catch (e) { /* si falla, el anuncio sigue con su imagen vertical */ }
})();
// Choferes registrados antes de v1.3.5 (sin estado): ya estaban activos,
// quedan aprobados; solo los nuevos nacen PENDIENTES.
db.exec(`UPDATE drivers SET status='aprobado' WHERE status IS NULL OR status=''`);
addCol('requests', 'recipient_phone', 'TEXT');
addCol('requests', 'recipient_name', 'TEXT'); // v1.4.34: nombre de quien recibe (Enviar)
addCol('requests', 'order_payment', 'TEXT'); // v1.4.34: 'pagado' | 'por_pagar' (Enviar)
addCol('requests', 'order_amount', 'REAL DEFAULT 0'); // v1.4.34: efectivo que el chofer lleva para recoger el mandado
addCol('requests', 'items_json', 'TEXT');
addCol('requests', 'stops_json', 'TEXT');
addCol('requests', 'extra_stops', 'INTEGER DEFAULT 0');
addCol('requests', 'vehicle', 'TEXT');
addCol('requests', 'passenger_count', 'INTEGER DEFAULT 1'); // v1.4.48: cuántas personas van en el viaje (1/2/3; mandados siempre 1)
addCol('requests', 'trip_started_at', 'TEXT');
addCol('requests', 'finished_at', 'TEXT');
addCol('requests', 'accepted_at', 'TEXT'); // v1.4.91 (detalle 5/6): cuándo aceptó el chofer el mandado (regla de 30 min)
addCol('passengers', 'free_trips', 'INTEGER DEFAULT 0'); // v1.4.67: viajes gratis ganados por recomendación (se gastan al terminar el viaje gratis)
addCol('requests', 'is_free_trip', 'INTEGER DEFAULT 0'); // v1.4.67: viaje gratis — solo lo hace el chofer del dueño
// Duración de la cita en minutos (copia de la duración del servicio al
// reservar; las citas viejas sin este campo usan la del servicio o 60).
addCol('business_appointments', 'duration_minutes', 'INTEGER');
// v1.8.3: recordatorios de citas confirmadas — un día antes y media
// hora antes (checkAppointmentReminders). 0 = aún no enviado.
addCol('business_appointments', 'reminder_day_sent', 'INTEGER DEFAULT 0');
addCol('business_appointments', 'reminder_30min_sent', 'INTEGER DEFAULT 0');
addCol('business_appointments', 'reminder_2h_sent', 'INTEGER DEFAULT 0'); // v1.10.20: recordatorio 2 h antes
addCol('business_appointments', 'reject_reason', 'TEXT'); // v1.10.20: motivo al rechazar la cita
// v1.10.13: la cita se puede agendar con el negocio cerrado AHORA
// (para un horario futuro); esta marca guarda que se envió cerrado
// para decirle a la clienta que se confirmará cuando abra.
addCol('business_appointments', 'booked_while_closed', 'INTEGER DEFAULT 0');
addCol('business_appointments', 'hidden_by_client', 'INTEGER DEFAULT 0'); // v1.10.20: cliente borra cita concluida de SU lista
addCol('business_appointments', 'hidden_by_owner', 'INTEGER DEFAULT 0'); // v1.10.20: dueña borra cita concluida de SU agenda
addCol('owner_notifications', 'link_target', 'TEXT'); // v1.10.21: destino al tocar (agenda|mis_citas|pedidos|mi_pedido|negocio|viajes|avisos)
addCol('owner_notifications', 'link_id', 'INTEGER'); // v1.10.21: id del negocio/cita/pedido destino
addCol('admin_notifications', 'link_target', 'TEXT'); // v1.10.21: enlace opcional negocio|viajes|mandados
addCol('admin_notifications', 'link_id', 'INTEGER');
addCol('businesses', 'category', 'TEXT');
addCol('businesses', 'colony', 'TEXT');
addCol('businesses', 'schedule', 'TEXT');
addCol('businesses', 'logo', 'TEXT'); // v1.6.0: logo redondo del perfil (aparte de la portada photo)
addCol('business_products', 'section', 'TEXT'); // v1.6.0: apartado del menú (Ej. Tacos, Bebidas)
addCol('business_products', 'sizes', 'TEXT'); // v1.9.4 tallas; v1.9.5: columna sin uso (las tallas van en la descripción)
addCol('business_services', 'section', 'TEXT'); // v1.6.0: apartado de servicios
addCol('businesses', 'style', 'TEXT'); // v1.7.4: estilo del perfil ('restaurante' | 'bazar' | 'citas' | 'unas'; NULL = diseño genérico actual)
addCol('businesses', 'accent_color', 'TEXT'); // v1.8.6: tono del perfil de citas/uñas (NULL = tono por defecto del estilo)
addCol('businesses', 'open_manual_at', 'TEXT'); // v1.8.7: cuándo se puso el abierto/cerrado manual (NULL = fila vieja; manda el horario)
addCol('businesses', 'lat', 'REAL'); // v1.8.9: pin exacto del negocio en el mapa (NULL = sin pin; manda la colonia)
addCol('businesses', 'lng', 'REAL'); // v1.8.9: longitud del pin exacto del negocio
addCol('businesses', 'delivery_fee', 'REAL DEFAULT 20');
addCol('business_ads', 'format', "TEXT DEFAULT 'horizontal'"); // v1.6.4: 'vertical' | 'horizontal' | 'video'
addCol('business_ads', 'scope', "TEXT DEFAULT 'app'"); // v1.6.4: 'propio' (solo su perfil, gratis) | 'app' (toda la app, Premium)
addCol('business_ads', 'video', 'TEXT');
addCol('business_ads', 'entries', 'TEXT'); // v1.10.14: superficies del flotante vertical (home/viajes/negocios/mandados) // v1.6.4: video del anuncio (data URL) cuando format='video'
addCol('ads', 'format', 'TEXT'); // v1.6.4: formato ('vertical'|'horizontal'|'video'; NULL = horizontal viejo)
addCol('ads', 'video', 'TEXT'); // v1.6.4: video del anuncio (data URL) cuando format='video'
addCol('businesses', 'views', 'INTEGER DEFAULT 0');
addCol('business_products', 'available', 'INTEGER DEFAULT 1');
addCol('business_products', 'description', 'TEXT');
addCol('business_services', 'available', 'INTEGER DEFAULT 1');
addCol('business_services', 'description', 'TEXT');
// (v1.9.3) Los apartados que los productos ya traían se vuelven
// colecciones persistentes (si se borra el último producto, la
// colección no desaparece).
try { db.exec(`INSERT OR IGNORE INTO business_collections (business_id, name)
  SELECT business_id, TRIM(section) FROM business_products
  WHERE section IS NOT NULL AND TRIM(section) <> ''
  GROUP BY business_id, TRIM(section)`); } catch (e) { /* tabla nueva en bases viejas */ }
// v1.10.16 (una sola vez): anuncios del ADMIN guardados con el
// centinela '__no_home' por clientes viejos sin casilla Inicio (la
// vertical de Valmar subida desde el panel) vuelven a rotar en
// Inicio. Solo filas sin enlace en business_ads (las de la dueña no
// se tocan) y solo esta vez: si el admin lo apaga con el cliente
// nuevo (home_explicit), queda apagado.
try {
  const migHome16 = db.prepare(`SELECT value FROM admin_state WHERE key='mig_home_admin_ads_11016'`).get();
  if (!migHome16) {
    const rowsMig16 = db.prepare(`SELECT id, entries FROM ads WHERE entries LIKE '%__no_home%'
      AND id NOT IN (SELECT ads_id FROM business_ads WHERE ads_id IS NOT NULL)`).all();
    for (const rMig16 of rowsMig16) {
      try { const eMig16 = JSON.parse(rMig16.entries || '[]').filter(x => x !== '__no_home');
        db.prepare('UPDATE ads SET entries=? WHERE id=?').run(JSON.stringify(eMig16), rMig16.id); } catch (e) {}
    }
    db.prepare(`INSERT OR REPLACE INTO admin_state (key, value) VALUES ('mig_home_admin_ads_11016', '1')`).run();
  }
} catch (e) { /* base vieja sin admin_state/ads todavía */ }
// v1.10.19 (una sola vez): los anuncios de negocio guardaron 'home'
// de antes (la dueña/el panel viejo lo mandaba); se quita para que
// Inicio quede apagado por defecto. Después, 'home' guardado en un
// anuncio de negocio = el admin lo palomeó en Editar (override).
try {
  const migBizHome19 = db.prepare(`SELECT value FROM admin_state WHERE key='mig_biz_home_11019'`).get();
  if (!migBizHome19) {
    const stripHome19 = (rows, table) => { for (const r of rows) {
      try { const e = JSON.parse(r.entries || '[]').filter(x => x !== 'home');
        if (!e.includes('__no_home')) e.push('__no_home');
        db.prepare('UPDATE ' + table + ' SET entries=? WHERE id=?').run(JSON.stringify(e), r.id); } catch (err) {} } };
    stripHome19(db.prepare(`SELECT id, entries FROM ads WHERE business_id IS NOT NULL
      OR id IN (SELECT ads_id FROM business_ads WHERE ads_id IS NOT NULL)`).all(), 'ads');
    stripHome19(db.prepare('SELECT id, entries FROM business_ads').all(), 'business_ads');
    db.prepare(`INSERT OR REPLACE INTO admin_state (key, value) VALUES ('mig_biz_home_11019', '1')`).run();
  }
} catch (e) { /* base vieja sin admin_state/ads todavía */ }
// v1.10.26 (una sola vez): REVIERTE la migración v1.10.25. El dueño
// confirmó (2026-12-12) que Mandados está bloqueado A PROPÓSITO desde
// el administrador; Negocios sí está abierto a los clientes. Se
// restaura ese estado una vez; después el admin manda desde el panel.
try {
  const migRestore26 = db.prepare(`SELECT value FROM admin_state WHERE key='mig_sections_restore_11026'`).get();
  if (!migRestore26) {
    db.prepare(`INSERT OR REPLACE INTO admin_state (key, value) VALUES ('negocios_locked', '0')`).run();
    db.prepare(`INSERT OR REPLACE INTO admin_state (key, value) VALUES ('mandados_locked', '1')`).run();
    db.prepare(`INSERT OR REPLACE INTO admin_state (key, value) VALUES ('mig_sections_restore_11026', '1')`).run();
  }
} catch (e) { /* base vieja sin admin_state todavía */ }
addCol('business_orders', 'delivery_zone', 'TEXT');
addCol('business_orders', 'delivery_address', 'TEXT');
addCol('business_orders', 'payment_method', 'TEXT');
addCol('business_orders', 'note', 'TEXT');
addCol('business_orders', 'delivery_lat', 'REAL'); // v1.10.27 wizard pedido
addCol('business_orders', 'delivery_lng', 'REAL');
addCol('business_orders', 'delivery_km', 'REAL');
addCol('business_orders', 'request_id', 'INTEGER'); // mandado despachado a choferes
addCol('requests', 'business_order_id', 'INTEGER');
addCol('business_orders', 'dispatch_retries', 'INTEGER DEFAULT 0'); // v1.10.28 re-búsquedas de chofer
addCol('business_orders', 'cancel_reason', 'TEXT'); // sin_respuesta
addCol('business_orders', 'own_delivery', 'INTEGER DEFAULT 0'); // enviado por cuenta del negocio
addCol('business_orders', 'group_id', 'INTEGER'); // v1.10.48 envío agrupado (request_id compartido)
addCol('business_orders', 'group_stop', 'INTEGER');
addCol('requests', 'group_orders_json', 'TEXT'); // paradas del envío agrupado
addCol('business_orders', 'hidden_by_client', 'INTEGER DEFAULT 0'); // v1.10.29 cliente borra pedido concluido de su lista
addCol('business_orders', 'prep_minutes', 'INTEGER'); // v1.10.29 tiempo de preparacion elegido al aceptar (20/30/40/50/60, base 30)
addCol('business_orders', 'accepted_at', 'TEXT');
addCol('business_orders', 'ready_at', 'TEXT');
// Correo verificado (v1.4.17): 1 si la cuenta llegó por código de correo o
// por Google; las cuentas viejas quedan en 0 (su correo no se verificó).
addCol('accounts', 'email_verified', 'INTEGER DEFAULT 0');
addCol('accounts', 'facebook_id', 'TEXT'); // v1.10.41: id de Facebook enlazado (entrar con Facebook)
addCol('accounts', 'status', "TEXT DEFAULT 'activo'"); // v1.4.30: 'activo' | 'suspendido' | 'bloqueado' (Administrar pasajeros)
addCol('accounts', 'suspend_reason', 'TEXT'); // v1.4.30: motivo de la suspensión (opcional); se borra al reactivar
addCol('businesses', 'promo_cita_30', 'INTEGER DEFAULT 0'); // v1.10.4: promo cita $30 en este negocio (la prende el admin, dura UN MES)
addCol('businesses', 'promo_cita_30_until', 'TEXT'); // v1.10.4: hasta cuándo dura la promo (activación + 30 días); vencida ya no otorga créditos nuevos
addCol('businesses', 'free_delivery', 'INTEGER DEFAULT 0'); // v1.10.50: colaboración envío gratis (la prende el admin, dura UN MES)
addCol('businesses', 'free_delivery_until', 'TEXT'); // v1.10.50: vigencia de la colaboración envío gratis
addCol('business_orders', 'free_delivery', 'INTEGER DEFAULT 0'); // v1.10.50: pedido con envío gratis para el cliente
addCol('business_orders', 'business_pays_delivery', 'REAL DEFAULT 0'); // v1.10.50: lo que el negocio le paga al chofer por el envío
addCol('requests', 'promo_credit_id', 'INTEGER'); // v1.10.4: crédito de promo cita apartado/usado en este servicio
addCol('requests', 'promo_discount', 'REAL'); // v1.10.4: lo que cubre SanFerGo (min($30, precio))
addCol('requests', 'client_pays', 'REAL'); // v1.10.4: lo que paga el cliente (precio - descuento; el sobrante NO se guarda)
addCol('requests', 'cancel_reason', 'TEXT'); // v1.10.8: 'sin_chofer' = expiró a los 15 min buscando
addCol('requests', 'expired_at', 'TEXT'); // v1.10.8: cuándo expiró buscando
addCol('drivers', 'last_seen_at', 'TEXT'); // v1.10.10: último latido de presencia del chofer (UTC 'YYYY-MM-DD HH:MM:SS', como datetime('now'))
addCol('businesses', 'default_section_label', 'TEXT');
addCol('businesses', 'bank_name', 'TEXT'); // v1.10.30 datos de transferencia del negocio
addCol('businesses', 'bank_clabe', 'TEXT'); // v1.10.30 CLABE 18 digitos
addCol('businesses', 'bank_holder', 'TEXT'); // v1.10.30 titular de la cuenta
addCol('business_orders', 'prep_no_driver_warned', 'INTEGER DEFAULT 0');
addCol('accounts', 'streak_count', 'INTEGER DEFAULT 0'); // v1.10.33 racha diaria
addCol('accounts', 'streak_last_period', 'TEXT'); // periodo mediodia-mediodia YYYY-MM-DD
addCol('accounts', 'streak_cycle', 'TEXT'); // ciclo mensual YYYY-MM
addCol('promo_credits', 'source', "TEXT DEFAULT 'cita'"); // cita | racha
addCol('promo_credits', 'streak_day', 'INTEGER');
addCol('business_orders', 'promo_credit_id', 'INTEGER'); // v1.10.33 descuento al envio
addCol('business_orders', 'promo_discount', 'REAL DEFAULT 0');
addCol('accounts', 'streak_frame', 'TEXT'); // v1.10.33 marco de perfil racha: bronce|plata|oro|diamante
addCol('businesses', 'streak_ads_until', 'TEXT'); // v1.10.33 publicidad app-wide por racha del dueno // v1.10.30 aviso 10 min antes sin chofer // v1.10.12: nombre personalizado del apartado general (sin apartado); NULL = el de siempre según estilo (Platos Populares / Otros productos)
// v1.10.9: avisos manuales por WhatsApp del supervisor (admin) a un
// chofer por una solicitud en espera. Solo registro para no avisar dos
// veces; el mensaje lo manda el admin a mano desde su WhatsApp.
db.exec(`CREATE TABLE IF NOT EXISTS admin_wa_notices (
  request_id INTEGER NOT NULL, driver_id INTEGER NOT NULL,
  notified_at TEXT DEFAULT (datetime('now')),
  PRIMARY KEY(request_id, driver_id))`);
// v1.10.12: aviso manual por WhatsApp del admin al DUEÑO de un negocio
// (Administrador → Negocios, botón "Mandar WhatsApp al dueño"). Solo
// registro para mostrar "✅ mensaje enviado HH:MM" y no repetir sin
// querer; el mensaje lo manda el admin a mano desde su WhatsApp.
db.exec(`CREATE TABLE IF NOT EXISTS admin_business_wa_notices (
  business_id INTEGER PRIMARY KEY,
  notified_at TEXT DEFAULT (datetime('now')))`);
// v1.10.22: "¿Tienes prisa? Notifica a un chofer ahora mismo" — el
// pasajero en espera le manda WhatsApp a mano a un chofer de la lista
// de 5. Solo registro por solicitud+chofer para el estado "avisado" y
// el cooldown de 5 min; el mensaje lo manda el pasajero desde su
// WhatsApp (nada se envía solo).
db.exec(`CREATE TABLE IF NOT EXISTS passenger_wa_notices (
  request_id INTEGER NOT NULL, driver_id INTEGER NOT NULL,
  notified_at TEXT DEFAULT (datetime('now')),
  PRIMARY KEY(request_id, driver_id))`);
// v1.10.5: índices para las listas del admin (y consultas frecuentes).
// CREATE INDEX IF NOT EXISTS: en bases viejas se crean al arrancar, en
// las nuevas ya existen y no pasa nada. Van DESPUÉS de los addCol para
// que todas las columnas referenciadas ya existan.
db.exec(`
CREATE INDEX IF NOT EXISTS idx_drivers_status ON drivers (status);
CREATE INDEX IF NOT EXISTS idx_businesses_status ON businesses (status);
CREATE INDEX IF NOT EXISTS idx_requests_kind_created ON requests (kind, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_requests_driver ON requests (driver_id);
CREATE INDEX IF NOT EXISTS idx_requests_passenger ON requests (passenger_id);
CREATE INDEX IF NOT EXISTS idx_accounts_passenger ON accounts (passenger_id);
CREATE INDEX IF NOT EXISTS idx_accounts_driver ON accounts (driver_id);
CREATE INDEX IF NOT EXISTS idx_payment_claims_driver ON payment_claims (kind, status, driver_id);
CREATE INDEX IF NOT EXISTS idx_payment_claims_business ON payment_claims (kind, status, business_id);
CREATE INDEX IF NOT EXISTS idx_promo_credits_business_status ON promo_credits (business_id, status);
CREATE INDEX IF NOT EXISTS idx_business_products_business ON business_products (business_id);
CREATE INDEX IF NOT EXISTS idx_business_services_business ON business_services (business_id);
CREATE INDEX IF NOT EXISTS idx_business_photos_business ON business_photos (business_id);
CREATE INDEX IF NOT EXISTS idx_business_ads_business ON business_ads (business_id);
CREATE INDEX IF NOT EXISTS idx_ads_active ON ads (active);
`);

// ---- Cuentas e inicio de sesión (desde v1.2.0) ----
// Contraseñas con scrypt (nunca en texto plano). La sesión es un token
// aleatorio guardado en el servidor; el cliente lo guarda en localStorage.
function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  return { salt, hash: crypto.scryptSync(pw, salt, 64).toString('hex') };
}
function verifyPassword(pw, salt, hash) {
  try {
    const h = crypto.scryptSync(pw, salt, 64);
    const stored = Buffer.from(hash, 'hex');
    return h.length === stored.length && crypto.timingSafeEqual(h, stored);
  } catch (e) { return false; }
}
function cleanPhone(p) {
  const d = String(p || '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('52')) return d.slice(2);
  return d;
}
function cleanEmail(e) { return String(e || '').trim().toLowerCase(); }
function cleanUsername(u) { return String(u || '').trim().toLowerCase(); }
function publicAccount(a) {
  if (!a) return null;
  return { id: a.id, name: a.name, username: a.username, phone: a.phone, email: a.email, email_verified: a.email_verified ? 1 : 0, role: a.role, status: a.status || 'activo', suspend_reason: a.suspend_reason || null, passenger_id: a.passenger_id, driver_id: a.driver_id, streak_frame: a.streak_frame || null, created_at: a.created_at };
}
// v1.4.30: el mensaje de rechazo al entrar con la cuenta suspendida
// incluye el motivo cuando el admin escribió uno.
function suspendedMessage(a){
  return 'Tu cuenta está suspendida.' + (a.suspend_reason ? ' Motivo: ' + a.suspend_reason : '') + ' Contacta al administrador.';
}
function accountFromToken(token) {
  if (!token) return null;
  const s = db.prepare('SELECT * FROM sessions WHERE token=?').get(String(token));
  if (!s) return null;
  return db.prepare('SELECT * FROM accounts WHERE id=?').get(s.account_id) || null;
}
function findAccountByIdentifier(idf) {
  const s = String(idf || '').trim();
  if (!s) return null;
  let a = db.prepare('SELECT * FROM accounts WHERE username=?').get(cleanUsername(s));
  if (a) return a;
  const ph = cleanPhone(s);
  if (ph.length === 10) a = db.prepare('SELECT * FROM accounts WHERE phone=?').get(ph);
  if (a) return a;
  const em = cleanEmail(s);
  if (em.includes('@')) a = db.prepare('SELECT * FROM accounts WHERE email=?').get(em);
  return a || null;
}
function newSession(accountId) {
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions (token, account_id) VALUES (?,?)').run(token, accountId);
  return token;
}
// ---- Verificación por correo (v1.4.17) ----
// El código es de 6 dígitos, se guarda solo su hash SHA-256, vence en 10
// minutos y se agota a los 5 intentos fallidos. Se manda con la API HTTP de
// Resend (fetch global, sin dependencias nuevas). Costura de pruebas: con
// RESEND_API_KEY='test' no sale ningún correo real y el endpoint devuelve
// el código en test_code para que la suite lo verifique; con una llave real
// (re_...) ese campo nunca aparece.
function hashEmailCode(code) { return crypto.createHash('sha256').update(String(code)).digest('hex'); }
async function sendEmailCode(email, code) {
  if (RESEND_API_KEY === 'test') return { ok: true, test: true };
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Authorization': 'Bearer ' + RESEND_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: RESEND_FROM,
      to: [email],
      subject: 'Tu código de SanFerGo: ' + code,
      html: '<p>Tu código de verificación de SanFerGo es:</p><p style="font-size:28px;font-weight:800;letter-spacing:4px">' + code + '</p><p>Es válido por 10 minutos. Si no pediste este código, ignora este correo.</p>'
    })
  });
  if (!r.ok) { const t = await r.text().catch(() => ''); throw new Error('Resend ' + r.status + ' ' + t.slice(0, 120)); }
  return { ok: true };
}
function emailCodeEnabled() { return !!RESEND_API_KEY; }
// Cuenta de administrador pre-registrada (temporal: admin / admin).
// El dueño la usa para entrar al panel y hacer pruebas; luego se cambia
// por una contraseña segura.
(function seedAdmin() {
  const existing = db.prepare('SELECT id FROM accounts WHERE username=?').get('admin');
  if (!existing) {
    const { salt, hash } = hashPassword('admin');
    db.prepare(`INSERT INTO accounts (name, username, phone, email, password_salt, password_hash, role)
      VALUES ('Administrador','admin',NULL,NULL,?,?,'admin')`).run(salt, hash);
  }
})();

// ---- Lugares de San Fernando, Chiapas (16 destinos) ----
// Centro y Parque: verificados. Guerrero (calle Vicente Guerrero), Clínica
// (Clínica San Luis) y Centro de Salud: geocodificados. Arco, Madero y
// Las Isabeles: puntos GPS reales de viajes del usuario. El resto son
// puntos distintos colocados alrededor del pueblo; si alguno queda mal,
// se corrige en este archivo (PLACES). Guerrero, Copalar y Terrero Copalar
// son tres lugares DIFERENTES.
const PLACES = [
  { name: 'Centro', lat: 16.87137, lng: -93.20652 },
  { name: 'Parque', lat: 16.87137, lng: -93.20652 },
  { name: 'Mercado', lat: 16.87018, lng: -93.20777 },
  { name: 'Arco', lat: 16.86361, lng: -93.20406 },
  { name: 'Madero', lat: 16.87291, lng: -93.21374 },
  { name: 'Copalar', lat: 16.87814, lng: -93.21507 },
  { name: 'Terrero Copalar', lat: 16.88198, lng: -93.21669 },
  { name: 'Guerrero', lat: 16.85186, lng: -93.21825 },
  { name: 'La Esperanza', lat: 16.99724, lng: -93.25035 },
  { name: 'La Gloria', lat: 16.87676, lng: -93.224 },
  { name: 'Progreso Centro', lat: 16.87737, lng: -93.22214 },
  { name: 'Progreso Buenos Aires', lat: 16.87597, lng: -93.2241 },
  { name: 'Progreso Loma Bonita', lat: 16.87737, lng: -93.22214 },
  { name: 'Clínica', lat: 16.87544, lng: -93.20871 },
  { name: 'Barrio de Guadalupe', lat: 16.87838, lng: -93.20799 },
  { name: 'Las Isabeles', lat: 16.86538, lng: -93.20338 },
  { name: 'El Progreso', lat: 16.87737, lng: -93.22214 },
  { name: 'Valle Bonito', lat: 16.83113, lng: -93.18749 },
  { name: 'Benito Juárez', lat: 16.88306, lng: -93.18842 },
  { name: 'Miguel Hidalgo', lat: 16.86515, lng: -93.23672 },
  { name: 'Vicente Guerrero', lat: 16.85186, lng: -93.21825 },
];

// ---- Negocios y lugares con nombre (rótulos del mapa al marcar punto) ----
// Nombres y coordenadas reales del registro de lugares de Meta (búsquedas
// local-search 2026-11-21, solo negocios activos): farmacias, carnicerías,
// Centro de Salud, Parque Central, Mercado Municipal y Arco de bienvenida.
// Registro completo portado de la app real (v1.4.0, data.ts
// MAP_REFERENCE_POINTS): 12 lugares + 30 negocios con nombre y coordenadas
// del registro de lugares de Meta, más 6 extras que solo tenía la web.
// 'lugar' = referencia grande; 'negocio' = tienda. Las zonas (colonias)
// NO van aquí: salen de PLACES como rótulos de zona.
const LANDMARKS = [
  { name: 'Parque Central', lat: 16.87137, lng: -93.20652, kind: 'lugar' },
  { name: 'Mercado Municipal', lat: 16.86945, lng: -93.20768, kind: 'lugar' },
  { name: 'Presidencia Municipal', lat: 16.87173, lng: -93.20635, kind: 'lugar' },
  { name: 'Parroquia de San Fernando', lat: 16.87162, lng: -93.20606, kind: 'lugar' },
  { name: 'Biblioteca Municipal', lat: 16.87222, lng: -93.20605, kind: 'lugar' },
  { name: 'Clínica · Centro de Salud', lat: 16.87544, lng: -93.20871, kind: 'lugar' },
  { name: 'Arco de bienvenida', lat: 16.86361, lng: -93.20406, kind: 'lugar' },
  { name: 'Gasolinera Pemex', lat: 16.86342, lng: -93.20379, kind: 'lugar' },
  { name: 'Escuela Primaria Niños Héroes', lat: 16.87944, lng: -93.21611, kind: 'lugar' },
  { name: 'Escuela Primaria Miguel Hidalgo', lat: 16.87501, lng: -93.20585, kind: 'lugar' },
  { name: 'Iglesia Nacional Presbiteriana', lat: 16.87187, lng: -93.20534, kind: 'lugar' },
  { name: 'Iglesia Bethel', lat: 16.88163, lng: -93.18854, kind: 'lugar' },
  { name: 'Farmacias Similares', lat: 16.87026, lng: -93.20711, kind: 'negocio' },
  { name: 'Farmacia Sagrado Corazón', lat: 16.87046, lng: -93.20676, kind: 'negocio' },
  { name: 'Farmacia Santa Cecilia', lat: 16.87113, lng: -93.20687, kind: 'negocio' },
  { name: 'Farmacia HC', lat: 16.87701, lng: -93.21426, kind: 'negocio' },
  { name: 'Abarrotes Castillejos', lat: 16.87025, lng: -93.20678, kind: 'negocio' },
  { name: 'Abarrotes Carolina', lat: 16.86906, lng: -93.20691, kind: 'negocio' },
  { name: 'Abarrotes La Pasadita', lat: 16.86977, lng: -93.20385, kind: 'negocio' },
  { name: 'Abarrotes Gaelito', lat: 16.86718, lng: -93.20367, kind: 'negocio' },
  { name: 'Abarrotes Ariadnita', lat: 16.87192, lng: -93.20362, kind: 'negocio' },
  { name: 'Tiendas Wallis Hogar', lat: 16.8707, lng: -93.20777, kind: 'negocio' },
  { name: 'Tienda Doña Isabel', lat: 16.88203, lng: -93.18776, kind: 'negocio' },
  { name: 'Frutas y Verduras El Huerto', lat: 16.87068, lng: -93.20658, kind: 'negocio' },
  { name: 'Panificadora La Hojaldra', lat: 16.8709, lng: -93.20736, kind: 'negocio' },
  { name: 'Panadería El Hornito', lat: 16.87832, lng: -93.21532, kind: 'negocio' },
  { name: "Pastelería D'lilis", lat: 16.87436, lng: -93.20814, kind: 'negocio' },
  { name: 'Repostería Mi Esperanza', lat: 16.87094, lng: -93.20803, kind: 'negocio' },
  { name: 'Carnicería Progreso', lat: 16.87705, lng: -93.22162, kind: 'negocio' },
  { name: 'Carnicería La Central', lat: 16.86983, lng: -93.20729, kind: 'negocio' },
  { name: 'Carnicería San Fernando', lat: 16.87037, lng: -93.20785, kind: 'negocio' },
  { name: 'Pakjo Matza Pizzas y Café', lat: 16.87121, lng: -93.20699, kind: 'negocio' },
  { name: 'Restaurante Costa Azul', lat: 16.85707, lng: -93.20278, kind: 'negocio' },
  { name: 'Las Kekas Sanfer', lat: 16.85595, lng: -93.20157, kind: 'negocio' },
  { name: 'Motorepuestos San Fernando', lat: 16.87135, lng: -93.20809, kind: 'negocio' },
  { name: 'Refaccionaria Castañón', lat: 16.87069, lng: -93.20644, kind: 'negocio' },
  { name: 'Tienda Naturista Yerbabuena', lat: 16.8704, lng: -93.20736, kind: 'negocio' },
  { name: 'Laboratorio Kapa', lat: 16.87056, lng: -93.20597, kind: 'negocio' },
  { name: 'Consultorio Médico Paniagua', lat: 16.87075, lng: -93.20865, kind: 'negocio' },
  { name: 'Hotel-Posada Gran Rally', lat: 16.87066, lng: -93.20544, kind: 'negocio' },
  { name: 'Chiapas Hotel Express', lat: 16.86465, lng: -93.20389, kind: 'negocio' },
  { name: 'Flowers SF', lat: 16.87292, lng: -93.2119, kind: 'negocio' },
  // Extras que solo tenía la web (se conservan).
  { name: 'Farmacia del Super Descuento', lat: 16.870909, lng: -93.207935, kind: 'negocio' },
  { name: 'Farmacia San Agustín', lat: 16.8711, lng: -93.207283, kind: 'negocio' },
  { name: 'Carnicería Esperanzita', lat: 16.87026, lng: -93.207966, kind: 'negocio' },
  { name: 'Carnicería Gutiérrez', lat: 16.869432, lng: -93.207686, kind: 'negocio' },
  { name: 'Carnicería Pochi', lat: 16.870711, lng: -93.206417, kind: 'negocio' },
  { name: 'Carnicería San Diego', lat: 16.871694, lng: -93.209058, kind: 'negocio' },
];

// ---- Tarifa oficial (2026-11-20, validada en viajes reales del usuario) ----
// $10 de salida + $2.50 cada 300 m; esperando (parado, < ~5 km/h) $1.25/min
// (nunca distancia + espera a la vez); mínimo por viaje $20.
// Validado: 1.5 km = $22.50; 2.1 km = $27.50; 3.59 km + espera = $40.43.
// El usuario cobra $50 los viajes a colonias desde Centro; cuadra porque
// recoge un poco más arriba. NO cambiar la tarifa sin su orden.
const BASE_FARE = 10, PER_300M = 2.5, WAIT_PER_MIN = 1.25, MIN_TRIP = 20;
const MIN_MANDADO = 20; // v1.4.85: el mandado empieza en $20 (el viaje sigue en $20).
const MANDADO_EXTRA_STOP = 10;
const FREE_DAILY_LIMIT = 5, PREMIUM_MIN_PRICE = 80;
// v1.4.67: el viaje gratis por recomendación cubre hasta $30; si el viaje
// cuesta más, el pasajero paga la diferencia en efectivo al terminar.
const FREE_TRIP_COVER = 30;
// v1.4.67: el dueño de SanFerGo — solo el chofer enlazado a su cuenta
// (@thegrafferz10) hace los viajes gratis; a los demás choferes ni
// siquiera les aparecen en Recibir Viajes.
const OWNER_USERNAME = 'thegrafferz10';
// Suscripción en tres planes (v1.3.0):
// semanal $50/7 días, mensual $150/30 días, anual $500/365 días.
// Los días se SUMAN a una suscripción activa.
const SUB_PLANS = {
  weekly: { price: 50, days: 7, label: 'semanal' },
  monthly: { price: 150, days: 30, label: 'mensual' },
  yearly: { price: 500, days: 365, label: 'anual' },
};
// Paquete Premium de negocios (v1.3.5): $100 al mes (30 días), por
// transferencia con 'Ya hice la transferencia', igual que choferes. Los
// datos de la transferencia NO están configurados: la app dice que se
// pregunte por WhatsApp, nunca se inventa una CLABE.
// Gratis: SOLO un negocio por cuenta. Topes gratis puestos por el
// constructor (NO confirmados por el usuario, se dejan exactamente así):
// 10 productos, 10 servicios, 30 pedidos/citas al mes por negocio.
const BIZ_PREMIUM_PRICE = 100, BIZ_PREMIUM_DAYS = 30;
const FREE_BIZ_LIMIT = 1, FREE_BIZ_MAX_PRODUCTS = 10, FREE_BIZ_MAX_SERVICES = 10;
const FREE_BIZ_MAX_MONTHLY = 30;
// Envío de pedidos de negocios tipo 'entrega': en la prueba se usó $20
// (pendiente confirmar con el usuario). El pedido lleva productos y envío
// SIEMPRE separados; la entrega es un mandado normal que pide el negocio.
const BIZ_DELIVERY_FEE = 20;
const BIZ_TYPES = ['entrega', 'catalogo', 'citas'];
// (v1.9.7) Registro sin paso de tipo: 21 categorías y el tipo/estilo se
// derivan de la categoría (mismo mapa que el cliente). Un cliente viejo
// que mande type válido no se rompe: si la categoría es conocida manda
// el mapa; si no, se respeta el type recibido.
const BIZ_CAT_TYPE = {'Panadería':'entrega','Comida':'entrega','Tienda / Abarrotes':'entrega','Carnicería':'entrega','Frutas y Verduras':'entrega','Farmacia':'entrega','Uñas':'citas','Pestañas':'citas','Peluquería / Barbería':'citas','Belleza':'citas','Taller / Mecánico':'citas','Gimnasio':'citas','Bazar / Ropa':'catalogo','Ferretería':'catalogo','Papelería':'catalogo','Lavandería':'catalogo','Florería y Regalos':'catalogo','Mascotas':'catalogo','Celulares':'catalogo','Servicios y Oficios':'catalogo','Otro':'catalogo'};
const BIZ_CAT_STYLE = {'Uñas':'unas','Pestañas':'unas','Belleza':'unas','Peluquería / Barbería':'citas','Taller / Mecánico':'citas','Gimnasio':'citas'};
function bizTypeForCatSrv(c){ return BIZ_CAT_TYPE[c] || null; }
function bizStyleForCatSrv(c){ const t = bizTypeForCatSrv(c); return BIZ_CAT_STYLE[c] || (t==='entrega' ? 'restaurante' : t==='citas' ? 'citas' : 'bazar'); }
// v1.10.13: cambiar la categoría recalcula el tipo (pedidos/citas/
// catálogo). v1.10.45 (usuario): el tipo de perfil elegido entre
// los 4 (restaurante/bazar/citas/unas) y su configuración se
// RESPETAN aunque cambie la categoría; solo un negocio viejo sin
// estilo guardado toma el de la categoría nueva.
function bizApplyCategory(b, category){
  const cat = String(category || '').trim();
  const type = bizTypeForCatSrv(cat);
  if(!type) return null;
  const style = bizStyleOrNull(b.style) || bizStyleForCatSrv(cat);
  db.prepare('UPDATE businesses SET category=?, type=?, style=? WHERE id=?')
    .run(cat, type, style, b.id);
  return db.prepare('SELECT * FROM businesses WHERE id=?').get(b.id);
}
const BIZ_STYLES = ['restaurante', 'bazar', 'citas', 'unas']; // v1.7.4: estilos del perfil (NULL = diseño genérico actual)
function bizStyleOrNull(v){ const s = String(v || '').trim(); return BIZ_STYLES.includes(s) ? s : null; }
const BIZ_TONES = ['rosa', 'verde', 'azul', 'morado', 'naranja', 'rojo', 'dorado', 'negro']; // v1.8.6: tonos elegibles del perfil de citas/uñas
function bizToneOrNull(v){ const s = String(v || '').trim(); return BIZ_TONES.includes(s) ? s : null; }
const AD_ENTRIES = ['home', 'viajes', 'negocios', 'mandados']; // v1.10.14: Inicio también es superficie del flotante
const TRIP_STAGES = ['confirmado', 'en_camino', 'llego', 'en_viaje', 'finalizado'];
const MANDADO_STAGES = ['confirmado', 'en_camino', 'llego', 'recogido', 'comprado', 'en_viaje', 'entregado']; // como la app real (v1.4.0): sin 'a_recoger'; 'comprado' es v1.4.78 (ADD 3): el chofer ya compró en un "Quiero un mandado"
// v1.4.43 — flujo simplificado del chofer: al aceptar el servicio ya va
// automáticamente "en camino" (sin botón "Voy en camino"); "Ya estoy
// afuera" confirma la recogida y en viajes inicia el recorrido;
// "Ya voy en camino" sale hacia el destino; "Entregado"/"Llegué a destino"
// cierra. Las transiciones viejas (llego en viajes, recogido en mandados)
// se siguen aceptando: los servicios que ya iban en curso cuando llegó
// esta versión no se quedan atorados.
const STAGE_NEXT = {
  viaje: { confirmado: ['en_camino'], en_camino: ['llego', 'en_viaje'], llego: ['en_viaje'], en_viaje: ['finalizado'] },
  mandado: { confirmado: ['en_camino', 'comprado'], en_camino: ['llego', 'comprado'], llego: ['recogido', 'comprado', 'en_viaje'], recogido: ['en_viaje', 'entregado'], comprado: ['en_viaje', 'entregado'], en_viaje: ['entregado'] }, // v1.4.78: 'comprado' es el "Ya compré" de un "Quiero un mandado" (llego → comprado → en_viaje); v1.4.89: la pantalla de fase 1 del chofer en Quiero tiene UN solo botón "Ya tengo el pedido" en cualquier etapa de fase 1 (confirmado/en_camino/llego) y avanza directo a 'comprado' — Enviar NO puede llegar a 'comprado' porque /api/advance-stage lo bloquea con recipient_phone ('Este mandado no es de compras')
};

function haversineKm(a, b, c, d) {
  const R = 6371, rad = x => x * Math.PI / 180;
  const x = rad(c - a), y = rad(d - b);
  const h = Math.sin(x / 2) ** 2 + Math.cos(rad(a)) * Math.cos(rad(c)) * Math.sin(y / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
// Precio por distancia (sin espera, sin mínimo): $10 + $2.50 cada 300 m.
function fareFor(km) { return Math.round((BASE_FARE + (km / 0.3) * PER_300M) * 100) / 100; }
// Redondeo de precios (v1.3.1): los precios negociados solo se mueven de
// cinco en cinco. El sugerido sube al siguiente múltiplo de $5, con piso $20
// (estimado $17 o $18 → $20; $33 → $35; $30 se queda en $30). La tarifa
// del taxímetro (fareFor) NO cambia: su cobro final sigue exacto.
function roundUp5(x) { return Math.max(MIN_TRIP, Math.ceil(x / 5) * 5); }
function validNegotiatedPrice(p) { return Number.isFinite(p) && p >= MIN_TRIP && p <= 1000 && p % 5 === 0; }
// v1.4.78: el mandado tiene su propio mínimo ($30); la rejilla de $5 y el tope $1000 son los mismos.
function validNegotiatedPriceMandado(p) { return Number.isFinite(p) && p >= MIN_MANDADO && p <= 1000 && p % 5 === 0; }
// Mínimo por número de personas (v1.4.48, modelo B confirmado por el
// usuario): 1 persona $20, 2 personas $25, 3 personas $30. SOLO sube el
// mínimo; la tarifa NO cambia ($10 base + $2.50 cada 300 m + $1.25/min
// de espera). Sugerido = redondeo a $5 de max(tarifa, mínimo por
// personas): un viaje de $22/$25/$27 con 3 personas sube a $30
// automáticamente; si pasa de $30 se cobra normal.
function minForPax(pax) { const n = Math.min(3, Math.max(1, Number(pax) || 1)); return MIN_TRIP + 5 * (n - 1); }
function roundUp5For(x, pax) { return Math.max(minForPax(pax), Math.ceil(x / 5) * 5); }
function validNegotiatedPriceFor(p, pax) { return Number.isFinite(p) && p >= minForPax(pax) && p <= 1000 && p % 5 === 0; }
// Error de precio según el mínimo por personas del viaje: si el precio
// está por debajo del mínimo se dice el mínimo; si no, el error de la
// rejilla de $5 de siempre. Los mandados usan su propio mínimo de $30
// (v1.4.78); los viajes siguen en $20.
function negotiatedPriceError(p, r) {
  if (r && r.kind === 'viaje') {
    const pax = Math.min(3, Math.max(1, Number(r.passenger_count) || 1));
    const min = minForPax(pax);
    if (!Number.isFinite(p) || p < min) return `El mínimo para ${pax} ${pax === 1 ? 'persona' : 'personas'} es $${min}.`;
    const cap = maxTripPrice(r.distance_km, pax);
    if (p > cap) return `El precio máximo para este viaje es $${cap}.`;
    return validNegotiatedPriceFor(p, pax) ? null : GRID_ERROR;
  }
  if (r && r.kind === 'mandado') {
    if (!Number.isFinite(p) || p < MIN_MANDADO) return 'El mínimo para un mandado es $20.';
    return validNegotiatedPriceMandado(p) ? null : GRID_ERROR;
  }
  return validNegotiatedPrice(p) ? null : GRID_ERROR;
}
const GRID_ERROR = 'El precio debe ir de cinco en cinco: $20, $25, $30, $35…';
// Precio sugerido: la tarifa redondeada hacia arriba a múltiplo de $5.
function suggestedPrice(km) { return roundUp5(fareFor(km)); }
// v1.10.8 (usuario 2026-12-11: un viaje de 0.8 km llegó a $240;
// corrección: "Deja el límite de 200"): tope SOLO para viajes = $200
// fijo; si el sugerido de un viaje muy largo pasa de $200, el tope es
// el sugerido (no se bloquea el viaje legítimo). La tarifa no cambia.
// Mandados: precio libre como hasta hoy (mínimo $20, rejilla $5,
// tope general $1000).
function maxTripPrice(km, pax) { return Math.max(200, roundUp5For(fareFor(Number(km) || 0), pax)); }
// Día en hora de Chiapas (America/Mexico_City = UTC-6 todo el año, sin
// horario de verano desde 2022): el "día" no debe cambiar a las 18:00 CST
// como pasaba con toISOString() (UTC).
function todayStr() { return new Date(Date.now() - 6 * 3600 * 1000).toISOString().slice(0, 10); }
function driverServicesToday(driverId) {
  const row = db.prepare(
    `SELECT COUNT(*) c FROM requests WHERE driver_id=? AND status IN ('aceptado','finalizado')
     AND COALESCE(is_free_trip,0)=0
     AND substr(datetime(created_at,'-6 hours'),1,10)=?`).get(driverId, todayStr());
  return row ? row.c : 0;
}
function driverServicesTotal(driverId) {
  const row = db.prepare(
    `SELECT COUNT(*) c FROM requests WHERE driver_id=? AND status IN ('aceptado','finalizado')`).get(driverId);
  return row ? row.c : 0;
}
// v1.4.66: recorridos de taxímetro terminados (para la ficha del chofer en
// el panel de admin). Mismo "día" en hora de Chiapas que driverServicesToday.
function taxiRunsTotal(driverId) {
  const row = db.prepare(`SELECT COUNT(*) c FROM taxi_runs WHERE driver_id=?`).get(driverId);
  return row ? row.c : 0;
}
function taxiRunsToday(driverId) {
  const row = db.prepare(
    `SELECT COUNT(*) c FROM taxi_runs WHERE driver_id=?
     AND substr(datetime(created_at,'-6 hours'),1,10)=?`).get(driverId, todayStr());
  return row ? row.c : 0;
}
function driverHasSub(driver) {
  return driver && driver.subscription_until && new Date(driver.subscription_until) > new Date();
}
function driverComplete(driver) { return !!(driver && driver.selfie && driver.vehicle_photo); }
function blockedMsg(driver) {
  return 'Estás bloqueado: ' + (driver.block_reason || 'infracción') + '. Habla con el administrador de SanFerGo.';
}
// ---- Presencia del chofer (v1.10.10, usuario 2026-12-11) ----
// Un chofer en línea que pasa 1 HORA fuera de la app (sin latido) se
// pone fuera de línea solo. Al entrar a modo chofer/Recibir Viajes el
// cliente manda POST /api/driver-presence {token, online:true} y vuelve
// a en línea automáticamente, aunque se hubiera vencido o apagado a
// mano en una sesión anterior; el apagado manual dentro de la sesión
// de modo chofer lo respeta el cliente (no pelea hasta re-entrar).
// Contrato (web y nativa): POST /api/driver-presence {token, online?}
//   online:true  -> enciende la bandera + last_seen_at=ahora
//   online:false -> apagado manual (bandera 0, last_seen_at no cambia)
//   sin online   -> solo latido: refresca last_seen_at SOLO si la
//                   bandera sigue encendida (nunca resucita a nadie)
// Respuesta: {ok, online, effective_online, last_seen_at} con online y
// effective_online booleanos (online = efectivo). Los objetos chofer
// traen last_seen_at + effective_online (booleano) y el campo online de
// siempre pasa a significar EN LÍNEA EFECTIVO (bandera encendida Y
// latido de hace <=60 min), para que los clientes viejos lean bien.
// Excepción: con un servicio aceptado/en curso (status='aceptado')
// NUNCA se fuerza fuera de línea por presencia vencida.
const DRIVER_PRESENCE_TTL_MS = 60 * 60 * 1000;
function parseDbTimeMs(v) {
  if (!v) return NaN;
  const t = String(v).trim();
  // Formato de la base: 'YYYY-MM-DD HH:MM:SS' en UTC (datetime('now')).
  const ms = Date.parse(t.includes('T') ? t : t.replace(' ', 'T') + 'Z');
  return Number.isFinite(ms) ? ms : NaN;
}
function driverHasActiveService(driverId) {
  return !!db.prepare(`SELECT 1 AS x FROM requests WHERE driver_id=? AND status='aceptado' LIMIT 1`).get(driverId);
}
function driverEffectiveOnline(d, nowMs) {
  if (!d || !d.online) return false;
  const seen = parseDbTimeMs(d.last_seen_at);
  if (Number.isFinite(seen) && (nowMs || Date.now()) - seen <= DRIVER_PRESENCE_TTL_MS) return true;
  // Latido vencido o ausente (filas de antes de v1.10.10): fuera de
  // línea, salvo que traiga un servicio aceptado/en curso.
  return driverHasActiveService(d.id);
}
// Barrido: persiste bandera=0 en los vencidos sin servicio activo.
// Corre cada 60 s, al arrancar y en las lecturas relevantes.
function expireStaleDriverPresence() {
  try {
    const upd = db.prepare(`UPDATE drivers SET online=0
      WHERE COALESCE(online,0)=1
        AND (last_seen_at IS NULL OR last_seen_at <= datetime('now','-60 minutes'))
        AND NOT EXISTS (SELECT 1 FROM requests WHERE driver_id=drivers.id AND status='aceptado')`).run();
    return upd.changes || 0;
  } catch (e) { console.error('expireStaleDriverPresence:', (e && e.message) || e); return 0; }
}
// ---- Viajes gratis por recomendación (v1.4.67) ----
// La promo, como el lanzamiento de Uber: un pasajero recomienda la app
// con su enlace (/?ref=<su usuario>); cuando el referido termina su
// PRIMER viaje pagado, el referidor gana 1 viaje gratis (cubre hasta
// $30). Los viajes gratis los hace SOLO el chofer del dueño (Josué),
// directamente; los demás choferes nunca trabajan gratis. El viaje
// gratis se gasta solo al terminarlo (si se cancela, se conserva) y NO
// cuenta para el límite gratis de 5 servicios al día del chofer.
function referralPromoEnabled(){
  const row = db.prepare(`SELECT value FROM admin_state WHERE key='referral_enabled'`).get();
  return !row || row.value !== '0'; // por defecto PRENDIDA
}
function ownerDriverId(){
  const a = db.prepare(`SELECT driver_id FROM accounts WHERE username=?`).get(OWNER_USERNAME);
  return a && a.driver_id ? a.driver_id : null;
}
function freeTripCovered(price){ return Math.min(Math.max(0, Number(price) || 0), FREE_TRIP_COVER); }
function freeTripPays(price){ return Math.max(0, (Number(price) || 0) - FREE_TRIP_COVER); }
function recordReferral(referrerUsername, newAccount){
  // Un solo referidor por cuenta (el primero que se registra gana); la
  // autorreferencia (misma cuenta o mismo teléfono) no cuenta. Un código
  // inválido no rompe el registro: simplemente no se anota nada.
  if (!referrerUsername || !newAccount) return false;
  const ref = db.prepare('SELECT * FROM accounts WHERE username=?').get(cleanUsername(referrerUsername));
  if (!ref || ref.id === newAccount.id) return false;
  if (newAccount.phone && ref.phone && cleanPhone(newAccount.phone) === cleanPhone(ref.phone)) return false;
  const existing = db.prepare('SELECT id FROM referrals WHERE referred_account_id=?').get(newAccount.id);
  if (existing) return false;
  db.prepare(`INSERT INTO referrals (referrer_account_id, referred_account_id, status) VALUES (?,?, 'pending')`).run(ref.id, newAccount.id);
  return true;
}
function referralStats(){
  const total = db.prepare(`SELECT COUNT(*) c FROM referrals`).get().c;
  const pending = db.prepare(`SELECT COUNT(*) c FROM referrals WHERE status='pending'`).get().c;
  const earned = db.prepare(`SELECT COUNT(*) c FROM referrals WHERE status='earned'`).get().c;
  const used = db.prepare(`SELECT COUNT(*) c FROM requests WHERE COALESCE(is_free_trip,0)=1 AND status='finalizado'`).get().c;
  const outstanding = db.prepare(`SELECT COALESCE(SUM(free_trips),0) s FROM passengers`).get().s;
  return { enabled: referralPromoEnabled(), total, pending, earned, free_trips_earned: earned, free_trips_used: used, free_trips_outstanding: outstanding };
}
function maybeEarnReferral(r){
  // Al terminar el PRIMER viaje PAGADO de un pasajero referido, su
  // referidor gana 1 viaje gratis. Solo viajes (no mandados), solo con
  // la promo prendida, y solo el primer viaje terminado cuenta (al
  // ganar, la fila pasa a 'earned' y ya no vuelve a dar nada). Un viaje
  // gratis nunca gana otro viaje gratis. v1.4.68: TOPE — solo se gana 1
  // en total por referidor; los demás referidos pasan a 'capped'.
  if (!r || r.kind !== 'viaje' || r.is_free_trip) return;
  if (!referralPromoEnabled()) return;
  const price = Number(r.final_price || r.price) || 0;
  if (price <= 0) return;
  const acc = r.passenger_id ? db.prepare('SELECT * FROM accounts WHERE passenger_id=?').get(r.passenger_id) : null;
  if (!acc) return;
  const ref = db.prepare(`SELECT * FROM referrals WHERE referred_account_id=? AND status='pending'`).get(acc.id);
  if (!ref) return;
  const finished = db.prepare(`SELECT COUNT(*) c FROM requests WHERE passenger_id=? AND kind='viaje' AND status='finalizado' AND COALESCE(is_free_trip,0)=0`).get(r.passenger_id).c;
  if (finished !== 1) return;
  // v1.4.68: TOPE — un referidor solo puede GANAR 1 viaje gratis en
  // total, aunque recomiende a cinco amigos y los cinco hagan su primer
  // viaje. Si ya ganó 1 antes (aunque ya lo haya usado y su saldo esté
  // en 0), este referido queda anotado pero sin ganar: su fila pasa a
  // 'capped' (ni pendiente ni ganada) y no se acredita nada.
  const alreadyEarned = db.prepare(`SELECT COUNT(*) c FROM referrals WHERE referrer_account_id=? AND status='earned'`).get(ref.referrer_account_id).c;
  if (alreadyEarned >= 1) {
    db.prepare(`UPDATE referrals SET status='capped' WHERE id=?`).run(ref.id);
    return;
  }
  db.prepare(`UPDATE referrals SET status='earned', earned_at=datetime('now') WHERE id=?`).run(ref.id);
  const referrer = db.prepare('SELECT * FROM accounts WHERE id=?').get(ref.referrer_account_id);
  if (referrer && referrer.passenger_id) db.prepare(`UPDATE passengers SET free_trips = COALESCE(free_trips,0)+1 WHERE id=?`).run(referrer.passenger_id);
}

function send(res, code, obj) {
  const body = JSON.stringify(obj);
  // v1.10.5: gzip cuando el cliente lo acepta y el cuerpo pasa de
  // 2 KB (las listas del admin bajan de MB a KB); si no, igual que antes.
  const ae = res.req && res.req.headers ? String(res.req.headers['accept-encoding'] || '') : '';
  if (ae.includes('gzip') && Buffer.byteLength(body) > 2048) {
    const gz = zlib.gzipSync(body, { level: 6 });
    res.writeHead(code, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Content-Encoding': 'gzip', 'Vary': 'Accept-Encoding' });
    res.end(gz);
    return;
  }
  res.writeHead(code, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    // (v1.7.1) Tope 20 MB: un video de inicio de hasta 10 MB viaja como
    // data URL en base64 (~13.7 MB) más el JSON; antes 8 MB lo tumbaba.
    req.on('data', ch => { data += ch; if (data.length > 20 * 1024 * 1024) req.destroy(); });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}
function offersFor(requestId) {
  return db.prepare(`SELECT * FROM offers WHERE request_id=? ORDER BY is_premium DESC, created_at ASC`).all(requestId);
}
function requestsWithOffers(rows) { return rows.map(r => ({ ...decorateRequest(r), offers: offersFor(r.id) })); }
function publicDriver(d) {
  if (!d) return null;
  // Precios de suscripción en los tres planes (v1.3.0).
  // v1.10.10: online = en línea EFECTIVO (1/0 como siempre);
  // effective_online booleano y last_seen_at para clientes nuevos.
  const eff = driverEffectiveOnline(d);
  return { ...d, online: eff ? 1 : 0, effective_online: eff,
    last_seen_at: d.last_seen_at || null,
    services_done: driverServicesTotal(d.id),
    taxi_runs_total: taxiRunsTotal(d.id), taxi_runs_today: taxiRunsToday(d.id),
    subscription_price: SUB_PLANS.weekly.price,
    subscription_price_monthly: SUB_PLANS.monthly.price,
    subscription_price_yearly: SUB_PLANS.yearly.price };
}
// ---- Negocios (v1.3.5) ----
function businessIsPremium(b) {
  return !!(b && b.premium_until && new Date(b.premium_until) > new Date());
}
// v1.10.33: publicidad en toda la app tambien con el impulso de racha
// del dueno (dia 7 = 3 dias, dia 15 = 1 semana), sin ser Premium.
function businessAdsBoostActive(b) {
  return businessIsPremium(b) || !!(b && b.streak_ads_until && new Date(b.streak_ads_until) > new Date());
}
// ---- Promoción cita $30 (v1.10.4) ----
// El admin prende la promo por negocio; cuando el negocio ACEPTA la
// cita de un cliente (confirm-appointment 'confirmar'), el cliente gana
// UN crédito de $30 para un viaje O un mandado (si cuesta más, paga
// solo la diferencia; el sobrante no se guarda). Solo una vez por
// cliente en cada negocio: UNIQUE(account_id, business_id). Cancelar
// la cita antes de usarlo lo revoca ('revoked', fila reusada si gana
// otra vez); ya usado, nunca más en ese negocio. La siguiente vez es
// por recomendación (promo de viajes gratis, sin cambios). No se junta
// con el viaje gratis por recomendación (400 en create-request).
const PROMO_CITA_AMOUNT = 30;
const PROMO_CITA_DAYS = 30; // la promo dura UN MES desde que el admin la activa (usuario, 2026-12-11)
function bizPromoActive(b) {
  return !!(b && b.promo_cita_30 && b.promo_cita_30_until && new Date(b.promo_cita_30_until) > new Date());
}
// v1.10.50: colaboración envío gratis (comida/entrega y catálogo).
// El admin la prende por negocio por UN MES, igual que la promo cita.
// Cliente paga $0 de envío; el chofer gana el envío por distancia y
// se lo paga el NEGOCIO (business_pays_delivery en cada pedido).
const FREE_DELIVERY_DAYS = 30;
function bizFreeDeliveryActive(b) {
  return !!(b && (b.type === 'entrega' || b.type === 'catalogo') && b.free_delivery && b.free_delivery_until && new Date(b.free_delivery_until) > new Date());
}
function promoStatsForBusiness(bid) {
  const rows = db.prepare(`SELECT status, COUNT(*) c FROM promo_credits WHERE business_id=? GROUP BY status`).all(bid);
  const by = {}; for (const r of rows) by[r.status] = r.c;
  const available = by.available || 0, reserved = by.reserved || 0, used = by.used || 0, revoked = by.revoked || 0;
  return { granted: available + reserved + used + revoked, available, reserved, used, revoked };
}
function publicPromoCredit(c) {
  if (!c) return null;
  return { id: c.id, account_id: c.account_id, passenger_id: c.passenger_id, business_id: c.business_id,
    business_name: c.business_name || (c.source==='racha' ? 'Racha diaria' : null), appointment_id: c.appointment_id, source: c.source || 'cita', streak_day: c.streak_day || null,
    amount: c.amount != null ? c.amount : PROMO_CITA_AMOUNT, status: c.status,
    request_id: c.request_id, created_at: c.created_at, used_at: c.used_at };
}
function promoCreditsForAccount(accountId) {
  if (!accountId) return [];
  return db.prepare(`SELECT pc.*, b.name AS business_name FROM promo_credits pc
    LEFT JOIN businesses b ON b.id=pc.business_id
    WHERE pc.account_id=? AND pc.status='available' ORDER BY pc.created_at ASC, pc.id ASC`).all(accountId).map(publicPromoCredit);
}
function promoUsedCountForAccount(accountId) {
  if (!accountId) return 0;
  return db.prepare(`SELECT COUNT(*) c FROM promo_credits WHERE account_id=? AND status='used'`).get(accountId).c;
}
function promoCreditsPayload(accountId) {
  return { credits: promoCreditsForAccount(accountId), used_count: promoUsedCountForAccount(accountId),
    referral_enabled: referralPromoEnabled(),
    referral_hint: 'Recomienda SanFerGo y gana otro viaje gratis' };
}

// v1.10.33: racha diaria. El dia de racha corre de MEDIODIA a
// mediodia (America/Mexico_City, UTC-6 fijo como el resto): reclamar
// antes de las 12 cuenta para el periodo que empezo ayer al mediodia.
// Si se salta un periodo, la racha vuelve a 1. El ciclo termina cada
// mes: al cambiar el mes del periodo, la racha vuelve a 1.
// Premios: dia 5 = $20, dia 10 = $30, dia 15 = $50, usable en
// viaje, mandado o envio de pedido; si cuesta mas paga la diferencia.
// UN credito a la vez: si ya hay uno disponible/apartado no se otorga
// otro (la fila business_id=0 se reusa al gastarse).
const STREAK_REWARDS = { 5: 20, 10: 30, 15: 50 };
// Premios intermedios: marcos de perfil dia 3 bronce, 7 plata, 12 oro,
// 15 diamante (se queda el mas alto); duenos de negocio: dia 7
// publicidad 3 dias, dia 15 publicidad 1 semana en toda la app.
const STREAK_FRAMES = { 3: 'bronce', 7: 'plata', 12: 'oro', 15: 'diamante' };
const STREAK_FRAME_RANK = { bronce: 1, plata: 2, oro: 3, diamante: 4 };
const STREAK_ADS_DAYS = { 7: 3, 15: 7 };
function streakPeriod(nowMs) {
  const d = new Date((nowMs || Date.now()) - 6*3600*1000 - 12*3600*1000);
  return d.toISOString().slice(0,10);
}
function streakPrevPeriod(period) {
  const d = new Date(period + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate()-1);
  return d.toISOString().slice(0,10);
}
function streakStatus(acc) {
  const period = streakPeriod(); const cycle = period.slice(0,7);
  const last = acc.streak_last_period || null;
  let count = acc.streak_count || 0;
  if (acc.streak_cycle !== cycle) count = 0;
  else if (last !== period && last !== streakPrevPeriod(period)) count = 0;
  const claimed = last === period && acc.streak_cycle === cycle;
  const nextDay = claimed ? count : count + 1;
  return { streak: count, claimed_today: claimed, can_claim: !claimed,
    period, cycle, resets_at: '12:00 p.m.', next_day: nextDay,
    next_reward: STREAK_REWARDS[nextDay] || null,
    frame: acc.streak_frame || null, next_frame: STREAK_FRAMES[nextDay] || null,
    next_ads_days: STREAK_ADS_DAYS[nextDay] || null,
    rewards: [{day:3,frame:'bronce'},{day:5,amount:20},{day:7,frame:'plata',ads_days:3},{day:10,amount:30},{day:12,frame:'oro'},{day:15,amount:50,frame:'diamante',ads_days:7}] };
}
function grantStreakCredit(acc, day, amount) {
  const existing = db.prepare("SELECT * FROM promo_credits WHERE account_id=? AND business_id=0").get(acc.id);
  if (existing && ['available','reserved'].includes(existing.status)) return null; // un credito a la vez
  let id;
  if (existing) {
    db.prepare(`UPDATE promo_credits SET status='available', passenger_id=?, appointment_id=NULL, amount=?,
      request_id=NULL, used_at=NULL, created_at=datetime('now'), source='racha', streak_day=? WHERE id=?`)
      .run(acc.passenger_id || null, amount, day, existing.id);
    id = existing.id;
  } else {
    const r = db.prepare(`INSERT INTO promo_credits (account_id, passenger_id, business_id, appointment_id, amount, status, source, streak_day)
      VALUES (?,?,0,NULL,?,'available','racha',?)`).run(acc.id, acc.passenger_id || null, amount, day);
    id = r.lastInsertRowid;
  }
  return publicPromoCredit(db.prepare('SELECT * FROM promo_credits WHERE id=?').get(id));
}
function releasePromoForOrder(o) {
  if (o && o.promo_credit_id)
    db.prepare("UPDATE promo_credits SET status='available', request_id=NULL WHERE id=? AND status='reserved'").run(o.promo_credit_id);
}
function consumePromoForOrder(o) {
  if (o && o.promo_credit_id)
    db.prepare("UPDATE promo_credits SET status='used', used_at=datetime('now') WHERE id=? AND status='reserved'").run(o.promo_credit_id);
}
// Otorga el crédito al confirmar la cita. Idempotente: si ya hay fila
// available/reserved/used para (cuenta, negocio) no otorga otro; una
// fila 'revoked' se reusa (ganó otra vez tras cancelar la cita).
// Devuelve el crédito SOLO si se otorgó en esta llamada (para avisar).
function grantPromoCredit(ap, b) {
  if (!ap || !b || !bizPromoActive(b) || !ap.account_id) return null; // vencida: ya no otorga (los créditos ya ganados sí se pueden usar)
  const acc = db.prepare('SELECT * FROM accounts WHERE id=?').get(ap.account_id);
  if (!acc) return null;
  const existing = db.prepare('SELECT * FROM promo_credits WHERE account_id=? AND business_id=?').get(ap.account_id, b.id);
  let creditId = null;
  if (existing) {
    if (existing.status !== 'revoked') return null; // ya ganó (o ya lo usó): una sola vez
    db.prepare(`UPDATE promo_credits SET status='available', passenger_id=?, appointment_id=?, amount=?,
      request_id=NULL, used_at=NULL, created_at=datetime('now') WHERE id=?`)
      .run(acc.passenger_id || null, ap.id, PROMO_CITA_AMOUNT, existing.id);
    creditId = existing.id;
  } else {
    try {
      const r = db.prepare(`INSERT INTO promo_credits (account_id, passenger_id, business_id, appointment_id, amount, status)
        VALUES (?,?,?,?,?,'available')`).run(ap.account_id, acc.passenger_id || null, b.id, ap.id, PROMO_CITA_AMOUNT);
      creditId = r.lastInsertRowid;
    } catch (e) { return null; } // UNIQUE: doble aceptación no duplica
  }
  const title = '🎉 ¡Ganaste un viaje o mandado de $30 por tu cita en ' + b.name + '!';
  const bodyTxt = 'Si cuesta más, pagas solo la diferencia.';
  // Aviso en la app: owner_notifications generalizada (el destinatario
  // va en owner_account_id; type distingue visita de promo). El
  // endpoint /api/owner-notifications no cambia.
  try { db.prepare(`INSERT INTO owner_notifications (owner_account_id, business_id, type, title, body, visitor_key, link_target, link_id)
    VALUES (?,?, 'promo_cita', ?, ?, NULL, 'viajes', ?)`).run(ap.account_id, b.id, title, bodyTxt, b.id); } catch (e) {}
  try { sendPushToAccount(ap.account_id, bodyTxt, 'promo-cita-' + creditId, title); } catch (e) {}
  return publicPromoCredit(db.prepare(`SELECT pc.*, b.name AS business_name FROM promo_credits pc
    LEFT JOIN businesses b ON b.id=pc.business_id WHERE pc.id=?`).get(creditId));
}
// Cancelar la cita que otorgó el crédito: si sigue 'available' se
// revoca (puede volver a ganar con otra cita aceptada). Si ya está
// 'reserved' en un servicio en curso se deja como está, y si ya se
// usó no hay clawback.
function revokePromoForAppointment(ap) {
  if (!ap) return;
  db.prepare(`UPDATE promo_credits SET status='revoked' WHERE appointment_id=? AND status='available'`).run(ap.id);
}
// Cancelar/expirar el servicio antes de terminar: el crédito apartado
// vuelve a 'available'. Terminar (viaje finalizado / mandado
// entregado): queda 'used' para siempre en ese negocio.
function releasePromoForRequest(requestId) {
  db.prepare(`UPDATE promo_credits SET status='available', request_id=NULL WHERE request_id=? AND status='reserved'`).run(requestId);
}
function consumePromoForRequest(requestId) {
  db.prepare(`UPDATE promo_credits SET status='used', used_at=datetime('now') WHERE request_id=? AND status='reserved'`).run(requestId);
}
function promoDiscountFor(price, amount) {
  const amt = amount != null ? Number(amount) : PROMO_CITA_AMOUNT;
  return Math.min(amt, Math.max(0, Number(price) || 0));
}
// Si el precio cambia (contraoferta aceptada, subir precio), el
// desglose sigue al precio final: descuento min($30, precio).
function syncPromoForRequestPrice(requestId, price) {
  const r = db.prepare('SELECT promo_credit_id FROM requests WHERE id=?').get(requestId);
  if (!r || !r.promo_credit_id) return;
  const c = db.prepare('SELECT amount FROM promo_credits WHERE id=?').get(r.promo_credit_id);
  const discount = promoDiscountFor(price, c ? c.amount : PROMO_CITA_AMOUNT);
  db.prepare('UPDATE requests SET promo_discount=?, client_pays=? WHERE id=?')
    .run(discount, Math.max(0, (Number(price) || 0) - discount), requestId);
}
// v1.10.8 (usuario 2026-12-11): una solicitud 'buscando' sin aceptar se
// cancela sola a los 15 MINUTOS del envío original (viajes y mandados,
// también con contraoferta pendiente o precio mejorado: el reloj no se
// reinicia). Aviso al pasajero en la app + push web si hay VAPID; el
// crédito promo apartado se libera y el viaje gratis deja de contar
// como apartado (su reserva es implícita: cuenta buscando/aceptado).
const REQUEST_EXPIRY_MS = 15 * 60 * 1000;
function expiryNoticeFor(kind) {
  return kind === 'mandado'
    ? { title: '😔 No se encontró chofer', body: 'Tu mandado se canceló automáticamente porque en 15 minutos ningún conductor lo aceptó. Puedes pedirlo de nuevo cuando quieras.' }
    : { title: '😔 No se encontró chofer', body: 'Tu viaje se canceló automáticamente porque en 15 minutos ningún chofer lo aceptó. Puedes pedirlo de nuevo cuando quieras.' };
}
function expireStaleRequests() {
  try {
    const stale = db.prepare(`SELECT * FROM requests WHERE status='buscando'
      AND created_at <= datetime('now','-15 minutes') ORDER BY id ASC LIMIT 100`).all();
    let n = 0;
    for (const r of stale) {
      // v1.10.28: pedido de negocio sin chofer: NO se cancela; se
      // avisa a negocio+cliente y se vuelve a buscar otros 15 min.
      // El negocio puede enviarlo por su cuenta cuando quiera.
      if (r.business_order_id) {
        const o = db.prepare('SELECT * FROM business_orders WHERE id=?').get(r.business_order_id);
        if (!o || ['cancelado','rechazado','entregado','entregado_por_negocio'].includes(o.status)) {
          db.prepare(`UPDATE requests SET status='cancelado', cancel_reason='pedido_cerrado', expired_at=datetime('now') WHERE id=? AND status='buscando'`).run(r.id);
          continue;
        }
        db.prepare(`UPDATE requests SET created_at=datetime('now') WHERE id=? AND status='buscando'`).run(r.id);
        db.prepare(`UPDATE offers SET status='expirada' WHERE request_id=? AND status='pendiente'`).run(r.id);
        db.prepare('UPDATE business_orders SET dispatch_retries=COALESCE(dispatch_retries,0)+1 WHERE request_id=?').run(r.id);
        const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(o.business_id);
        if (b && b.owner_account_id) notifyAccount(b.owner_account_id, b.id, 'pedido',
          '🛺 Seguimos buscando chofer para tu pedido',
          'En 15 minutos ningún chofer aceptó el pedido de ' + (o.passenger_name || 'tu cliente') + ' ($' + o.total + '). Ya se está buscando de nuevo otros 15 minutos. Si prefieres, llámale a tu chofer de confianza y márcalo como “Enviarlo por mi cuenta” en Pedidos.',
          'pedido-sin-chofer-' + o.id + '-' + Date.now(), 'pedidos', o.id);
        if (o.account_id) notifyAccount(o.account_id, o.business_id, 'pedido',
          '🛺 Seguimos buscando chofer para tu pedido',
          'Tu pedido en ' + (b ? b.name : 'el negocio') + ' sigue en preparación: ningún chofer lo aceptó todavía y ya se está buscando de nuevo. Te avisamos en cuanto salga.',
          'pedido-sin-chofer-cliente-' + o.id + '-' + Date.now(), 'mi_pedido', o.id);
        n++; continue;
      }
      const upd = db.prepare(`UPDATE requests SET status='cancelado', cancel_reason='sin_chofer',
        expired_at=datetime('now') WHERE id=? AND status='buscando'`).run(r.id);
      if (!upd.changes) continue;
      n++;
      db.prepare(`UPDATE offers SET status='expirada' WHERE request_id=? AND status='pendiente'`).run(r.id);
      releasePromoForRequest(r.id);
      const notice = expiryNoticeFor(r.kind);
      const acc = r.passenger_id ? db.prepare('SELECT id FROM accounts WHERE passenger_id=?').get(r.passenger_id) : null;
      if (acc) {
        try { db.prepare(`INSERT INTO owner_notifications (owner_account_id, business_id, type, title, body, visitor_key, link_target, link_id)
          VALUES (?, 0, 'sin_chofer', ?, ?, ?, 'viajes', ?)`).run(acc.id, notice.title, notice.body, 'req:' + r.id, r.id); } catch (e) {}
        try { sendPushToAccount(acc.id, notice.body, 'sin-chofer-' + r.id, notice.title); } catch (e) {}
      }
    }
    return n;
  } catch (e) { console.error('expireStaleRequests:', (e && e.message) || e); return 0; }
}
// v1.10.28: pedido 'pendiente' sin respuesta del negocio en 10 min
// se cancela solo y se avisa a cliente y negocio.
function expireStaleOrders() {
  try {
    const stale = db.prepare(`SELECT * FROM business_orders WHERE status='pendiente'
      AND created_at <= datetime('now','-10 minutes') ORDER BY id ASC LIMIT 100`).all();
    let n = 0;
    for (const o of stale) {
      const upd = db.prepare(`UPDATE business_orders SET status='cancelado', cancel_reason='sin_respuesta'
        WHERE id=? AND status='pendiente'`).run(o.id);
      if (!upd.changes) continue;
      n++;
      releasePromoForOrder(o);
      if (o.request_id) db.prepare(`UPDATE requests SET status='cancelado' WHERE id=? AND status='buscando'`).run(o.request_id);
      const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(o.business_id);
      if (o.account_id) notifyAccount(o.account_id, o.business_id, 'pedido',
        '😔 Tu pedido se canceló',
        (b ? b.name : 'El negocio') + ' no contestó tu pedido en 10 minutos, así que se canceló automáticamente. Puedes pedirlo de nuevo cuando quieras.',
        'pedido-sin-respuesta-' + o.id, 'mi_pedido', o.id);
      if (b && b.owner_account_id) notifyAccount(b.owner_account_id, b.id, 'pedido',
        '⏰ Pedido cancelado por falta de respuesta',
        'El pedido de ' + (o.passenger_name || 'un cliente') + ' ($' + o.total + ') se canceló solo porque pasaron 10 minutos sin aceptarlo.',
        'pedido-sin-respuesta-negocio-' + o.id, 'pedidos', o.id);
    }
    // v1.10.30: 10 min antes de que este listo y aun sin chofer:
    // avisar al negocio que busque su chofer / Enviarlo por mi cuenta.
    const soon = db.prepare(`SELECT o.* FROM business_orders o
      LEFT JOIN requests r ON r.id=o.request_id
      WHERE o.status IN ('aceptado','preparando','listo')
        AND o.ready_at IS NOT NULL
        AND o.ready_at <= datetime('now','+10 minutes')
        AND o.ready_at > datetime('now','-30 minutes')
        AND COALESCE(o.prep_no_driver_warned,0)=0
        AND (o.request_id IS NULL OR r.status='buscando' OR r.driver_id IS NULL)
      ORDER BY o.id ASC LIMIT 100`).all();
    for (const o of soon) {
      const upd = db.prepare(`UPDATE business_orders SET prep_no_driver_warned=1 WHERE id=? AND COALESCE(prep_no_driver_warned,0)=0`).run(o.id);
      if (!upd.changes) continue;
      const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(o.business_id);
      if (b && b.owner_account_id) notifyAccount(b.owner_account_id, b.id, 'pedido',
        '⚠️ Tu pedido estará listo en 10 minutos y aún no hay chofer',
        'El pedido de ' + (o.passenger_name || 'un cliente') + ' ($' + o.total + ') estará listo en unos 10 minutos y todavía no se encontró chofer en SanFerGo. Busca a tu chofer de confianza o usa «Enviarlo por mi cuenta» en Pedidos para concluirlo.',
        'pedido-sin-chofer-10min-' + o.id, 'pedidos', o.id);
    }
    return n;
  } catch (e) { console.error('expireStaleOrders:', (e && e.message) || e); return 0; }
}
function decorateRequest(r) {
  if (!r) return r;
  let promoBusinessName = null;
  if (r.promo_credit_id) {
    const c = db.prepare(`SELECT b.name AS business_name FROM promo_credits pc
      LEFT JOIN businesses b ON b.id=pc.business_id WHERE pc.id=?`).get(r.promo_credit_id);
    promoBusinessName = c ? c.business_name : null;
  }
  const sentMs = r.created_at ? Date.parse(String(r.created_at).replace(' ', 'T') + 'Z') : NaN;
  let orderPrep = null, orderReadyAt = null;
  if (r.business_order_id) {
    const bo = db.prepare('SELECT prep_minutes, ready_at FROM business_orders WHERE id=?').get(r.business_order_id);
    if (bo) { orderPrep = bo.prep_minutes; orderReadyAt = bo.ready_at; }
  }
  const expired = r.cancel_reason === 'sin_chofer';
  return { ...r, promo_credit_id: r.promo_credit_id != null ? r.promo_credit_id : null,
    promo_discount: r.promo_discount != null ? r.promo_discount : null,
    client_pays: r.client_pays != null ? r.client_pays : null,
    promo_business_name: promoBusinessName,
    // v1.10.8: horario de envío + vencimiento (15 min desde el envío
    // ORIGINAL; subir precio/contraoferta no reinicia el reloj).
    sent_at: r.created_at || null,
    expires_at: Number.isFinite(sentMs) ? new Date(sentMs + REQUEST_EXPIRY_MS).toISOString() : null,
    cancel_reason: r.cancel_reason || null,
    expired_at: r.expired_at || null,
    expiry_notice: expired ? expiryNoticeFor(r.kind) : null,
    order_prep_minutes: orderPrep, order_ready_at: orderReadyAt,
    group_orders: (()=>{ try { return r.group_orders_json ? JSON.parse(r.group_orders_json) : null; } catch(e){ return null; } })(),
    max_price: r.kind === 'viaje' ? maxTripPrice(r.distance_km, r.passenger_count) : null };
}
// (v1.9.2) Reclamo de pago pendiente: se registra (o se refresca si ya
// había uno pendiente igual) SIN activar nada. El admin lo ve en su
// panel y solo él activa; al activar, el reclamo queda 'activado'.
function recordPaymentClaim(kind, driverId, businessId, accountId, plan, price){
  const now = new Date().toISOString();
  const prev = db.prepare(`SELECT * FROM payment_claims WHERE kind=? AND status='pendiente' AND driver_id IS ? AND business_id IS ? ORDER BY id DESC LIMIT 1`).get(kind, driverId || null, businessId || null);
  if (prev) {
    db.prepare(`UPDATE payment_claims SET plan=?, price=?, account_id=COALESCE(?, account_id), created_at=? WHERE id=?`).run(plan, price, accountId || null, now, prev.id);
    return db.prepare('SELECT * FROM payment_claims WHERE id=?').get(prev.id);
  }
  const r = db.prepare(`INSERT INTO payment_claims (kind, driver_id, business_id, account_id, plan, price, status, created_at) VALUES (?,?,?,?,?,?,'pendiente',?)`)
    .run(kind, driverId || null, businessId || null, accountId || null, plan, price, now);
  return db.prepare('SELECT * FROM payment_claims WHERE id=?').get(r.lastInsertRowid);
}
function pendingClaimFor(kind, id){
  const col = kind === 'driver' ? 'driver_id' : 'business_id';
  return db.prepare(`SELECT * FROM payment_claims WHERE kind=? AND ${col}=? AND status='pendiente' ORDER BY id DESC LIMIT 1`).get(kind, id) || null;
}
function resolvePaymentClaims(kind, id){
  const col = kind === 'driver' ? 'driver_id' : 'business_id';
  db.prepare(`UPDATE payment_claims SET status='activado', resolved_at=? WHERE kind=? AND ${col}=? AND status='pendiente'`).run(new Date().toISOString(), kind, id);
}
// (v1.9.5) Sin tallas: el usuario las pone en la descripción. La
// columna business_products.sizes queda sin uso y no viaja en payloads.
function publicProduct(p){ if(!p) return p; const { sizes, ...rest } = p; return rest; }
function businessProducts(bid) { return db.prepare('SELECT * FROM business_products WHERE business_id=? ORDER BY id ASC').all(bid).map(publicProduct); }
// (v1.9.3) Colecciones persistentes del negocio (nombres, en orden de creación).
function businessCollections(bid) { return db.prepare('SELECT name FROM business_collections WHERE business_id=? ORDER BY id ASC').all(bid).map(r => r.name); }
function ensureBusinessCollection(bid, name) {
  const n = String(name || '').trim().slice(0, 60);
  if (!n) return null;
  db.prepare('INSERT OR IGNORE INTO business_collections (business_id, name) VALUES (?,?)').run(bid, n);
  return n;
}
function businessServices(bid) { return db.prepare('SELECT * FROM business_services WHERE business_id=? ORDER BY id ASC').all(bid); }
// v1.6.0: seguidores, me gusta y fotos del perfil del negocio.
function businessFollowers(bid) { const r = db.prepare('SELECT COUNT(*) c FROM business_follows WHERE business_id=?').get(bid); return r ? r.c : 0; }
function businessLikes(bid) { const r = db.prepare('SELECT COUNT(*) c FROM business_likes WHERE business_id=?').get(bid); return r ? r.c : 0; }
function businessPhotos(bid) { return db.prepare('SELECT * FROM business_photos WHERE business_id=? ORDER BY id ASC').all(bid); }
function publicBusiness(b) {
  if (!b) return null;
  const premium = businessIsPremium(b);
  // (v1.8.7) `open` es el abierto EFECTIVO. `open_manual` se devuelve
  // ya resuelto al mismo estado vigente (override manual si sigue
  // activo; si ya venció en un límite del horario, el estado del
  // horario), para que el botón de la dueña en clientes viejos diga
  // ABIERTO/CERRADO correctamente y un solo toque lo voltee.
  const effectiveOpen = bizEffectiveOpen(b);
  // v1.10.12: el teléfono de la cuenta dueña es SOLO del panel admin;
  // jamás sale en payloads de cliente/dueña aunque la fila lo trajera.
  const { owner_phone, owner_name, owner_wa_phone, owner_wa_notice_at, ...bizRow } = b;
  // v1.10.45: marco de racha de la duena, para pintarlo alrededor
  // del logo cuadrado del negocio (web y app) sin exponer su cuenta.
  let ownerStreakFrame = null;
  try { const oa = b.owner_account_id ? db.prepare('SELECT streak_frame FROM accounts WHERE id=?').get(b.owner_account_id) : null; ownerStreakFrame = oa ? (oa.streak_frame || null) : null; } catch(e) {}
  return { ...bizRow, owner_streak_frame: ownerStreakFrame, default_section_label: b.default_section_label || null, promo_cita_30: bizPromoActive(b) ? 1 : 0, promo_cita_30_until: b.promo_cita_30_until || null, free_delivery: bizFreeDeliveryActive(b) ? 1 : 0, free_delivery_until: b.free_delivery_until || null, latitude: b.lat != null ? b.lat : null, longitude: b.lng != null ? b.lng : null,
    open: effectiveOpen, open_manual: effectiveOpen, is_premium: premium ? 1 : 0,
    premium_badge: premium ? '★ Premium · Verificado' : null,
    products: businessProducts(b.id), services: businessServices(b.id),
    collections: businessCollections(b.id),
    followers: businessFollowers(b.id), likes: businessLikes(b.id),
    photos: businessPhotos(b.id) };
}
// (v1.8.1) Lista LIGERA: /api/businesses devolvía ~6.9 MB para 5
// negocios porque cada portada, logo y foto de producto venía inline
// como data URL base64, y en LTE la lista tardaba minutos o se caía
// por timeout. La lista ahora trae solo metadatos + banderas de
// presencia (has_photo/has_image); las fotos se bajan perezosas con
// /api/business-photos DESPUÉS de pintar la lista. La ficha del
// negocio (/api/business) sigue completa, con fotos.
function publicBusinessLight(b) {
  if (!b) return null;
  const full = publicBusiness(b);
  return { ...full, photo: null, logo: null,
    has_photo: !!b.photo, has_logo: !!b.logo,
    products: (full.products || []).map(p => ({ ...p, image: null, has_image: !!p.image })),
    services: (full.services || []).map(s => ({ ...s, image: null, has_image: !!s.image })),
    photos: [], photos_count: (full.photos || []).length };
}

// ---- v1.10.5: listas LIGERAS del admin ----
// El panel bajaba decenas de MB: cada lista traía las fotos base64 de
// TODOS (selfies, portadas, productos, galería, anuncios) y consultas
// N+1 por fila. Ahora las listas traen solo metadatos + banderas
// has_*; las fotos se piden aparte por ids (máx. 50) cuando la
// pantalla las necesita. publicDriver/publicBusiness NO cambian:
// siguen completos para respuestas de una sola fila / acciones.
function adminPageParams(q, body, defaultLimit) {
  const rawQ = q.get('q') != null ? q.get('q') : (body ? body.q : null);
  const rawLimit = q.get('limit') != null ? q.get('limit') : (body ? body.limit : null);
  const rawOffset = q.get('offset') != null ? q.get('offset') : (body ? body.offset : null);
  let limit = defaultLimit != null ? defaultLimit : null;
  if (rawLimit != null && String(rawLimit).trim() !== '') {
    const n = parseInt(rawLimit, 10);
    if (Number.isFinite(n)) limit = Math.min(500, Math.max(1, n));
  }
  let offset = 0;
  if (rawOffset != null && String(rawOffset).trim() !== '') {
    const n = parseInt(rawOffset, 10);
    if (Number.isFinite(n)) offset = Math.max(0, n);
  }
  return { search: String(rawQ || '').trim(), limit, offset };
}
function likePattern(search) {
  return '%' + String(search).replace(/[\\%_]/g, ch => '\\' + ch) + '%';
}
function parseIdsParam(q, body) {
  let raw = q.get('ids') != null ? q.get('ids') : (body ? body.ids : null);
  if (Array.isArray(raw)) raw = raw.join(',');
  const seen = new Set(); const ids = [];
  for (const part of String(raw || '').split(',')) {
    const n = parseInt(part, 10);
    if (Number.isFinite(n) && n > 0 && !seen.has(n)) { seen.add(n); ids.push(n); }
    if (ids.length >= 50) break;
  }
  return ids;
}
function inPlaceholders(ids) { return ids.map(() => '?').join(','); }
// Estadísticas de choferes EN LOTE (antes: 3 consultas por chofer).
function driverStatsMap(ids) {
  const map = new Map();
  for (const id of ids) map.set(id, { services_done: 0, taxi_runs_total: 0, taxi_runs_today: 0 });
  if (!ids.length) return map;
  const ph = inPlaceholders(ids);
  for (const r of db.prepare(`SELECT driver_id, COUNT(*) c FROM requests WHERE driver_id IN (${ph}) AND status IN ('aceptado','finalizado') GROUP BY driver_id`).all(...ids)) {
    const e = map.get(r.driver_id); if (e) e.services_done = r.c;
  }
  for (const r of db.prepare(`SELECT driver_id, COUNT(*) total, SUM(CASE WHEN substr(datetime(created_at,'-6 hours'),1,10)=? THEN 1 ELSE 0 END) today FROM taxi_runs WHERE driver_id IN (${ph}) GROUP BY driver_id`).all(todayStr(), ...ids)) {
    const e = map.get(r.driver_id); if (e) { e.taxi_runs_total = r.total; e.taxi_runs_today = r.today || 0; }
  }
  return map;
}
// Reclamos de pago pendientes EN LOTE (el más reciente por id, igual
// que pendingClaimFor de una sola fila).
function pendingClaimsMap(kind, ids) {
  const map = new Map();
  if (!ids.length) return map;
  const col = kind === 'driver' ? 'driver_id' : 'business_id';
  const rows = db.prepare(`SELECT * FROM payment_claims WHERE kind=? AND status='pendiente' AND ${col} IN (${inPlaceholders(ids)}) ORDER BY id DESC`).all(kind, ...ids);
  for (const r of rows) if (!map.has(r[col])) map.set(r[col], r);
  return map;
}
// Estadísticas de la promo cita EN LOTE (igual que promoStatsForBusiness).
function promoStatsMap(ids) {
  const map = new Map();
  for (const id of ids) map.set(id, { granted: 0, available: 0, reserved: 0, used: 0, revoked: 0 });
  if (!ids.length) return map;
  const rows = db.prepare(`SELECT business_id, status, COUNT(*) c FROM promo_credits WHERE business_id IN (${inPlaceholders(ids)}) GROUP BY business_id, status`).all(...ids);
  for (const r of rows) {
    const e = map.get(r.business_id); if (!e) continue;
    if (r.status === 'available' || r.status === 'reserved' || r.status === 'used' || r.status === 'revoked') e[r.status] = r.c;
    e.granted += r.c;
  }
  return map;
}
// Colecciones de negocios EN LOTE (nombres en orden de creación).
function businessCollectionsMap(ids) {
  const map = new Map();
  for (const id of ids) map.set(id, []);
  if (!ids.length) return map;
  const rows = db.prepare(`SELECT business_id, name FROM business_collections WHERE business_id IN (${inPlaceholders(ids)}) ORDER BY id ASC`).all(...ids);
  for (const r of rows) { const e = map.get(r.business_id); if (e) e.push(r.name); }
  return map;
}
// Fila ligera de chofer: todos los campos de publicDriver menos las
// fotos (selfie/vehicle_photo van en null + has_*).
const ADMIN_DRIVER_COLS = `id, name, phone, vehicle, unit, online, last_seen_at, plan, subscription_until,
  subscription_start, is_blocked, block_reason, blocked_at, status, reject_reason, created_at,
  (selfie IS NOT NULL AND selfie <> '') AS has_selfie,
  (vehicle_photo IS NOT NULL AND vehicle_photo <> '') AS has_vehicle_photo`;
function publicDriverLight(d, stats) {
  if (!d) return null;
  const st = stats || { services_done: 0, taxi_runs_total: 0, taxi_runs_today: 0 };
  const eff = driverEffectiveOnline(d); // v1.10.10: presencia efectiva
  return { id: d.id, name: d.name, phone: d.phone, vehicle: d.vehicle, unit: d.unit,
    online: eff ? 1 : 0, effective_online: eff, last_seen_at: d.last_seen_at || null,
    plan: d.plan, subscription_until: d.subscription_until,
    subscription_start: d.subscription_start != null ? d.subscription_start : null,
    is_blocked: d.is_blocked, block_reason: d.block_reason, blocked_at: d.blocked_at,
    status: d.status, reject_reason: d.reject_reason != null ? d.reject_reason : null,
    created_at: d.created_at,
    selfie: null, vehicle_photo: null,
    has_selfie: !!d.has_selfie, has_vehicle_photo: !!d.has_vehicle_photo,
    services_done: st.services_done, taxi_runs_total: st.taxi_runs_total, taxi_runs_today: st.taxi_runs_today,
    subscription_price: SUB_PLANS.weekly.price,
    subscription_price_monthly: SUB_PLANS.monthly.price,
    subscription_price_yearly: SUB_PLANS.yearly.price };
}
// Fila ligera de negocio para el admin: escalares + conteos, SIN
// arreglos de productos/servicios/fotos ni portada/logo en base64.
const ADMIN_BUSINESS_COLS = `b.id, b.owner_account_id, b.name, b.type, b.description, b.whatsapp,
  a.phone AS owner_phone, a.name AS owner_name,
  (SELECT notified_at FROM admin_business_wa_notices n WHERE n.business_id=b.id) AS owner_wa_notice_at,
  b.status, b.open, b.open_manual_at, b.category, b.colony, b.schedule, b.delivery_fee,
  b.views, b.premium_until, b.created_at, b.style, b.accent_color, b.lat, b.lng, b.default_section_label,
  b.promo_cita_30, b.promo_cita_30_until, b.free_delivery, b.free_delivery_until,
  (b.photo IS NOT NULL AND b.photo <> '') AS has_photo,
  (b.logo IS NOT NULL AND b.logo <> '') AS has_logo,
  (SELECT COUNT(*) FROM business_follows bf WHERE bf.business_id=b.id) AS followers,
  (SELECT COUNT(*) FROM business_likes bl WHERE bl.business_id=b.id) AS likes,
  (SELECT COUNT(*) FROM business_products bp WHERE bp.business_id=b.id) AS products_count,
  (SELECT COUNT(*) FROM business_services bs WHERE bs.business_id=b.id) AS services_count,
  (SELECT COUNT(*) FROM business_photos bph WHERE bph.business_id=b.id) AS photos_count`;
// v1.10.12: teléfono para el WhatsApp al dueño (SOLO admin): primero el
// WhatsApp del negocio; si no es válido (10 dígitos), el de su cuenta.
function adminOwnerWaPhone(b) {
  for (const cand of [b && b.whatsapp, b && b.owner_phone]) {
    const d = String(cand || '').replace(/\D/g, '');
    if (d.length >= 10) return d.slice(-10);
  }
  return null;
}
function publicBusinessAdminLight(b, extras) {
  if (!b) return null;
  const premium = businessIsPremium(b);
  const effectiveOpen = bizEffectiveOpen(b);
  const ex = extras || {};
  return { id: b.id, owner_account_id: b.owner_account_id, name: b.name, type: b.type,
    description: b.description, whatsapp: b.whatsapp, status: b.status,
    owner_phone: b.owner_phone != null ? b.owner_phone : null,
    owner_name: b.owner_name != null ? b.owner_name : null,
    owner_wa_phone: adminOwnerWaPhone(b),
    owner_wa_notice_at: b.owner_wa_notice_at != null ? b.owner_wa_notice_at : null,
    category: b.category != null ? b.category : null, colony: b.colony != null ? b.colony : null,
    schedule: b.schedule != null ? b.schedule : null,
    delivery_fee: b.delivery_fee != null ? b.delivery_fee : null,
    views: b.views != null ? b.views : 0, premium_until: b.premium_until || null, streak_ads_until: b.streak_ads_until || null,
    created_at: b.created_at, style: b.style != null ? b.style : null,
    default_section_label: b.default_section_label || null,
    accent_color: b.accent_color != null ? b.accent_color : null,
    lat: b.lat != null ? b.lat : null, lng: b.lng != null ? b.lng : null,
    latitude: b.lat != null ? b.lat : null, longitude: b.lng != null ? b.lng : null,
    open_manual_at: b.open_manual_at != null ? b.open_manual_at : null,
    photo: null, logo: null, has_photo: !!b.has_photo, has_logo: !!b.has_logo,
    open: effectiveOpen, open_manual: effectiveOpen,
    is_premium: premium ? 1 : 0, premium_badge: premium ? '★ Premium · Verificado' : null,
    promo_cita_30: bizPromoActive(b) ? 1 : 0, promo_cita_30_until: b.promo_cita_30_until || null,
    free_delivery: bizFreeDeliveryActive(b) ? 1 : 0, free_delivery_until: b.free_delivery_until || null,
    followers: b.followers || 0, likes: b.likes || 0,
    collections: ex.collections || [],
    products_count: b.products_count || 0, services_count: b.services_count || 0,
    photos_count: b.photos_count || 0,
    payment_claim: ex.payment_claim || null,
    promo_stats: ex.promo_stats || { granted: 0, available: 0, reserved: 0, used: 0, revoked: 0 } };
}
function adminBusinessList(rows) {
  const ids = rows.map(b => b.id);
  const claims = pendingClaimsMap('business', ids);
  const promos = promoStatsMap(ids);
  const colls = businessCollectionsMap(ids);
  return rows.map(b => publicBusinessAdminLight(b, {
    collections: colls.get(b.id) || [], payment_claim: claims.get(b.id) || null,
    promo_stats: promos.get(b.id) }));
}
function businessMonthCount(bid) {
  const since = new Date(); since.setDate(1); since.setHours(0, 0, 0, 0);
  const iso = since.toISOString().slice(0, 10);
  const o = db.prepare(`SELECT COUNT(*) c FROM business_orders WHERE business_id=? AND substr(created_at,1,10)>=?`).get(bid, iso);
  const a = db.prepare(`SELECT COUNT(*) c FROM business_appointments WHERE business_id=? AND substr(created_at,1,10)>=?`).get(bid, iso);
  return (o ? o.c : 0) + (a ? a.c : 0);
}
function ownerBusinessCount(accountId) {
  const r = db.prepare(`SELECT COUNT(*) c FROM businesses WHERE owner_account_id=? AND status!='rechazado'`).get(accountId);
  return r ? r.c : 0;
}
// Solo queda para /api/subscribe-business: el admin activa el Premium
// desde el panel; la dueña registra su reclamo de transferencia.
function canManageBusiness(account, b) {
  return !!(account && b && (account.role === 'admin' || b.owner_account_id === account.id));
}
// v1.10.6: dueño VERDADERO (sin admin). El contenido del negocio
// (ficha, productos, servicios, apartados, fotos/trabajos, publicidad)
// solo lo edita la cuenta dueña; el admin visitando el perfil es un
// cliente más y sus acciones viven en el panel de administrador
// (aprobar/suspender/eliminar/Premium/promo siguen por sus endpoints).
function isBusinessOwner(account, b) {
  return !!(account && b && b.owner_account_id === account.id);
}
// (v1.7.8) Horario en texto → días y horas. Mismo formato que
// nbScheduleText/nbParseSchedule en el cliente ("Martes y Jueves, 9 AM
// a 7 PM", "Lunes a sábado, 9 AM a 7 PM"). Días 0=Lunes..6=Domingo.
// Si el texto no trae días ni horas válidas, null: el abierto/cerrado
// queda en el interruptor manual de la dueña (no se inventa nada).
// (v1.7.9) BUG v1.7.8: esta tabla tenía los días CON tilde ('miércoles',
// 'sábado') pero bizNormDay quita las tildes del texto Y del nombre
// buscado: indexOf('sabado') daba -1, el rango 'Lunes a sábado' se
// caía al listado y ese listado tampoco encontraba 'sábado' en el texto
// ya normalizado — el horario quedaba solo [0] (lunes) y el negocio
// salía CERRADO de martes a domingo aunque el manual estuviera en 1.
// La tabla ahora va SIN tildes, igual que el texto normalizado.
const BIZ_DAY_NAMES = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'];
function bizNormDay(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
function bizParseSchedule(s) {
  const t = String(s || '');
  const norm = bizNormDay(t);
  const tm = [...t.matchAll(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/gi)];
  let openMin = null, closeMin = null;
  if (tm.length >= 2) {
    const toMin = m => { let h = parseInt(m[1], 10) % 12; if (/PM/i.test(m[3])) h += 12; return h * 60 + parseInt(m[2] || '0', 10); };
    openMin = toMin(tm[0]); closeMin = toMin(tm[1]);
  } else {
    const t24 = [...t.matchAll(/(\d{1,2}):(\d{2})/g)];
    if (t24.length >= 2) { openMin = parseInt(t24[0][1], 10) * 60 + parseInt(t24[0][2], 10); closeMin = parseInt(t24[1][1], 10) * 60 + parseInt(t24[1][2], 10); }
  }
  // v1.10.18 (usuario 2026-12-11 23:37): cierre 12 AM = medianoche
  // (24:00); el selector no traía 11:30 PM ni 12 AM.
  if (openMin != null && closeMin === 0 && openMin > 0) closeMin = 1440;
  if (openMin == null || closeMin == null || closeMin <= openMin || openMin < 0 || closeMin > 1440) return null;
  const idx = n => BIZ_DAY_NAMES.indexOf(bizNormDay(n));
  const rm = norm.match(/(lunes|martes|miercoles|jueves|viernes|sabado|domingo)\s+a\s+(lunes|martes|miercoles|jueves|viernes|sabado|domingo)/);
  let days = null;
  if (rm) { const a = idx(rm[1]), b2 = idx(rm[2]); if (a >= 0 && b2 >= a) { days = []; for (let i = a; i <= b2; i++) days.push(i); } }
  if (!days) {
    const found = BIZ_DAY_NAMES.map((n, i) => ({ n, i })).filter(x => norm.includes(x.n)).map(x => x.i);
    if (found.length) days = found;
  }
  if (!days || !days.length) return null;
  return { days, openMin, closeMin };
}
// "Ahora" en hora de Chiapas (UTC-6 todo el año, sin horario de
// verano): día 0=Lunes..6=Domingo y minutos desde medianoche.
function bizNowChiapas(nowMs) {
  const d = new Date((nowMs == null ? Date.now() : nowMs) - 6 * 3600 * 1000);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth(), date: d.getUTCDate(),
    day: (d.getUTCDay() + 6) % 7, min: d.getUTCHours() * 60 + d.getUTCMinutes() };
}
function bizScheduleOpen(p, nowMs) {
  const now = bizNowChiapas(nowMs);
  return (p.days.includes(now.day) && now.min >= p.openMin && now.min < p.closeMin) ? 1 : 0;
}
// Último límite del horario (apertura o cierre) que ya pasó, en epoch
// ms. Los límites son hora de Chiapas; se busca hasta 8 días atrás
// porque el horario puede abrir un solo día por semana.
function bizLastScheduleBoundary(p, nowMs) {
  const now = bizNowChiapas(nowMs);
  let latest = null;
  for (let offset = -8; offset <= 0; offset++) {
    const weekday = ((now.day + offset) % 7 + 7) % 7;
    if (!p.days.includes(weekday)) continue;
    for (const minute of [p.openMin, p.closeMin]) {
      const boundary = Date.UTC(now.year, now.month, now.date + offset, 0, minute) + 6 * 3600 * 1000;
      if (boundary <= nowMs && (latest == null || boundary > latest)) latest = boundary;
    }
  }
  return latest;
}
function bizManualAtMs(b) {
  const raw = b && b.open_manual_at ? String(b.open_manual_at).trim() : '';
  if (!raw) return null;
  // SQLite datetime('now') guarda "YYYY-MM-DD HH:MM:SS" en UTC; sin
  // esta conversión Date.parse podría leerlo como hora local.
  const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(raw) ? raw.replace(' ', 'T') + 'Z' : raw;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}
// (v1.8.7) El abierto/cerrado manual es un override TEMPORAL: manda
// solo hasta el siguiente límite del horario (la próxima apertura o
// el próximo cierre). Si se puso antes del límite más reciente, ya
// venció y vuelve a mandar el horario. Las filas viejas sin sello
// (open_manual_at NULL) se tratan como puestas hace mucho: manda el
// horario desde el despliegue, sin que la dueña toque nada. Sin
// horario legible no hay límites y el interruptor manual se queda.
function bizManualOverrideActive(b, p, nowMs) {
  if (!p) return true;
  const at = bizManualAtMs(b);
  if (at == null) return false;
  const boundary = bizLastScheduleBoundary(p, nowMs);
  return boundary == null || at >= boundary;
}
// Abierto efectivo: si el override manual sigue vigente manda él
// (abrir fuera de horario o cerrar dentro); si ya venció, manda el
// horario. Sin horario legible, manda el interruptor manual.
function bizEffectiveOpen(b, nowMs) {
  if (!b) return 0;
  const p = bizParseSchedule(b.schedule);
  if (!p) return b.open ? 1 : 0;
  const at = nowMs == null ? Date.now() : nowMs;
  if (bizManualOverrideActive(b, p, at)) return b.open ? 1 : 0;
  return bizScheduleOpen(p, at);
}
// Confirmar una solicitud con un conductor (v1.3.0: la aceptación del
// chofer confirma al instante; la forma de pago es la elegida al publicar
// y ya está guardada en la solicitud, no se vuelve a pedir).
function confirmRequest(requestId, d, finalPrice, acceptedOfferId) {
  if (acceptedOfferId) {
    db.prepare(`UPDATE offers SET status='aceptada', price=? WHERE id=?`).run(finalPrice, acceptedOfferId);
    db.prepare(`UPDATE offers SET status='superada' WHERE request_id=? AND id!=?`).run(requestId, acceptedOfferId);
  } else {
    db.prepare(`UPDATE offers SET status='superada' WHERE request_id=?`).run(requestId);
  }
  db.prepare(`UPDATE requests SET status='aceptado', final_price=?, driver_id=?, driver_name=?, driver_phone=?,
    driver_photo=?, driver_unit=?, driver_vehicle=?, vehicle_photo=?, trip_stage='en_camino', trip_stage_at=datetime('now'), accepted_at=datetime('now')
    WHERE id=?`).run(finalPrice, d.id, d.name, d.phone, d.selfie, d.unit, d.vehicle, d.vehicle_photo, requestId);
  // v1.4.91 (detalle 5/6): accepted_at es el sello de la regla de 30
  // minutos del mandado (cancelar y conteo del chofer). Se sella al
  // aceptar; las filas viejas sin sello se tratan como vencidas.
  // v1.4.43: al aceptar ya va automáticamente en camino al punto de
  // recogida (sin botón "Voy en camino").
  syncPromoForRequestPrice(requestId, finalPrice); // v1.10.4: el desglose sigue al precio final aceptado
  return decorateRequest(db.prepare('SELECT * FROM requests WHERE id=?').get(requestId));
}

// ---- Resolver una ubicación pegada de WhatsApp ----
// Acepta: enlace de Google Maps (corto goo.gl / maps.app.goo.gl — se sigue
// la redirección — o completo), coordenadas decimales ("16.8778, -93.2080")
// o en grados/minutos/segundos como las muestra WhatsApp
// ("16°52'40.3\"N 93°12'28.6\"W"). La foto del mapa con el pin NO se acepta.
function dmsToDec(deg, min, sec, hemi) {
  let v = parseFloat(deg) + parseFloat(min) / 60 + parseFloat(sec) / 3600;
  if (hemi === 'S' || hemi === 'W') v = -v;
  return v;
}
function coordsFromText(text) {
  if (!text) return null;
  const t = String(text).trim();
  // DMS de WhatsApp: 16°52'40.3"N 93°12'28.6"W
  const dms = t.match(/(\d+)\s*°\s*(\d+)\s*['′]\s*([\d.]+)\s*["″]?\s*([NS])\s+(\d+)\s*°\s*(\d+)\s*['′]\s*([\d.]+)\s*["″]?\s*([EW])/i);
  if (dms) {
    const lat = dmsToDec(dms[1], dms[2], dms[3], dms[4].toUpperCase());
    const lng = dmsToDec(dms[5], dms[6], dms[7], dms[8].toUpperCase());
    if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
  }
  // Decimal: 16.8778, -93.2080 (también dentro de un texto más largo)
  const dec = t.match(/(-?\d{1,3}\.\d{3,})\s*[,;]\s*(-?\d{1,3}\.\d{3,})/);
  if (dec) {
    const lat = parseFloat(dec[1]), lng = parseFloat(dec[2]);
    if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
  }
  return null;
}
function coordsFromUrl(url) {
  if (!url) return null;
  let m = url.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (m) return { lat: parseFloat(m[1]), lng: parseFloat(m[2]) };
  m = url.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
  if (m) return { lat: parseFloat(m[1]), lng: parseFloat(m[2]) };
  m = url.match(/[?&](?:q|ll|destination|origin)=(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (m) return { lat: parseFloat(m[1]), lng: parseFloat(m[2]) };
  m = url.match(/\/place\/[^/]+\/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (m) return { lat: parseFloat(m[1]), lng: parseFloat(m[2]) };
  return null;
}
async function resolveLocationText(text) {
  const t = String(text || '').trim();
  if (!t) return { ok: false, error: 'Pega el enlace o las coordenadas.' };
  const direct = coordsFromText(t);
  if (direct) return { ok: true, ...direct, source: 'coords' };
  const urlMatch = t.match(/https?:\/\/[^\s]+/);
  if (urlMatch) {
    const url = urlMatch[0].replace(/[),.]+$/, '');
    const inUrl = coordsFromUrl(url);
    if (inUrl) return { ok: true, ...inUrl, source: 'link' };
    // Enlace corto o de Google Maps: seguir la redirección y leer las coords.
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 9000);
      const r = await fetch(url, { redirect: 'follow', signal: ctrl.signal, headers: { 'User-Agent': 'Mozilla/5.0' } });
      clearTimeout(timer);
      const finalUrl = r.url || url;
      const found = coordsFromUrl(finalUrl);
      if (found) return { ok: true, ...found, source: 'link' };
      // Algunos enlaces traen las coordenadas en el cuerpo de la página.
      const body = await r.text().catch(() => '');
      const inBody = coordsFromUrl(body) || coordsFromText(body);
      if (inBody) return { ok: true, ...inBody, source: 'link' };
    } catch (e) { /* cae al mensaje de abajo */ }
    return { ok: false, error: 'No se pudo leer ese enlace. Ábrelo una vez en Google Maps y pega el enlace completo.' };
  }
  return { ok: false, error: 'No se entendió la ubicación. Pega el enlace de Google Maps o las coordenadas.' };
}

// v1.4.78: anti-spam del chat — última vez (ms) que cada cuenta mandó un mensaje (1 msg/s).
const CHAT_LAST_SEND = new Map();

// v1.4.91 (detalle 2): push al OTRO lado cuando llega un mensaje de
// chat. Fire-and-forget: si el push falla (sin llaves, sin suscripción
// o el endpoint murió), el mensaje igual se guarda y se devuelve.
// El título es siempre "SanFerGo", el cuerpo "{nombre}: {texto}" o
// "{nombre}: Te envió una foto", y el tag es por solicitud (así un
// mensaje nuevo reemplaza la notificación anterior de ese servicio).
// Una suscripción que devuelve 404/410 (ya no existe) se borra.
function sendChatPush(r, sender, role, text, photo) {
  if (!pushEnabled || !webpush) return;
  try {
    const otherAccount = role === 'chofer'
      ? db.prepare('SELECT id FROM accounts WHERE passenger_id=?').get(r.passenger_id)
      : db.prepare('SELECT id FROM accounts WHERE driver_id=?').get(r.driver_id);
    if (!otherAccount) return;
    const subs = db.prepare('SELECT * FROM push_subscriptions WHERE account_id=?').all(otherAccount.id);
    if (!subs.length) return;
    const body = text || 'Te envió una foto';
    // v1.10.38: sin titulo 'SanFerGo' (el sistema ya dice de que app viene)
    const payload = JSON.stringify({ title: sender.name, body, tag: 'chat-' + r.id, data: { requestId: r.id } });
    for (const s of subs) {
      const sub = { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } };
      webpush.sendNotification(sub, payload).then(
        () => pushLog({ request_id: r.id, account_id: otherAccount.id, endpoint: s.endpoint, status: 'ok' }),
        (e) => {
          pushLog({ request_id: r.id, account_id: otherAccount.id, endpoint: s.endpoint, status: 'error', error: String((e && e.statusCode) || (e && e.message) || e) });
          if (e && (e.statusCode === 404 || e.statusCode === 410)) { try { db.prepare('DELETE FROM push_subscriptions WHERE id=?').run(s.id); } catch (_) {} }
        });
    }
  } catch (e) { /* el push nunca rompe el chat */ }
}

// v1.8.3: push genérico a una cuenta (confirmación de cita y
// recordatorios). Mismo patrón que sendChatPush: fire-and-forget, una
// suscripción que devuelve 404/410 (ya no existe) se borra, y nunca
// rompe la respuesta ni el proceso que lo llama.
function sendPushToAccount(accountId, body, tag, title) {
  if (!pushEnabled || !webpush || !accountId) return;
  try {
    const subs = db.prepare('SELECT * FROM push_subscriptions WHERE account_id=?').all(accountId);
    if (!subs.length) return;
    // v1.10.38: sin titulo 'SanFerGo'; si no hay titulo, el mensaje ES el titulo
    const payload = JSON.stringify({ title: title || body, body: title ? body : '', tag, data: {} });
    for (const s of subs) {
      const sub = { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } };
      webpush.sendNotification(sub, payload).then(
        () => pushLog({ account_id: accountId, endpoint: s.endpoint, status: 'ok' }),
        (e) => {
          pushLog({ account_id: accountId, endpoint: s.endpoint, status: 'error', error: String((e && e.statusCode) || (e && e.message) || e) });
          if (e && (e.statusCode === 404 || e.statusCode === 410)) { try { db.prepare('DELETE FROM push_subscriptions WHERE id=?').run(s.id); } catch (_) {} }
        });
    }
  } catch (e) { /* el push nunca rompe nada */ }
}

// v1.8.3: recordatorios de citas CONFIRMADAS (las 'reservada' no
// avisan: aún no las aceptó el negocio). La cita guarda fecha
// 'YYYY-MM-DD' + hora 'HH:MM' en hora de Chiapas (UTC-6 fijo, sin
// horario de verano desde 2022, igual que todayStr): se parsea con
// el offset -06:00. Dos avisos, cada uno una sola vez (se marca al
// enviar): (a) un día antes, cuando faltan entre 23 y 24 horas;
// (b) media hora antes, cuando faltan entre 29 y 30 minutos. El aviso
// va al cliente (si reservó con cuenta; las citas por teléfono sin
// cuenta no tienen a quién avisar por push) y a la dueña del negocio.
// Corre cada 60 s con setInterval al arrancar el servidor; todo va
// dentro de try/catch para que un fallo aquí nunca tumbe el proceso.
function checkAppointmentReminders() {
  try {
    const now = Date.now();
    const list = db.prepare(`SELECT ap.*, b.name AS business_name, b.owner_account_id AS owner_account_id, s.name AS service_name
      FROM business_appointments ap
      JOIN businesses b ON b.id=ap.business_id
      LEFT JOIN business_services s ON s.id=ap.service_id
      WHERE ap.status='confirmada' AND (COALESCE(ap.reminder_day_sent,0)=0 OR COALESCE(ap.reminder_2h_sent,0)=0 OR COALESCE(ap.reminder_30min_sent,0)=0)`).all();
    for (const ap of list) {
      const start = Date.parse(ap.date + 'T' + ap.time + ':00-06:00');
      if (!Number.isFinite(start)) continue;
      const msLeft = start - now;
      // v1.8.3 (wizard): el aviso lista TODOS los servicios de la cita.
      let svcNames = [];
      try { svcNames = db.prepare(`SELECT s.name FROM appointment_services a JOIN business_services s ON s.id=a.service_id WHERE a.appointment_id=? ORDER BY a.rowid ASC`).all(ap.id).map(s=>s.name); } catch (e) { svcNames = []; }
      const svcName = svcNames.length ? svcNames.join(' + ') : (ap.service_name || 'cita');
      const when = ap.date + ' a las ' + ap.time + ' hrs';
      if (msLeft <= 24 * 3600 * 1000 && msLeft > 2 * 3600 * 1000 && !ap.reminder_day_sent) {
        // (a) Un día antes: Avisos + flotante + push, cliente y dueña.
        notifyAccount(ap.account_id, ap.business_id, 'cita', '📅 Mañana tienes cita en ' + ap.business_name,
          svcName + ' el ' + when + ' en ' + ap.business_name + '.', 'appt-day-' + ap.id, 'mis_citas', ap.id);
        if (ap.owner_account_id && ap.owner_account_id !== ap.account_id)
          notifyAccount(ap.owner_account_id, ap.business_id, 'cita', '📅 Mañana tienes una cita en ' + ap.business_name,
            (ap.client_name || 'Cliente') + ' · ' + svcName + ' el ' + when + '.', 'appt-day-' + ap.id, 'agenda', ap.id);
        db.prepare(`UPDATE business_appointments SET reminder_day_sent=1 WHERE id=?`).run(ap.id);
      }
      if (msLeft <= 2 * 3600 * 1000 && msLeft > 0 && !ap.reminder_2h_sent) {
        // (b) Dos horas antes (v1.10.20).
        notifyAccount(ap.account_id, ap.business_id, 'cita', '⏰ Tu cita es en 2 horas en ' + ap.business_name,
          svcName + ' hoy a las ' + ap.time + ' hrs en ' + ap.business_name + '.', 'appt-2h-' + ap.id, 'mis_citas', ap.id);
        if (ap.owner_account_id && ap.owner_account_id !== ap.account_id)
          notifyAccount(ap.owner_account_id, ap.business_id, 'cita', '⏰ Cita en 2 horas en ' + ap.business_name,
            (ap.client_name || 'Cliente') + ' · ' + svcName + ' hoy a las ' + ap.time + ' hrs.', 'appt-2h-' + ap.id, 'agenda', ap.id);
        db.prepare(`UPDATE business_appointments SET reminder_2h_sent=1, reminder_day_sent=1 WHERE id=?`).run(ap.id);
      }
      if (msLeft <= 30 * 60 * 1000 && msLeft > 0 && !ap.reminder_30min_sent) {
        // (b) Media hora antes.
        if (ap.account_id) sendPushToAccount(ap.account_id, 'Tu cita es en 30 minutos en ' + ap.business_name + ': ' + svcName + ' a las ' + ap.time + ' hrs', 'appt-30min-' + ap.id);
        if (ap.owner_account_id) sendPushToAccount(ap.owner_account_id, 'Tu cita es en 30 minutos en ' + ap.business_name + ': ' + svcName + ' a las ' + ap.time + ' hrs', 'appt-30min-' + ap.id);
        db.prepare(`UPDATE business_appointments SET reminder_30min_sent=1 WHERE id=?`).run(ap.id);
      }
    }
  } catch (e) { console.error('checkAppointmentReminders:', (e && e.message) || e); }
}
// v1.10.20: entrega de notificaciones del admin a Avisos
// (owner_notifications type='admin', business_id=0) + web push.
function adminNotifRecipients(n){
  let rows = [];
  if(n.audience === 'choferes') rows = db.prepare(`SELECT id FROM accounts WHERE driver_id IS NOT NULL`).all();
  else if(n.audience === 'pasajeros') rows = db.prepare(`SELECT id FROM accounts WHERE passenger_id IS NOT NULL`).all();
  else if(n.audience === 'negocios') rows = db.prepare(`SELECT DISTINCT owner_account_id AS id FROM businesses WHERE owner_account_id IS NOT NULL`).all();
  else if(n.audience === 'personas'){
    let ids = []; try { ids = JSON.parse(n.account_ids || '[]'); } catch(e) {}
    ids = [...new Set(ids.map(x=>parseInt(x,10)).filter(x=>x>0))];
    if(ids.length) rows = db.prepare(`SELECT id FROM accounts WHERE id IN (${ids.map(()=>'?').join(',')})`).all(...ids);
  } else rows = db.prepare(`SELECT id FROM accounts`).all();
  return rows.map(r=>r.id).filter(Boolean);
}
function deliverAdminNotification(n){
  const ids = adminNotifRecipients(n);
  const lt = ['negocio','viajes','mandados'].includes(n.link_target) ? n.link_target : 'avisos';
  const ins = db.prepare(`INSERT INTO owner_notifications (owner_account_id, business_id, type, title, body, visitor_key, link_target, link_id) VALUES (?, ?, 'admin', ?, ?, NULL, ?, ?)`);
  for(const id of ids){ try { ins.run(id, lt==='negocio' ? (n.link_id||0) : 0, n.title, n.body, lt, n.link_id || n.id); } catch(e) {} try { sendPushToAccount(id, n.body, 'admin-notif-' + n.id, n.title); } catch(e) {} }
  db.prepare(`UPDATE admin_notifications SET status='enviada', sent_at=datetime('now'), recipients=? WHERE id=?`).run(ids.length, n.id);
  return ids.length;
}
// v1.10.20: aviso en Avisos + push (cita/pedido/admin).
function notifyAccount(accountId, businessId, type, title, body, tag, linkTarget, linkId){
  if(!accountId) return;
  try { db.prepare(`INSERT INTO owner_notifications (owner_account_id, business_id, type, title, body, visitor_key, link_target, link_id) VALUES (?,?,?,?,?,NULL,?,?)`)
    .run(accountId, businessId || 0, type, title, body, linkTarget || null, linkId || businessId || null); } catch(e) {}
  try { sendPushToAccount(accountId, body, tag || ('notif-' + type), title); } catch(e) {}
}
// v1.10.33 (usuario): aviso UNICO a todos los usuarios de que ya
// empezo la racha diaria. Se crea una sola vez por cuenta la primera
// vez que entra (Avisos + flotante al sondear + web push si hay
// suscripcion); tocarlo lleva a Negocios, donde sale Premios diarios.
// v1.10.37 (usuario): aviso al panel del chofer cuando entra un
// viaje, mandado o pedido de negocio (despacho). Solo choferes
// aprobados, no bloqueados, del vehiculo del servicio y EN LINEA
// efectivo; viaje gratis solo el chofer del dueno. Queda en Avisos,
// sale flotante al sondear, web push si hay suscripcion y en la app
// notificacion del sistema (con la app viva; cerrada sigue sin FCM).
// Tap -> panel del chofer (link_target 'chofer').
function notifyDriversNewRequest(r, label){
  try {
    if(!r || r.status !== 'buscando') return 0;
    const vehicle = r.kind === 'viaje' ? 'mototaxi' : (r.vehicle || null);
    const oid = ownerDriverId();
    const rows = db.prepare(`SELECT d.id, d.vehicle, d.online, d.last_seen_at, a.id AS account_id
      FROM drivers d JOIN accounts a ON a.driver_id = d.id
      WHERE d.status='aprobado' AND COALESCE(d.is_blocked,0)=0`).all();
    let sent = 0;
    for(const d of rows){
      if(r.is_free_trip && d.id !== oid) continue;
      if(vehicle && d.vehicle !== vehicle) continue;
      if(r.passenger_id && db.prepare('SELECT passenger_id FROM accounts WHERE id=?').get(d.account_id)?.passenger_id === r.passenger_id && !r.business_order_id) continue;
      if(!driverEffectiveOnline(d)) continue;
      const route = [r.origin_zone, r.dest_zone].filter(Boolean).join(' \u2192 ');
      notifyAccount(d.account_id, 0, 'chofer',
        label + ' en SanFerGo \u00b7 $' + Math.round(Number(r.price) || 0),
        (route ? route + '. ' : '') + 'Entra a tu panel de chofer para aceptarlo antes de que se lo lleve otro.',
        'chofer-req-' + r.id, 'chofer', r.id);
      sent++;
    }
    return sent;
  } catch(e) { return 0; }
}
function ensureStreakLaunchNotice(a){
  if(!a || a.role==='admin') return;
  try {
    const exists = db.prepare(`SELECT id FROM owner_notifications WHERE owner_account_id=? AND type='racha_inicio' LIMIT 1`).get(a.id);
    if(exists) return;
    notifyAccount(a.id, 0, 'racha_inicio', '🔥 ¡Ya empezó la racha diaria en SanFerGo!',
      'Entra cada día a Negocios y reclama tu premio: día 5 ganas $20, día 10 $30 y día 15 $50 para viaje, mandado o envío (si cuesta más, pagas la diferencia). También hay marcos de perfil y publicidad para tu negocio. ¡No pierdas tu racha! El día cambia a las 12:00 p.m.',
      'racha-inicio', 'negocios', null);
  } catch(e) {}
}
// v1.10.38 (usuario): aviso UNICO a todos: visiten los negocios.
// Semilla una sola vez por cuenta al entrar (/api/me), Avisos +
// flotante al sondear + web push; tocarlo lleva a Negocios.
function ensureVisitBusinessesNotice(a){
  if(!a || a.role==='admin') return;
  try {
    const exists = db.prepare(`SELECT id FROM owner_notifications WHERE owner_account_id=? AND type='visita_negocios' LIMIT 1`).get(a.id);
    if(exists) return;
    notifyAccount(a.id, 0, 'visita_negocios', '📣 Visiten los negocios de SanFerGo',
      'Ya hay negocios de San Fernando en la app: comida, bazar, uñas y más. Toca aquí para verlos, pedir por la app o por WhatsApp y apoyar a los negocios locales. 🛍️',
      'visita-negocios', 'negocios', null);
  } catch(e) {}
}
function sweepAdminNotifications(){
  try {
    const due = db.prepare(`SELECT * FROM admin_notifications WHERE status='pendiente' AND scheduled_at IS NOT NULL AND scheduled_at <= datetime('now')`).all();
    for(const n of due) deliverAdminNotification(n);
  } catch(e) { console.error('sweepAdminNotifications:', (e && e.message) || e); }
}
setInterval(sweepAdminNotifications, 60 * 1000);
setInterval(checkAppointmentReminders, 60 * 1000);
expireStaleRequests(); // v1.10.8: al arrancar vencen las viejas (p. ej. pruebas de horas)
setInterval(expireStaleRequests, 60 * 1000);
expireStaleOrders(); setInterval(expireStaleOrders, 60 * 1000); // v1.10.28
expireStaleDriverPresence(); // v1.10.10: al arrancar se apagan los choferes vencidos sin servicio activo
setInterval(expireStaleDriverPresence, 60 * 1000);

// v1.4.76 (arreglo del crash de Railway 2026-11-25): los ids que llegan
// del cliente (query o body) se validan ANTES de atarlos a un `?` de
// SQLite. node:sqlite tira un TypeError no atrapado ("Provided value
// cannot be bound to SQLite parameter 1") si el valor es undefined (o un
// objeto), y eso mataba el proceso entero. Un id válido es un entero
// positivo (número, o texto numérico como llega por query); todo lo demás
// es 400 'id inválido' y nunca llega a la base.
function validId(v) {
  if (typeof v === 'number') return Number.isInteger(v) && v > 0;
  if (typeof v === 'string') { const t = v.trim(); return t !== '' && /^\d+$/.test(t); }
  return false;
}
function badId(res) { return send(res, 400, { ok: false, error: 'id inválido' }); }

// ---- API ----
async function api(req, res, pathname) {
  const body = req.method === 'POST' ? await readBody(req) : {};
  const q = new URL(req.url, 'http://x').searchParams;

  // v1.6.8 (migración de las publicidades que quedaron 'pendiente' antes
  // de esta versión): ya no hay revisión para el propio perfil, así que
  // se aprueban solas y, si el negocio es Premium ahora mismo, se
  // publican en toda la app (igual que la vieja aprobación del admin;
  // v1.7.7: solo horizontal y vertical, el video no se publica).
  // Es idempotente y barata: cuando ya no quedan pendientes no hace nada.
  try {
    const pendMig = db.prepare(`SELECT * FROM business_ads WHERE status='pendiente'`).all();
    for (const ba of pendMig) {
      const bb = db.prepare('SELECT * FROM businesses WHERE id=?').get(ba.business_id);
      if (!bb || bb.status !== 'activo') continue; // suspendida: la revisa el admin
      db.prepare(`UPDATE business_ads SET status='aprobado' WHERE id=?`).run(ba.id);
      const adsId = publishBizAdAppWide(ba);
      if (adsId) db.prepare(`UPDATE business_ads SET ads_id=? WHERE id=?`).run(adsId, ba.id);
    }
  } catch (e) { /* si falla, la publicidad sigue pendiente y el admin la ve */ }

  // v1.6.9 (límite Free: un solo anuncio activo por formato): los
  // negocios sin Premium que acumularon varios anuncios activos del
  // mismo formato se quedan solo con el más reciente; los demás se
  // desactivan y nunca vuelven a salir (la bienvenida al azar ya no
  // puede sacar un anuncio viejo reemplazado). Premium no se toca.
  // También idempotente: cuando ya no hay duplicados no hace nada.
  try {
    const dupMig = db.prepare(`SELECT business_id, format, MAX(id) AS keepId FROM business_ads WHERE status='aprobado' GROUP BY business_id, format`).all();
    for (const g of dupMig) {
      const bb = db.prepare('SELECT * FROM businesses WHERE id=?').get(g.business_id);
      if (!bb || businessIsPremium(bb)) continue;
      const olds = db.prepare(`SELECT id, ads_id FROM business_ads WHERE business_id=? AND format=? AND status='aprobado' AND id<>?`).all(g.business_id, g.format, g.keepId);
      for (const o of olds) {
        if (o.ads_id) db.prepare('UPDATE ads SET active=0 WHERE id=?').run(o.ads_id);
        db.prepare(`UPDATE business_ads SET status='rechazado', ads_id=NULL WHERE id=?`).run(o.id);
      }
    }
  } catch (e) { /* si falla, los duplicados siguen y la subida los reemplaza */ }

  // v1.7.7 (nuevas reglas de anuncios: Premium máx. 3, uno por formato
  // con reemplazo; Free solo horizontal+vertical, sin video; el video
  // nunca sale en toda la app): (a) los negocios Premium que acumularon
  // varios anuncios activos del mismo formato se quedan solo con el más
  // reciente (igual que v1.6.9 hizo con Free); (b) los videos aprobados
  // de negocios Free se desactivan — su bienvenida solo muestra el
  // vertical; (c) ningún video queda en toda la app: las filas de ads
  // con formato video se apagan y se sueltan (el video Premium sigue
  // aprobado en su propio perfil). Idempotente.
  try {
    const dupPrem = db.prepare(`SELECT business_id, format, MAX(id) AS keepId FROM business_ads WHERE status='aprobado' GROUP BY business_id, format`).all();
    for (const g of dupPrem) {
      const bb = db.prepare('SELECT * FROM businesses WHERE id=?').get(g.business_id);
      if (!bb || !businessIsPremium(bb)) continue;
      const keep = db.prepare(`SELECT ads_id FROM business_ads WHERE id=?`).get(g.keepId);
      const olds = db.prepare(`SELECT id, ads_id FROM business_ads WHERE business_id=? AND format=? AND status='aprobado' AND id<>?`).all(g.business_id, g.format, g.keepId);
      for (const o of olds) {
        // La fila de ads es UNA por negocio y formato y la comparte el
        // anuncio que sobrevive: solo se apaga si es otra distinta.
        if (o.ads_id && o.ads_id !== (keep && keep.ads_id)) db.prepare('UPDATE ads SET active=0 WHERE id=?').run(o.ads_id);
        db.prepare(`UPDATE business_ads SET status='rechazado', ads_id=NULL WHERE id=?`).run(o.id);
      }
    }
    const vids = db.prepare(`SELECT ba.id, ba.ads_id, ba.business_id FROM business_ads ba WHERE ba.status='aprobado' AND ba.format='video'`).all();
    for (const v of vids) {
      const bb = db.prepare('SELECT * FROM businesses WHERE id=?').get(v.business_id);
      if (v.ads_id) db.prepare('UPDATE ads SET active=0 WHERE id=?').run(v.ads_id);
      if (bb && !businessIsPremium(bb)) db.prepare(`UPDATE business_ads SET status='rechazado', ads_id=NULL WHERE id=?`).run(v.id);
      else db.prepare(`UPDATE business_ads SET ads_id=NULL WHERE id=?`).run(v.id);
    }
  } catch (e) { /* si falla, la subida y el filtro app-wide lo cubren */ }

  if (pathname === '/api/health') return send(res, 200, { ok: true, app: 'SanFerGo', version: '1.10.50' });
  // Config pública para el cliente (v1.4.17): el client ID de Google es un
  // identificador público (no un secreto) y emailCode dice si el código por
  // correo está activado; el cliente esconde o muestra cada opción según esto.
  // v1.4.91: vapidPublicKey es pública (no un secreto) y pushEnabled dice
  // si el servidor puede mandar notificaciones push del chat.
  if (pathname === '/api/config') return send(res, 200, { ok: true, googleClientId: GOOGLE_CLIENT_ID || null, facebookAppId: FACEBOOK_APP_ID || null, emailCode: emailCodeEnabled(), vapidPublicKey: VAPID_PUBLIC_KEY || null, pushEnabled });
  if (pathname === '/api/places') return send(res, 200, { ok: true, places: PLACES, landmarks: LANDMARKS, fare: { base: BASE_FARE, per_300m: PER_300M, wait_per_min: WAIT_PER_MIN, min: MIN_TRIP, extra_stop: MANDADO_EXTRA_STOP } });

  if (pathname === '/api/resolve-location') {
    const out = await resolveLocationText(body.text || body.url || '');
    return send(res, out.ok ? 200 : 400, out);
  }

  if (pathname === '/api/register-driver') {
    const { name, phone, vehicle, unit, selfie, vehicle_photo } = body;
    if (!name || !phone || !vehicle) return send(res, 400, { ok: false, error: 'Faltan datos del conductor.' });
    if (!String(unit || '').trim()) return send(res, 400, { ok: false, error: 'Pon tu número de unidad o placas: es obligatorio.' });
    if (vehicle !== 'mototaxi' && vehicle !== 'moto') return send(res, 400, { ok: false, error: 'Vehículo no válido.' });
    const cleanPhone = phone.trim();
    const existing = db.prepare('SELECT * FROM drivers WHERE phone=?').get(cleanPhone);
    if (existing) {
      if (existing.is_blocked) return send(res, 400, { ok: false, error: blockedMsg(existing) });
      // v1.5.0: un chofer RECHAZADO puede corregir y volver a mandar su
      // solicitud con el mismo teléfono: se actualizan sus datos, vuelve
      // a 'pendiente' y se limpia el motivo del rechazo. Las fotos que no
      // se vuelven a mandar se conservan.
      if (existing.status === 'rechazado') {
        db.prepare(`UPDATE drivers SET name=?, vehicle=?, unit=?, selfie=COALESCE(?, selfie), vehicle_photo=COALESCE(?, vehicle_photo), status='pendiente', reject_reason=NULL WHERE id=?`)
          .run(name.trim(), vehicle, (unit || '').trim(), selfie || null, vehicle_photo || null, existing.id);
        const again = publicDriver(db.prepare('SELECT * FROM drivers WHERE id=?').get(existing.id));
        return send(res, 200, { ok: true, pending: true, message: 'Tu solicitud se mandó de nuevo: quedó pendiente de aprobación por el administrador de SanFerGo.', driver: again });
      }
      // Un solo perfil por teléfono: se devuelve el registro que ya existe.
      return send(res, 200, { ok: true, driver: publicDriver(existing), already: true });
    }
    const r = db.prepare(`INSERT INTO drivers (name, phone, vehicle, unit, selfie, vehicle_photo, status) VALUES (?,?,?,?,?,?, 'pendiente')`)
      .run(name.trim(), cleanPhone, vehicle, (unit || '').trim(), selfie || null, vehicle_photo || null);
    const created = publicDriver(db.prepare('SELECT * FROM drivers WHERE id=?').get(r.lastInsertRowid));
    // Chofer nuevo nace PENDIENTE (v1.3.5): no puede ir en línea ni responder
    // solicitudes hasta que el administrador lo apruebe.
    return send(res, 200, { ok: true, pending: true, message: 'Tu registro quedó pendiente de aprobación por el administrador de SanFerGo. Te avisaremos cuando te apruebe.', driver: created });
  }
  if (pathname === '/api/register-passenger') {
    const { name, phone, face_photo } = body;
    if (!name || !phone) return send(res, 400, { ok: false, error: 'Faltan datos del pasajero.' });
    // v1.4.71: la foto de cara (selfie) es OBLIGATORIA para guardar el
    // perfil de pasajero: sin ella no se guarda nada. El registro de la
    // cuenta en sí (que crea un pasajero automático sin foto) NO se toca:
    // ese pasajero nace incompleto y se completa en el formulario.
    if (!face_photo || !String(face_photo).trim()) return send(res, 400, { ok: false, error: 'Falta tu foto de cara (selfie): súbela para guardar tu perfil de pasajero.' });
    const r = db.prepare(`INSERT INTO passengers (name, phone, face_photo) VALUES (?,?,?)`)
      .run(name.trim(), phone.trim(), face_photo || null);
    return send(res, 200, { ok: true, passenger: db.prepare('SELECT * FROM passengers WHERE id=?').get(r.lastInsertRowid) });
  }
  if (pathname === '/api/upload-driver-photo') {
    const { driver_id, kind, photo } = body;
    if (!driver_id || !validId(driver_id) || !photo || (kind !== 'selfie' && kind !== 'vehicle')) return send(res, 400, { ok: false, error: 'Datos incompletos.' });
    db.prepare(`UPDATE drivers SET ${kind === 'selfie' ? 'selfie' : 'vehicle_photo'}=? WHERE id=?`).run(photo, driver_id);
    return send(res, 200, { ok: true, driver: publicDriver(db.prepare('SELECT * FROM drivers WHERE id=?').get(driver_id)) });
  }
  if (pathname === '/api/upload-passenger-photo') {
    const { passenger_id, photo } = body;
    if (!passenger_id || !validId(passenger_id) || !photo) return send(res, 400, { ok: false, error: 'Datos incompletos.' });
    db.prepare('UPDATE passengers SET face_photo=? WHERE id=?').run(photo, passenger_id);
    return send(res, 200, { ok: true, passenger: db.prepare('SELECT * FROM passengers WHERE id=?').get(passenger_id) });
  }
  if (pathname === '/api/update-passenger') {
    const { passenger_id, name, phone, face_photo } = body;
    if (!validId(passenger_id)) return badId(res);
    const p = db.prepare('SELECT * FROM passengers WHERE id=?').get(passenger_id);
    if (!p) return send(res, 404, { ok: false, error: 'Pasajero no encontrado.' });
    // v1.4.71: la foto de cara es obligatoria: la foto efectiva es la que
    // viene en la petición o la ya guardada; si no hay ninguna, no se
    // guarda el perfil (el formulario la pide antes de llamar aquí).
    const effPhoto = (face_photo && String(face_photo).trim()) ? face_photo : p.face_photo;
    if (!effPhoto) return send(res, 400, { ok: false, error: 'Falta tu foto de cara (selfie): súbela para guardar tu perfil de pasajero.' });
    db.prepare('UPDATE passengers SET name=?, phone=?, face_photo=? WHERE id=?').run(name || p.name, phone || p.phone, effPhoto, passenger_id);
    return send(res, 200, { ok: true, passenger: db.prepare('SELECT * FROM passengers WHERE id=?').get(passenger_id) });
  }
  if (pathname === '/api/update-driver') {
    const { driver_id, name, phone, vehicle, unit } = body;
    if (!validId(driver_id)) return badId(res);
    const d = db.prepare('SELECT * FROM drivers WHERE id=?').get(driver_id);
    if (!d) return send(res, 404, { ok: false, error: 'Conductor no encontrado.' });
    if (d.is_blocked) return send(res, 403, { ok: false, error: blockedMsg(d) });
    // v1.5.0: el formulario web de un chofer rechazado llama aquí (no a
    // register-driver): editar su perfil ES reenviar la solicitud — vuelve
    // a 'pendiente' y se limpia el motivo del rechazo.
    if (d.status === 'rechazado') {
      db.prepare(`UPDATE drivers SET name=?, phone=?, vehicle=?, unit=?, status='pendiente', reject_reason=NULL WHERE id=?`)
        .run(name || d.name, phone || d.phone, vehicle || d.vehicle, unit ?? d.unit, driver_id);
    } else {
      db.prepare('UPDATE drivers SET name=?, phone=?, vehicle=?, unit=? WHERE id=?')
        .run(name || d.name, phone || d.phone, vehicle || d.vehicle, unit ?? d.unit, driver_id);
    }
    return send(res, 200, { ok: true, driver: publicDriver(db.prepare('SELECT * FROM drivers WHERE id=?').get(driver_id)) });
  }
  if (pathname === '/api/drivers') {
    expireStaleDriverPresence(); // v1.10.10: online efectivo en la lista
    return send(res, 200, { ok: true, drivers: db.prepare('SELECT * FROM drivers ORDER BY id DESC').all().map(publicDriver) });
  }
  if (pathname === '/api/passengers') {
    return send(res, 200, { ok: true, passengers: db.prepare('SELECT * FROM passengers ORDER BY id DESC').all() });
  }
  if (pathname === '/api/set-driver-online') {
    const { driver_id, online } = body;
    if (!validId(driver_id)) return badId(res);
    const d = db.prepare('SELECT * FROM drivers WHERE id=?').get(driver_id);
    if (!d) return send(res, 404, { ok: false, error: 'Conductor no encontrado.' });
    if (d.is_blocked) return send(res, 403, { ok: false, error: blockedMsg(d) });
    if (d.status !== 'aprobado') return send(res, 403, { ok: false, error: 'Tu registro de chofer está pendiente de aprobación por el administrador de SanFerGo. Aún no puedes ponerte en línea.' });
    if (online && !driverComplete(d)) return send(res, 400, { ok: false, error: 'Completa tu registro: falta tu foto o la foto de tu mototaxi/moto.' });
    // v1.10.10: encender por la ruta vieja también sella el latido,
    // para que el cliente viejo no nazca vencido.
    if (online) db.prepare(`UPDATE drivers SET online=1, last_seen_at=datetime('now') WHERE id=?`).run(driver_id);
    else db.prepare('UPDATE drivers SET online=0 WHERE id=?').run(driver_id);
    return send(res, 200, { ok: true, driver: publicDriver(db.prepare('SELECT * FROM drivers WHERE id=?').get(driver_id)) });
  }
  // v1.10.10: presencia del chofer (contrato web+nativa, ver helpers).
  // El chofer sale de la cuenta (token), nadie mueve la presencia de otro.
  if (pathname === '/api/driver-presence') {
    const a = accountFromToken(body.token);
    if (!a || !a.driver_id) return send(res, 403, { ok: false, error: 'Inicia sesión como chofer.' });
    let d = db.prepare('SELECT * FROM drivers WHERE id=?').get(a.driver_id);
    if (!d) return send(res, 404, { ok: false, error: 'Conductor no encontrado.' });
    const want = body.online;
    if (want === true || want === 1 || want === '1') {
      // Entrar a modo chofer/Recibir Viajes o encender a mano: mismas
      // reglas que /api/set-driver-online.
      if (d.is_blocked) return send(res, 403, { ok: false, error: blockedMsg(d) });
      if (d.status !== 'aprobado') return send(res, 403, { ok: false, error: 'Tu registro de chofer está pendiente de aprobación por el administrador de SanFerGo. Aún no puedes ponerte en línea.' });
      if (!driverComplete(d)) return send(res, 400, { ok: false, error: 'Completa tu registro: falta tu foto o la foto de tu mototaxi/moto.' });
      db.prepare(`UPDATE drivers SET online=1, last_seen_at=datetime('now') WHERE id=?`).run(d.id);
    } else if (want === false || want === 0 || want === '0') {
      // Apagado manual: bandera 0; el latido no se toca y ningún latido
      // posterior lo resucita (solo re-entrar a modo chofer/encender).
      db.prepare('UPDATE drivers SET online=0 WHERE id=?').run(d.id);
    } else if (want === undefined || want === null) {
      // Solo latido: primero vence a los de >1 h sin servicio activo
      // (así volver a la app tras 2 h en pantallas de pasajero NO
      // resucita), y refresca el latido solo si la bandera sigue en 1.
      expireStaleDriverPresence();
      d = db.prepare('SELECT * FROM drivers WHERE id=?').get(d.id);
      if (d.online) db.prepare(`UPDATE drivers SET last_seen_at=datetime('now') WHERE id=?`).run(d.id);
    } else {
      return send(res, 400, { ok: false, error: 'online debe ser true, false o venir vacío (latido).' });
    }
    d = db.prepare('SELECT * FROM drivers WHERE id=?').get(d.id);
    const eff = driverEffectiveOnline(d);
    return send(res, 200, { ok: true, online: eff, effective_online: eff, last_seen_at: d.last_seen_at || null });
  }
  if (pathname === '/api/taxi-run') {
    // v1.4.66: registrar un recorrido de taxímetro terminado (para la
    // ficha del chofer en el panel de admin: total y hoy). El chofer se
    // saca de la cuenta, no del cuerpo: nadie puede inflar el conteo de
    // otro. No toca el límite gratis (5/día), que se sigue contando en
    // el historial del teléfono del chofer.
    const a = accountFromToken(body.token);
    if (!a || !a.driver_id) return send(res, 403, { ok: false, error: 'Inicia sesión como chofer.' });
    const d = db.prepare('SELECT * FROM drivers WHERE id=?').get(a.driver_id);
    if (!d) return send(res, 404, { ok: false, error: 'Conductor no encontrado.' });
    const price = Number(body.price) || 0, km = Number(body.km) || 0, secs = Math.floor(Number(body.secs) || 0);
    db.prepare(`INSERT INTO taxi_runs (driver_id, price, km, secs) VALUES (?,?,?,?)`).run(d.id, price, km, secs);
    return send(res, 200, { ok: true, taxi_runs_total: taxiRunsTotal(d.id), taxi_runs_today: taxiRunsToday(d.id) });
  }
  if (pathname === '/api/subscribe-driver') {
    const { driver_id, plan } = body;
    if (!validId(driver_id)) return badId(res);
    const d = db.prepare('SELECT * FROM drivers WHERE id=?').get(driver_id);
    if (!d) return send(res, 404, { ok: false, error: 'Conductor no encontrado.' });
    if (d.is_blocked) return send(res, 403, { ok: false, error: blockedMsg(d) });
    // El chofer elige el plan; sin plan se usa el semanal. Los días se
    // suman a una suscripción activa (no se pierde lo que queda).
    const key = plan || 'weekly';
    const p = SUB_PLANS[key];
    if (!p) return send(res, 400, { ok: false, error: 'Plan no válido. Elige semanal ($50), mensual ($150) o anual ($500).' });
    // (v1.9.2) "Ya hice la transferencia" NO activa nada: solo registra
    // el reclamo pendiente. La suscripción la activa únicamente el
    // administrador desde Administrar choferes.
    const acc = accountFromToken(body.token);
    const claim = recordPaymentClaim('driver', d.id, null, acc ? acc.id : null, key, p.price);
    return send(res, 200, { ok: true, pending: true, claim, driver: publicDriver(db.prepare('SELECT * FROM drivers WHERE id=?').get(driver_id)), price: p.price, days: p.days, plan: key,
      message: 'Tu pago quedó registrado y está pendiente de revisión. El administrador de SanFerGo activará tu suscripción ' + p.label + ' cuando confirme tu transferencia.' });
  }

  // ---- Activar suscripción de un chofer desde el panel de administrador (v1.4.58) ----
  // El flujo manual por transferencia: el chofer paga, avisa al admin y el
  // admin activa aquí su plan (semanal $50/7 días, mensual $150/30 días,
  // anual $500/365 días). Solo el admin. Activar de nuevo RENUEVA: los
  // días se suman a la vigencia activa (igual que /api/subscribe-driver).
  // Se guarda también subscription_start (el momento de la activación).
  if (pathname === '/api/admin/set-subscription') {
    const a = accountFromToken(body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    if (!validId(body.driver_id)) return badId(res);
    const d = db.prepare('SELECT * FROM drivers WHERE id=?').get(body.driver_id);
    if (!d) return send(res, 404, { ok: false, error: 'Conductor no encontrado.' });
    const key = String(body.plan || '');
    const p = SUB_PLANS[key];
    if (!p) return send(res, 400, { ok: false, error: 'Elige el plan: semanal ($50), mensual ($150) o anual ($500).' });
    const base = driverHasSub(d) ? new Date(d.subscription_until) : new Date();
    base.setDate(base.getDate() + p.days);
    const start = new Date().toISOString();
    db.prepare(`UPDATE drivers SET plan='suscripcion', subscription_start=?, subscription_until=? WHERE id=?`).run(start, base.toISOString(), d.id);
    resolvePaymentClaims('driver', d.id); // (v1.9.2) el reclamo pendiente queda activado
    return send(res, 200, { ok: true, driver: publicDriver(db.prepare('SELECT * FROM drivers WHERE id=?').get(d.id)), price: p.price, days: p.days, plan: key });
  }
  // v1.4.64: interruptor del candado de Negocios (solo admin). Sin el
  // parámetro locked (o con cualquier valor distinto de false/'0'/0) se
  // BLOQUEA — el valor seguro por defecto. El perfil del dueño
  // (@thegrafferz10) sigue exento aunque el candado esté puesto.
  if (pathname === '/api/admin/set-negocios-locked') {
    const a = accountFromToken(body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    const locked = body.locked !== false && body.locked !== '0' && body.locked !== 0;
    db.prepare(`INSERT OR REPLACE INTO admin_state (key, value) VALUES ('negocios_locked', ?)`).run(locked ? '1' : '0');
    return send(res, 200, { ok: true, negocios_locked: locked });
  }

  // v1.4.79: interruptor del candado de Mandados (solo admin). Espejo
  // exacto del de Negocios (v1.4.64): sin el parámetro locked (o con
  // cualquier valor distinto de false/'0'/0) se BLOQUEA — el valor seguro
  // por defecto. El perfil del dueño (@thegrafferz10) sigue exento
  // aunque el candado esté puesto.
  if (pathname === '/api/admin/set-mandados-locked') {
    const a = accountFromToken(body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    const locked = body.locked !== false && body.locked !== '0' && body.locked !== 0;
    db.prepare(`INSERT OR REPLACE INTO admin_state (key, value) VALUES ('mandados_locked', ?)`).run(locked ? '1' : '0');
    return send(res, 200, { ok: true, mandados_locked: locked });
  }

  // v1.4.67: interruptor de la promo de viajes gratis por recomendación
  // (solo admin). Por defecto PRENDIDA (sin fila = prendida). Apagada,
  // ya no se ganan viajes gratis nuevos (la tarjeta de compartir se
  // esconde); los viajes gratis ya ganados se siguen pudiendo usar.
  if (pathname === '/api/admin/set-referral-enabled') {
    const a = accountFromToken(body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    const enabled = body.enabled !== false && body.enabled !== '0' && body.enabled !== 0;
    db.prepare(`INSERT OR REPLACE INTO admin_state (key, value) VALUES ('referral_enabled', ?)`).run(enabled ? '1' : '0');
    return send(res, 200, { ok: true, referral_enabled: enabled, stats: referralStats() });
  }
  if (pathname === '/api/admin/referral-stats') {
    const a = accountFromToken(q.get('token') || body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    return send(res, 200, { ok: true, stats: referralStats() });
  }

  // ---- Viajes (v1.4.75, solo admin): panel para revisar los viajes —
  // cuántos se solicitaron, cuántos aceptó un chofer, y la lista con
  // quién lo pidió y qué chofer lo tomó. Solo viajes (kind='viaje'); los
  // mandados no entran. Definiciones: Solicitados = todos los viajes
  // publicados alguna vez (incluye cancelados). Aceptados = viajes con
  // chofer asignado, o sea con estado 'aceptado' o 'finalizado' (la misma
  // definición que usa el conteo de servicios del chofer). Los nombres
  // de pasajero y chofer se resuelven aquí, en el servidor.
  if (pathname === '/api/admin/trips') {
    const a = accountFromToken(q.get('token') || body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    // v1.10.5: paginado (limit 100 por defecto, tope 500) y nombres
    // por LEFT JOIN, sin consultas por fila.
    const pg = adminPageParams(q, body, 100);
    const rows = db.prepare(`SELECT r.id, r.kind, r.passenger_id, r.passenger_name, r.passenger_phone,
      r.origin_zone, r.origin_detail, r.dest_zone, r.dest_detail, r.distance_km, r.eta_minutes,
      r.price, r.final_price, r.payment_method, r.status, r.trip_stage, r.trip_started_at, r.finished_at,
      r.driver_id, r.driver_name, r.driver_phone, r.driver_unit, r.driver_vehicle, r.is_free_trip, r.promo_credit_id, r.promo_discount, r.client_pays, r.created_at,
      p.name AS _passenger_join_name, d.name AS _driver_join_name, b.name AS promo_business_name
      FROM requests r
      LEFT JOIN passengers p ON p.id=r.passenger_id
      LEFT JOIN drivers d ON d.id=r.driver_id
      LEFT JOIN promo_credits pc ON pc.id=r.promo_credit_id
      LEFT JOIN businesses b ON b.id=pc.business_id
      WHERE r.kind='viaje' ORDER BY r.created_at DESC, r.id DESC LIMIT ? OFFSET ?`).all(pg.limit, pg.offset);
    const trips = rows.map(r => {
      const { _passenger_join_name, _driver_join_name, ...rest } = r;
      return { ...rest,
        promo_credit_id: r.promo_credit_id != null ? r.promo_credit_id : null,
        promo_discount: r.promo_discount != null ? r.promo_discount : null,
        client_pays: r.client_pays != null ? r.client_pays : null,
        promo_business_name: r.promo_business_name || null,
        passenger_name: r.passenger_name || _passenger_join_name || 'Pasajero',
        driver_name: r.driver_name || _driver_join_name || null };
    });
    const requested = db.prepare(`SELECT COUNT(*) c FROM requests WHERE kind='viaje'`).get().c;
    const accepted = db.prepare(`SELECT COUNT(*) c FROM requests WHERE kind='viaje' AND status IN ('aceptado','finalizado')`).get().c;
    return send(res, 200, { ok: true, requested, accepted, trips });
  }

  // ---- En espera ahora (v1.10.9, solo admin): viajes y mandados
  // 'buscando' para que el supervisor le avise a un chofer por WhatsApp
  // con el botón manual del panel. Trae también los choferes activos
  // (aprobados, no bloqueados; en línea primero) con su teléfono — solo
  // el admin ve esos números — y los avisos ya marcados.
  if (pathname === '/api/admin/waiting') {
    const a = accountFromToken(q.get('token') || body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    expireStaleRequests(); // las vencidas a los 15 min ya no salen en espera
    expireStaleDriverPresence(); // v1.10.10: el selector marca efectivo
    const rows = db.prepare(`SELECT r.id, r.kind, r.passenger_name, r.origin_zone, r.origin_detail,
      r.dest_zone, r.dest_detail, r.description, r.recipient_name, r.price, r.final_price,
      r.distance_km, r.eta_minutes, r.vehicle, r.created_at, p.name AS _pname
      FROM requests r LEFT JOIN passengers p ON p.id=r.passenger_id
      WHERE r.status='buscando' ORDER BY r.created_at ASC, r.id ASC`).all();
    const notices = db.prepare(`SELECT request_id, driver_id, notified_at FROM admin_wa_notices
      WHERE request_id IN (SELECT id FROM requests WHERE status='buscando')`).all();
    const byReq = {};
    for (const n of notices) (byReq[n.request_id] = byReq[n.request_id] || []).push({ driver_id: n.driver_id, notified_at: n.notified_at });
    const waiting = rows.map(r => { const { _pname, ...rest } = r;
      return { ...rest, passenger_name: r.passenger_name || _pname || 'Pasajero',
        sent_at: r.created_at, notices: byReq[r.id] || [] }; });
    const drivers = db.prepare(`SELECT id, name, phone, unit, vehicle, online, last_seen_at FROM drivers
      WHERE status='aprobado' AND COALESCE(is_blocked,0)=0
      ORDER BY name ASC`).all()
      .map(d => { const eff = driverEffectiveOnline(d);
        return { ...d, online: eff, effective_online: eff, last_seen_at: d.last_seen_at || null }; })
      .sort((x, y) => (y.effective_online - x.effective_online) || String(x.name).localeCompare(String(y.name))); // v1.10.10: en línea (efectivo) primero
    return send(res, 200, { ok: true, waiting, drivers });
  }
  // Marca que el supervisor ya le avisó a ese chofer por esa solicitud
  // (v1.10.9). No manda nada: solo deja el registro "avisado HH:MM".
  if (pathname === '/api/admin/wa-notice') {
    const a = accountFromToken(body.token || q.get('token'));
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    const rid = Number(body.request_id), did = Number(body.driver_id);
    if (!rid || !did) return send(res, 400, { ok: false, error: 'Falta la solicitud o el chofer.' });
    if (!db.prepare('SELECT id FROM requests WHERE id=?').get(rid)) return send(res, 404, { ok: false, error: 'Esa solicitud ya no existe.' });
    if (!db.prepare('SELECT id FROM drivers WHERE id=?').get(did)) return send(res, 404, { ok: false, error: 'Ese chofer ya no existe.' });
    db.prepare(`INSERT INTO admin_wa_notices (request_id, driver_id) VALUES (?,?)
      ON CONFLICT(request_id, driver_id) DO UPDATE SET notified_at=datetime('now')`).run(rid, did);
    const row = db.prepare('SELECT notified_at FROM admin_wa_notices WHERE request_id=? AND driver_id=?').get(rid, did);
    return send(res, 200, { ok: true, request_id: rid, driver_id: did, notified_at: row.notified_at });
  }
  // ---- ¿Tienes prisa? (v1.10.22): el pasajero en espera ve 5 choferes
  // y le manda WhatsApp a mano al que quiera. El chofer del dueño
  // (ownerDriverId) SIEMPRE va primero; los otros 4 salen AL AZAR en
  // cada apertura (v1.10.23, usuario: "primero yo y los otros cuatro
  // aleatorios siempre cambiando de posición"), prefiriendo el grupo
  // en línea efectivo y completando con los demás. Solo aprobados,
  // vehículo del servicio (viaje = mototaxi; mandado = el pedido).
  // El teléfono va porque el botón abre WhatsApp del pasajero.
  const HURRY_COOLDOWN_MS = 5 * 60 * 1000;
  function hurryRequest(reqId, passengerId, token) {
    expireStaleRequests();
    const r = db.prepare('SELECT * FROM requests WHERE id=?').get(reqId);
    if (!r) return { error: [404, 'Esa solicitud ya no existe.'] };
    const a = token ? accountFromToken(token) : null;
    const pid = a && a.passenger_id ? a.passenger_id : Number(passengerId);
    // v1.10.29: el dueño del negocio también puede notificar choferes
    // cuando su pedido está buscando (mismo panel ¿Tienes prisa?).
    let bizOwner = false;
    if (a && r.business_order_id) {
      const bo = db.prepare('SELECT business_id FROM business_orders WHERE id=?').get(r.business_order_id);
      const bz = bo && db.prepare('SELECT owner_account_id FROM businesses WHERE id=?').get(bo.business_id);
      bizOwner = !!(bz && bz.owner_account_id === a.id);
    }
    if (!bizOwner && (!pid || r.passenger_id !== pid)) return { error: [403, 'Esa solicitud no es tuya.'] };
    if (r.status !== 'buscando') return { error: [400, 'Esa solicitud ya no está buscando chofer.'] };
    return { r };
  }
  if (pathname === '/api/request-drivers') {
    const got = hurryRequest(Number(q.get('request_id')), q.get('passenger_id'), q.get('token'));
    if (got.error) return send(res, got.error[0], { ok: false, error: got.error[1] });
    const r = got.r;
    expireStaleDriverPresence();
    const vehicle = r.kind === 'viaje' ? 'mototaxi' : (r.vehicle || null);
    const ownerId = ownerDriverId();
    const notices = {};
    for (const n of db.prepare('SELECT driver_id, notified_at FROM passenger_wa_notices WHERE request_id=?').all(r.id))
      notices[n.driver_id] = n.notified_at;
    const now = Date.now();
    const allDrivers = db.prepare(`SELECT id, name, phone, unit, vehicle, online, last_seen_at, selfie
      FROM drivers WHERE status='aprobado' AND COALESCE(is_blocked,0)=0
      ${vehicle ? 'AND vehicle=?' : ''} ORDER BY name ASC`).all(...(vehicle ? [vehicle] : []))
      .map(d => {
        const eff = driverEffectiveOnline(d);
        const notifiedAt = notices[d.id] || null;
        const leftMs = notifiedAt ? HURRY_COOLDOWN_MS - (now - parseDbTimeMs(notifiedAt)) : 0;
        return { id: d.id, name: d.name, phone: d.phone, unit: d.unit, vehicle: d.vehicle,
          photo: d.selfie || null, online: eff, effective_online: eff,
          is_owner: ownerId != null && d.id === ownerId,
          services_done: driverServicesTotal(d.id),
          notified_at: notifiedAt,
          cooldown_seconds: leftMs > 0 ? Math.ceil(leftMs / 1000) : 0 };
      });
    // v1.10.23: dueño fijo primero; los otros 4 al azar cada vez que
    // se abre el panel (pool en línea primero, luego los demás), y
    // también revueltos entre sí para que cambien de posición.
    const shuffle = (arr) => { for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; };
    const owner = allDrivers.find(d => d.is_owner) || null;
    const rest = allDrivers.filter(d => d !== owner);
    const picked = shuffle(shuffle(rest.filter(d => d.effective_online))
      .concat(shuffle(rest.filter(d => !d.effective_online))).slice(0, owner ? 4 : 5));
    const drivers = (owner ? [owner] : []).concat(picked);
    return send(res, 200, { ok: true, drivers, cooldown_minutes: HURRY_COOLDOWN_MS / 60000 });
  }
  // Registra el aviso de prisa (antes de abrir WhatsApp). Cooldown de
  // 5 min por solicitud+chofer: si sigue corriendo, 429 con los
  // segundos que faltan y el cliente NO abre WhatsApp otra vez.
  if (pathname === '/api/request-driver-notify') {
    const got = hurryRequest(Number(body.request_id), body.passenger_id, body.token);
    if (got.error) return send(res, got.error[0], { ok: false, error: got.error[1] });
    const did = Number(body.driver_id);
    const d = db.prepare(`SELECT id, vehicle FROM drivers
      WHERE id=? AND status='aprobado' AND COALESCE(is_blocked,0)=0`).get(did);
    if (!d) return send(res, 404, { ok: false, error: 'Ese chofer ya no está disponible.' });
    const vehicle = got.r.kind === 'viaje' ? 'mototaxi' : (got.r.vehicle || null);
    if (vehicle && d.vehicle !== vehicle)
      return send(res, 400, { ok: false, error: 'Ese chofer no hace este servicio.' });
    const prev = db.prepare('SELECT notified_at FROM passenger_wa_notices WHERE request_id=? AND driver_id=?')
      .get(got.r.id, did);
    if (prev) {
      const leftMs = HURRY_COOLDOWN_MS - (Date.now() - parseDbTimeMs(prev.notified_at));
      if (leftMs > 0) return send(res, 429, { ok: false,
        error: 'Ya le avisaste a este chofer. Espera unos minutos para volver a avisarle.',
        notified_at: prev.notified_at, cooldown_seconds: Math.ceil(leftMs / 1000) });
    }
    db.prepare(`INSERT INTO passenger_wa_notices (request_id, driver_id) VALUES (?,?)
      ON CONFLICT(request_id, driver_id) DO UPDATE SET notified_at=datetime('now')`).run(got.r.id, did);
    const row = db.prepare('SELECT notified_at FROM passenger_wa_notices WHERE request_id=? AND driver_id=?')
      .get(got.r.id, did);
    return send(res, 200, { ok: true, request_id: got.r.id, driver_id: did,
      notified_at: row.notified_at, cooldown_seconds: HURRY_COOLDOWN_MS / 1000 });
  }

  // Marca que el admin ya le mandó el WhatsApp de bienvenida/colaboración
  // al dueño de ese negocio (v1.10.12). No manda nada: solo el registro
  // "✅ mensaje enviado HH:MM" de la tarjeta en Administrar negocios.
  if (pathname === '/api/admin/business-wa-notice') {
    const a = accountFromToken(body.token || q.get('token'));
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    const bid = Number(body.business_id);
    if (!bid) return send(res, 400, { ok: false, error: 'Falta el negocio.' });
    if (!db.prepare('SELECT id FROM businesses WHERE id=?').get(bid)) return send(res, 404, { ok: false, error: 'Ese negocio ya no existe.' });
    db.prepare(`INSERT INTO admin_business_wa_notices (business_id) VALUES (?)
      ON CONFLICT(business_id) DO UPDATE SET notified_at=datetime('now')`).run(bid);
    const row = db.prepare('SELECT notified_at FROM admin_business_wa_notices WHERE business_id=?').get(bid);
    return send(res, 200, { ok: true, business_id: bid, notified_at: row.notified_at });
  }

  // Cambiar la categoría de un negocio desde el panel admin
  // (v1.10.45): recalcula tipo; perfil elegido y demás se quedan.
  if (pathname === '/api/admin/set-business-category') {
    const a = accountFromToken(body.token || q.get('token'));
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    if (!validId(body.business_id)) return badId(res);
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(body.business_id);
    if (!b) return send(res, 404, { ok: false, error: 'Negocio no encontrado.' });
    const updated = bizApplyCategory(b, body.category);
    if (!updated) return send(res, 400, { ok: false, error: 'Elige una categoría válida.' });
    return send(res, 200, { ok: true, business: publicBusiness(updated),
      message: 'Categoría actualizada a ' + updated.category + '.' });
  }

  // ---- Cuentas e inicio de sesión ----
  if (pathname === '/api/register-account') {
    const { name, username, phone, email, password } = body;
    const nm = String(name || '').trim();
    const un = cleanUsername(username);
    const ph = phone ? cleanPhone(phone) : null;
    const em = email ? cleanEmail(email) : null;
    const pw = String(password || '');
    if (nm.length < 2) return send(res, 400, { ok: false, error: 'Pon tu nombre.' });
    if (!/^[a-z0-9_]{3,20}$/.test(un)) return send(res, 400, { ok: false, error: 'El nombre de usuario debe tener de 3 a 20 letras, números o guion bajo.' });
    if (!ph && !em) return send(res, 400, { ok: false, error: 'Regístrate con tu número o con tu correo.' });
    if (ph && ph.length !== 10) return send(res, 400, { ok: false, error: 'El número debe tener 10 dígitos.' });
    if (em && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return send(res, 400, { ok: false, error: 'Ese correo no se ve válido.' });
    if (pw.length < 6) return send(res, 400, { ok: false, error: 'La contraseña debe tener al menos 6 caracteres.' });
    if (db.prepare('SELECT id FROM accounts WHERE username=?').get(un)) return send(res, 409, { ok: false, error: 'Ese nombre de usuario ya está en uso. Elige otro.', field: 'username' });
    if (ph) {
      const byPhone = db.prepare('SELECT * FROM accounts WHERE phone=?').get(ph);
      if (byPhone) return send(res, 409, { ok: false, error: 'Ese número ya tiene cuenta.', exists: true, existing_name: byPhone.name, field: 'phone', identifier: ph });
    }
    if (em) {
      const byEmail = db.prepare('SELECT * FROM accounts WHERE email=?').get(em);
      if (byEmail) return send(res, 409, { ok: false, error: 'Ese correo ya tiene cuenta.', exists: true, existing_name: byEmail.name, field: 'email', identifier: em });
    }
    // Con el código por correo activado (v1.4.17), registrarse con correo
    // exige el pase de un solo uso de /api/verify-email-code (vale 15
    // minutos). Sin la llave de Resend configurada el registro sigue como
    // antes, sin código. Solo con número no hay código posible.
    let emailVerified = 0;
    if (em && emailCodeEnabled()) {
      const tok = String(body.email_code_token || '').trim();
      if (!tok) return send(res, 400, { ok: false, error: 'Falta verificar tu correo: pide el código y escríbelo para crear tu cuenta.', needs_email_code: true });
      const v = db.prepare(`SELECT * FROM email_verifications WHERE email=? AND verified_token=? AND used=1 AND verified_at >= datetime('now','-15 minutes')`).get(em, tok);
      if (!v) return send(res, 400, { ok: false, error: 'Ese código ya no es válido. Pide uno nuevo y verifícalo.', needs_email_code: true });
      db.prepare('UPDATE email_verifications SET verified_token=NULL WHERE id=?').run(v.id);
      emailVerified = 1;
    }
    // Al registrarse se crea o se enlaza SOLO el perfil de pasajero (sin chofer).
    let passenger = null;
    if (ph) passenger = db.prepare('SELECT * FROM passengers WHERE phone=?').get(ph);
    if (!passenger) {
      const r = db.prepare('INSERT INTO passengers (name, phone, face_photo) VALUES (?,?,NULL)').run(nm, ph || '');
      passenger = db.prepare('SELECT * FROM passengers WHERE id=?').get(r.lastInsertRowid);
    }
    const { salt, hash } = hashPassword(pw);
    const r = db.prepare(`INSERT INTO accounts (name, username, phone, email, password_salt, password_hash, role, passenger_id, driver_id, email_verified)
      VALUES (?,?,?,?,?,?,'user',?,NULL,?)`).run(nm, un, ph, em, salt, hash, passenger.id, emailVerified);
    const account = db.prepare('SELECT * FROM accounts WHERE id=?').get(r.lastInsertRowid);
    // v1.4.67: si se registró con el código de referido de otro usuario
    // (/?ref=<usuario> o el campo del formulario), se anota la
    // recomendación; cuando este pasajero termine su primer viaje, su
    // referidor gana 1 viaje gratis.
    if (body.referral_code) recordReferral(body.referral_code, account);
    const token = newSession(account.id);
    return send(res, 200, { ok: true, account: publicAccount(account), token, passenger });
  }
  if (pathname === '/api/login') {
    const { identifier, password } = body;
    const pw = String(password || '');
    const a = findAccountByIdentifier(identifier);
    if (!a) {
      // ¿Hay un perfil viejo con ese número pero sin cuenta? Se puede reclamar.
      const ph = cleanPhone(identifier);
      if (ph.length === 10) {
        const p = db.prepare('SELECT * FROM passengers WHERE phone=?').get(ph);
        const d = !p ? db.prepare('SELECT * FROM drivers WHERE phone=?').get(ph) : null;
        if (p || d) { const nm = (p || d).name; return send(res, 404, { ok: false, needs_claim: true, profile_name: nm, phone: ph, error: 'Ya tienes un registro en SanFerGo a nombre de ' + nm + '. Crea tu contraseña para reclamarlo.' }); }
      }
      return send(res, 400, { ok: false, error: 'No existe una cuenta con ese usuario, número o correo. Crea tu cuenta.' });
    }
    if (!verifyPassword(pw, a.password_salt, a.password_hash)) return send(res, 400, { ok: false, error: 'Contraseña incorrecta.' });
    // v1.4.30: una cuenta suspendida o bloqueada no entra, aunque la
    // contraseña esté bien.
    if (a.status === 'suspendido') return send(res, 400, { ok: false, error: suspendedMessage(a) });
    if (a.status === 'bloqueado') return send(res, 400, { ok: false, error: 'Tu cuenta está bloqueada. Contacta al administrador.' });
    const token = newSession(a.id);
    const passenger = a.passenger_id ? db.prepare('SELECT * FROM passengers WHERE id=?').get(a.passenger_id) : null;
    const driver = a.driver_id ? db.prepare('SELECT * FROM drivers WHERE id=?').get(a.driver_id) : null;
    const promoLogin = promoCreditsPayload(a.id); // v1.10.4: crédito(s) de promo cita disponibles
    return send(res, 200, { ok: true, account: publicAccount(a), token, passenger, driver: driver ? publicDriver(driver) : null, promo_credits: promoLogin.credits, promo_used_count: promoLogin.used_count });
  }
  // ---- Código por correo (v1.4.17) ----
  if (pathname === '/api/request-email-code') {
    const em = cleanEmail(body.email);
    if (!em || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return send(res, 400, { ok: false, error: 'Pon un correo válido.' });
    if (!emailCodeEnabled()) return send(res, 400, { ok: false, error: 'El código por correo aún no está activado en SanFerGo. Regístrate con tu número o avísanos.', email_code_unavailable: true });
    // Máximo 3 envíos por hora por correo (anti-spam) y 60 s entre envíos.
    const recent = db.prepare(`SELECT COUNT(*) c FROM email_verifications WHERE email=? AND created_at >= datetime('now','-1 hour')`).get(em).c;
    if (recent >= 3) return send(res, 429, { ok: false, error: 'Ya pediste 3 códigos en la última hora. Espera un poco e inténtalo de nuevo.' });
    const last = db.prepare('SELECT created_at FROM email_verifications WHERE email=? ORDER BY id DESC LIMIT 1').get(em);
    if (last) {
      const wait = 60 - Math.floor((Date.now() - new Date(last.created_at.replace(' ', 'T') + 'Z').getTime()) / 1000);
      if (wait > 0) return send(res, 429, { ok: false, error: 'Espera ' + wait + ' segundos para pedir otro código.', retry_after: wait });
    }
    const code = String(Math.floor(100000 + Math.random() * 900000));
    const expires = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    db.prepare(`INSERT INTO email_verifications (email, code_hash, expires_at) VALUES (?,?,?)`).run(em, hashEmailCode(code), expires);
    try { await sendEmailCode(em, code); }
    catch (e) { return send(res, 502, { ok: false, error: 'No se pudo enviar el correo. Inténtalo de nuevo.' }); }
    const out = { ok: true, email: em, expires_in: 600 };
    if (RESEND_API_KEY === 'test') out.test_code = code; // solo en modo de pruebas
    return send(res, 200, out);
  }
  if (pathname === '/api/verify-email-code') {
    const em = cleanEmail(body.email);
    const code = String(body.code || '').trim();
    if (!em || !/^\d{6}$/.test(code)) return send(res, 400, { ok: false, error: 'Pon el código de 6 dígitos que llegó a tu correo.' });
    const row = db.prepare(`SELECT * FROM email_verifications WHERE email=? AND used=0 ORDER BY id DESC LIMIT 1`).get(em);
    if (!row) return send(res, 400, { ok: false, error: 'No hay ningún código pendiente para ese correo. Pídelo de nuevo.' });
    // expires_at puede venir en ISO con Z (lo que guarda el servidor) o en
    // formato SQLite 'YYYY-MM-DD HH:MM:SS' (UTC, sin zona): en ese caso se
    // lee como UTC, nunca como hora local, o el código valdría 6 h de más.
    const expStr = String(row.expires_at);
    const expMs = Date.parse(expStr.endsWith('Z') ? expStr : expStr.replace(' ', 'T') + 'Z');
    if (expMs < Date.now()) {
      db.prepare('UPDATE email_verifications SET used=1 WHERE id=?').run(row.id);
      return send(res, 400, { ok: false, error: 'Ese código ya venció. Pide uno nuevo.' });
    }
    if (row.attempts >= 5) {
      db.prepare('UPDATE email_verifications SET used=1 WHERE id=?').run(row.id);
      return send(res, 400, { ok: false, error: 'Demasiados intentos. Pide un código nuevo.' });
    }
    if (hashEmailCode(code) !== row.code_hash) {
      const attempts = row.attempts + 1;
      db.prepare('UPDATE email_verifications SET attempts=? WHERE id=?').run(attempts, row.id);
      if (attempts >= 5) db.prepare('UPDATE email_verifications SET used=1 WHERE id=?').run(row.id);
      return send(res, 400, { ok: false, error: attempts >= 5 ? 'Código incorrecto. Pide un código nuevo.' : 'Código incorrecto. Te quedan ' + (5 - attempts) + ' intentos.' });
    }
    // Código correcto: se consume y se entrega el pase de un solo uso que
    // el registro debe presentar (vale 15 minutos).
    const vtoken = crypto.randomBytes(24).toString('hex');
    db.prepare(`UPDATE email_verifications SET used=1, verified_token=?, verified_at=datetime('now') WHERE id=?`).run(vtoken, row.id);
    return send(res, 200, { ok: true, email: em, verification_token: vtoken });
  }
  // ---- Entrar con Google (v1.4.17) ----
  if (pathname === '/api/auth/google') {
    const idToken = String(body.id_token || body.credential || '').trim();
    if (!idToken) return send(res, 400, { ok: false, error: 'Falta el token de Google.' });
    if (!GOOGLE_CLIENT_ID) return send(res, 400, { ok: false, error: 'Entrar con Google aún no está activado en SanFerGo.', google_unavailable: true });
    let info;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 10000);
      const r = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken), { signal: ctrl.signal });
      clearTimeout(timer);
      info = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error('tokeninfo ' + r.status);
    } catch (e) { return send(res, 502, { ok: false, error: 'No se pudo verificar tu cuenta de Google. Inténtalo de nuevo.' }); }
    if (info.aud !== GOOGLE_CLIENT_ID || !info.email || info.email_verified !== 'true' || (info.exp && Number(info.exp) * 1000 < Date.now()))
      return send(res, 401, { ok: false, error: 'Esa cuenta de Google no se pudo verificar. Inténtalo de nuevo.' });
    const em = cleanEmail(info.email);
    let account = db.prepare('SELECT * FROM accounts WHERE email=?').get(em);
    if (account) {
      // El correo ya tiene cuenta (con contraseña o de Google): se enlaza,
      // no se crea otra. El correo queda marcado verificado por Google.
      db.prepare('UPDATE accounts SET email_verified=1 WHERE id=?').run(account.id);
      account = db.prepare('SELECT * FROM accounts WHERE id=?').get(account.id);
    } else {
      const nm = String(info.name || em.split('@')[0] || 'Usuario').trim().slice(0, 60);
      let base = cleanUsername(em.split('@')[0]).replace(/[^a-z0-9_]/g, '');
      if (base.length < 3) base = 'user_' + base;
      base = base.slice(0, 18);
      let un = base, n = 1;
      while (db.prepare('SELECT id FROM accounts WHERE username=?').get(un)) { n++; un = (base + n).slice(0, 20); }
      // Contraseña aleatoria que nadie conoce: la cuenta entra con Google.
      const { salt, hash } = hashPassword(crypto.randomBytes(32).toString('hex'));
      const pr = db.prepare('INSERT INTO passengers (name, phone, face_photo) VALUES (?,?,NULL)').run(nm, '');
      const passenger = db.prepare('SELECT * FROM passengers WHERE id=?').get(pr.lastInsertRowid);
      const r = db.prepare(`INSERT INTO accounts (name, username, phone, email, password_salt, password_hash, role, passenger_id, driver_id, email_verified)
        VALUES (?,?,NULL,?,?,?,'user',?,NULL,1)`).run(nm, un, em, salt, hash, passenger.id);
      account = db.prepare('SELECT * FROM accounts WHERE id=?').get(r.lastInsertRowid);
      // v1.4.67: igual que en el registro normal, si entró con el enlace
      // de recomendación (/?ref=<usuario>) se anota la recomendación.
      if (body.referral_code) recordReferral(body.referral_code, account);
    }
    // v1.4.30: una cuenta suspendida o bloqueada tampoco entra con Google.
    if (account.status === 'suspendido') return send(res, 400, { ok: false, error: suspendedMessage(account) });
    if (account.status === 'bloqueado') return send(res, 400, { ok: false, error: 'Tu cuenta está bloqueada. Contacta al administrador.' });
    const token = newSession(account.id);
    const passenger = account.passenger_id ? db.prepare('SELECT * FROM passengers WHERE id=?').get(account.passenger_id) : null;
    const driver = account.driver_id ? db.prepare('SELECT * FROM drivers WHERE id=?').get(account.driver_id) : null;
    return send(res, 200, { ok: true, account: publicAccount(account), token, passenger, driver: driver ? publicDriver(driver) : null });
  }
  // ---- Entrar con Facebook (v1.10.41), espejo de Google ----
  if (pathname === '/api/facebook-login') {
    const accessToken = String(body.access_token || '').trim();
    if (!accessToken) return send(res, 400, { ok: false, error: 'Falta el token de Facebook.' });
    if (!FACEBOOK_APP_ID || !FACEBOOK_APP_SECRET) return send(res, 400, { ok: false, error: 'Entrar con Facebook aún no está activado en SanFerGo.', facebook_unavailable: true });
    let me;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 10000);
      const appToken = FACEBOOK_APP_ID + '|' + FACEBOOK_APP_SECRET;
      const rd = await fetch('https://graph.facebook.com/debug_token?input_token=' + encodeURIComponent(accessToken) + '&access_token=' + encodeURIComponent(appToken), { signal: ctrl.signal });
      const dbg = await rd.json().catch(() => ({}));
      const d = dbg && dbg.data;
      if (!rd.ok || !d || d.is_valid !== true || String(d.app_id) !== String(FACEBOOK_APP_ID))
        { clearTimeout(timer); return send(res, 401, { ok: false, error: 'Esa cuenta de Facebook no se pudo verificar. Inténtalo de nuevo.' }); }
      const rm = await fetch('https://graph.facebook.com/me?fields=id,name,email,picture&access_token=' + encodeURIComponent(accessToken), { signal: ctrl.signal });
      clearTimeout(timer);
      me = await rm.json().catch(() => ({}));
      if (!rm.ok || !me.id) throw new Error('me ' + rm.status);
      if (String(me.id) !== String(d.user_id)) return send(res, 401, { ok: false, error: 'Esa cuenta de Facebook no se pudo verificar. Inténtalo de nuevo.' });
    } catch (e) { return send(res, 502, { ok: false, error: 'No se pudo verificar tu cuenta de Facebook. Inténtalo de nuevo.' }); }
    const fbId = String(me.id);
    const em = me.email ? cleanEmail(me.email) : '';
    let account = db.prepare('SELECT * FROM accounts WHERE facebook_id=?').get(fbId);
    if (!account && em) account = db.prepare('SELECT * FROM accounts WHERE email=?').get(em);
    if (account) {
      // Ya tiene cuenta (por Facebook, contraseña o Google): se enlaza.
      db.prepare('UPDATE accounts SET facebook_id=?, email_verified=CASE WHEN ?<>\'\' THEN 1 ELSE email_verified END WHERE id=?').run(fbId, em, account.id);
      account = db.prepare('SELECT * FROM accounts WHERE id=?').get(account.id);
    } else {
      const nm = String(me.name || (em ? em.split('@')[0] : 'Usuario')).trim().slice(0, 60);
      let base = em ? cleanUsername(em.split('@')[0]).replace(/[^a-z0-9_]/g, '') : ('fb_' + fbId).slice(0, 20);
      if (base.length < 3) base = 'user_' + base;
      base = base.slice(0, 18);
      let un = base, n = 1;
      while (db.prepare('SELECT id FROM accounts WHERE username=?').get(un)) { n++; un = (base + n).slice(0, 20); }
      const { salt, hash } = hashPassword(crypto.randomBytes(32).toString('hex'));
      const pr = db.prepare('INSERT INTO passengers (name, phone, face_photo) VALUES (?,?,NULL)').run(nm, '');
      const passenger = db.prepare('SELECT * FROM passengers WHERE id=?').get(pr.lastInsertRowid);
      const r = db.prepare(`INSERT INTO accounts (name, username, phone, email, password_salt, password_hash, role, passenger_id, driver_id, email_verified, facebook_id)
        VALUES (?,?,NULL,?,?,?,'user',?,NULL,?,?)`).run(nm, un, em || null, salt, hash, passenger.id, em ? 1 : 0, fbId);
      account = db.prepare('SELECT * FROM accounts WHERE id=?').get(r.lastInsertRowid);
      if (body.referral_code) recordReferral(body.referral_code, account);
    }
    if (account.status === 'suspendido') return send(res, 400, { ok: false, error: suspendedMessage(account) });
    if (account.status === 'bloqueado') return send(res, 400, { ok: false, error: 'Tu cuenta está bloqueada. Contacta al administrador.' });
    const token = newSession(account.id);
    const passenger = account.passenger_id ? db.prepare('SELECT * FROM passengers WHERE id=?').get(account.passenger_id) : null;
    const driver = account.driver_id ? db.prepare('SELECT * FROM drivers WHERE id=?').get(account.driver_id) : null;
    return send(res, 200, { ok: true, account: publicAccount(account), token, passenger, driver: driver ? publicDriver(driver) : null });
  }
  if (pathname === '/api/claim-account') {
    const { phone, password, username, name } = body;
    const ph = cleanPhone(phone);
    const un = cleanUsername(username);
    const pw = String(password || '');
    if (ph.length !== 10) return send(res, 400, { ok: false, error: 'Pon tu número de 10 dígitos.' });
    if (!/^[a-z0-9_]{3,20}$/.test(un)) return send(res, 400, { ok: false, error: 'El nombre de usuario debe tener de 3 a 20 letras, números o guion bajo.' });
    if (pw.length < 6) return send(res, 400, { ok: false, error: 'La contraseña debe tener al menos 6 caracteres.' });
    if (db.prepare('SELECT id FROM accounts WHERE phone=?').get(ph)) return send(res, 409, { ok: false, error: 'Ese número ya tiene cuenta. Inicia sesión con tu contraseña.' });
    if (db.prepare('SELECT id FROM accounts WHERE username=?').get(un)) return send(res, 409, { ok: false, error: 'Ese nombre de usuario ya está en uso. Elige otro.', field: 'username' });
    const passenger = db.prepare('SELECT * FROM passengers WHERE phone=?').get(ph);
    const driver = db.prepare('SELECT * FROM drivers WHERE phone=?').get(ph);
    if (!passenger && !driver) return send(res, 404, { ok: false, error: 'No hay ningún perfil con ese número.' });
    const nm = String(name || '').trim() || (passenger ? passenger.name : driver.name);
    const { salt, hash } = hashPassword(pw);
    const r = db.prepare(`INSERT INTO accounts (name, username, phone, email, password_salt, password_hash, role, passenger_id, driver_id)
      VALUES (?,?,?,NULL,?,?,'user',?,?)`).run(nm, un, ph, salt, hash, passenger ? passenger.id : null, driver ? driver.id : null);
    const account = db.prepare('SELECT * FROM accounts WHERE id=?').get(r.lastInsertRowid);
    const token = newSession(account.id);
    return send(res, 200, { ok: true, account: publicAccount(account), token, passenger, driver: driver ? publicDriver(driver) : null });
  }
  if (pathname === '/api/me') {
    const a = accountFromToken(q.get('token') || body.token);
    if (!a) return send(res, 401, { ok: false, error: 'Sesión no válida. Inicia sesión de nuevo.' });
    // v1.4.30: la sesión abierta de una cuenta suspendida o bloqueada se
    // cierra (el cliente la saca con este mensaje).
    if (a.status === 'suspendido') return send(res, 403, { ok: false, error: suspendedMessage(a) });
    if (a.status === 'bloqueado') return send(res, 403, { ok: false, error: 'Tu cuenta está bloqueada. Contacta al administrador.' });
    const passenger = a.passenger_id ? db.prepare('SELECT * FROM passengers WHERE id=?').get(a.passenger_id) : null;
    if (a.driver_id) expireStaleDriverPresence(); // v1.10.10: arranque con presencia efectiva
    const driver = a.driver_id ? db.prepare('SELECT * FROM drivers WHERE id=?').get(a.driver_id) : null;
    ensureStreakLaunchNotice(a); // v1.10.33 aviso unico racha a todos
    ensureVisitBusinessesNotice(a); // v1.10.38 aviso unico visiten negocios
    const promoMe = promoCreditsPayload(a.id); // v1.10.4
    return send(res, 200, { ok: true, account: publicAccount(a), passenger, driver: driver ? publicDriver(driver) : null, negocios_locked: negociosLocked(), mandados_locked: mandadosLocked(), referral_enabled: referralPromoEnabled(), promo_credits: promoMe.credits, promo_used_count: promoMe.used_count, streak: streakStatus(a) });
  }
  // v1.10.33: racha diaria (reclamar una vez por periodo mediodia-mediodia)
  if (pathname === '/api/streak') {
    const a = accountFromToken(body.token || q.get('token'));
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    return send(res, 200, { ok: true, streak: streakStatus(a), credits: promoCreditsForAccount(a.id) });
  }
  if (pathname === '/api/streak/claim') {
    const a = accountFromToken(body.token || q.get('token'));
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    const st = streakStatus(a);
    if (!st.can_claim) return send(res, 200, { ok: true, already_claimed: true, streak: st, credit: null, credits: promoCreditsForAccount(a.id) });
    const day = st.next_day;
    db.prepare('UPDATE accounts SET streak_count=?, streak_last_period=?, streak_cycle=? WHERE id=?').run(day, st.period, st.cycle, a.id);
    const amount = STREAK_REWARDS[day] || null;
    const credit = amount ? grantStreakCredit(a, day, amount) : null;
    // Marco de perfil (se queda el mas alto ganado).
    let frame = null;
    if (STREAK_FRAMES[day] && (STREAK_FRAME_RANK[STREAK_FRAMES[day]] || 0) > (STREAK_FRAME_RANK[a.streak_frame] || 0)) {
      frame = STREAK_FRAMES[day];
      db.prepare('UPDATE accounts SET streak_frame=? WHERE id=?').run(frame, a.id);
    }
    // Publicidad para negocios del dueno: dia 7 = 3 dias, dia 15 = 1 semana.
    let adsBoost = null;
    if (STREAK_ADS_DAYS[day]) {
      const owned = db.prepare("SELECT id, name, streak_ads_until FROM businesses WHERE owner_account_id=? AND status='activo'").all(a.id);
      if (owned.length) {
        const until = new Date(Date.now() + STREAK_ADS_DAYS[day] * 86400000);
        for (const b of owned) {
          const cur = b.streak_ads_until ? new Date(b.streak_ads_until) : null;
          const eff = cur && cur > until ? cur : until;
          db.prepare('UPDATE businesses SET streak_ads_until=? WHERE id=?').run(eff.toISOString(), b.id);
        }
        adsBoost = { days: STREAK_ADS_DAYS[day], until: until.toISOString(), businesses: owned.map(b => b.name) };
      }
    }
    const fresh = db.prepare('SELECT * FROM accounts WHERE id=?').get(a.id);
    return send(res, 200, { ok: true, already_claimed: false, streak: streakStatus(fresh), reward_amount: amount, credit, frame, ads_boost: adsBoost, credits: promoCreditsForAccount(a.id) });
  }
  // v1.10.4: créditos de la promo cita disponibles del cliente (para
  // el banner de inicio y el interruptor al pedir viaje/mandado).
  if (pathname === '/api/promo-credits') {
    const a = accountFromToken(body.token || q.get('token'));
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    const payload = promoCreditsPayload(a.id);
    return send(res, 200, { ok: true, credits: payload.credits, used_count: payload.used_count,
      referral_enabled: payload.referral_enabled, referral_hint: payload.referral_hint });
  }
  if (pathname === '/api/logout') {
    if (body.token) db.prepare('DELETE FROM sessions WHERE token=?').run(String(body.token));
    return send(res, 200, { ok: true });
  }
  if (pathname === '/api/link-profiles') {
    const a = accountFromToken(body.token);
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    const { passenger_id, driver_id } = body;
    if (passenger_id) {
      if (!validId(passenger_id)) return badId(res);
      const p = db.prepare('SELECT * FROM passengers WHERE id=?').get(passenger_id);
      if (!p) return send(res, 404, { ok: false, error: 'Pasajero no encontrado.' });
      // v1.4.21: sin teléfono en la cuenta no se puede comprobar que el
      // perfil sea suyo — una cuenta de Google sin teléfono adoptaba
      // cualquier chofer o pasajero (el selector "Elige tu perfil" lo
      // hacía con un toque). Y un perfil ya es de una sola cuenta.
      if (!a.phone) return send(res, 400, { ok: false, error: 'Tu cuenta no tiene teléfono registrado: no se puede enlazar este perfil.' });
      if (cleanPhone(p.phone) && cleanPhone(p.phone) !== a.phone) return send(res, 400, { ok: false, error: 'Ese perfil de pasajero tiene otro número.' });
      const otherP = db.prepare('SELECT id FROM accounts WHERE passenger_id=? AND id<>?').get(passenger_id, a.id);
      if (otherP) return send(res, 400, { ok: false, error: 'Ese perfil de pasajero ya está enlazado a otra cuenta.' });
      db.prepare('UPDATE accounts SET passenger_id=? WHERE id=?').run(passenger_id, a.id);
    }
    if (driver_id) {
      if (!validId(driver_id)) return badId(res);
      const d = db.prepare('SELECT * FROM drivers WHERE id=?').get(driver_id);
      if (!d) return send(res, 404, { ok: false, error: 'Conductor no encontrado.' });
      if (!a.phone) return send(res, 400, { ok: false, error: 'Tu cuenta no tiene teléfono registrado: no se puede enlazar este perfil.' });
      if (cleanPhone(d.phone) && cleanPhone(d.phone) !== a.phone) return send(res, 400, { ok: false, error: 'Ese perfil de chofer tiene otro número.' });
      const otherD = db.prepare('SELECT id FROM accounts WHERE driver_id=? AND id<>?').get(driver_id, a.id);
      if (otherD) return send(res, 400, { ok: false, error: 'Ese perfil de chofer ya está enlazado a otra cuenta.' });
      db.prepare('UPDATE accounts SET driver_id=? WHERE id=?').run(driver_id, a.id);
    }
    return send(res, 200, { ok: true, account: publicAccount(db.prepare('SELECT * FROM accounts WHERE id=?').get(a.id)) });
  }
  if (pathname === '/api/set-account-phone') {
    // v1.4.22: el blindaje de v1.4.21 (sin teléfono no se puede enlazar un
    // perfil) rompía dos flujos legítimos de las cuentas solo-correo
    // (Google): la tarjeta "Mi cuenta" y pedir un viaje sin perfil crean
    // el pasajero y luego lo enlazan. Aquí la cuenta registra su teléfono
    // UNA vez — con comprobación de duplicado, como en el registro — y el
    // enlace ya puede pasar con la comprobación de número.
    const a = accountFromToken(body.token);
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    if (a.phone) return send(res, 400, { ok: false, error: 'Tu cuenta ya tiene teléfono registrado.' });
    const ph = cleanPhone(body.phone);
    if (!ph || ph.length !== 10) return send(res, 400, { ok: false, error: 'Escribe un número de 10 dígitos.' });
    if (db.prepare('SELECT id FROM accounts WHERE phone=? AND id<>?').get(ph, a.id)) return send(res, 400, { ok: false, error: 'Ese número ya tiene cuenta.' });
    db.prepare('UPDATE accounts SET phone=? WHERE id=?').run(ph, a.id);
    return send(res, 200, { ok: true, account: publicAccount(db.prepare('SELECT * FROM accounts WHERE id=?').get(a.id)) });
  }
  if (pathname === '/api/update-account') {
    const a = accountFromToken(body.token);
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    const nm = String(body.name || '').trim();
    const un = body.username ? cleanUsername(body.username) : null;
    if (nm.length < 2) return send(res, 400, { ok: false, error: 'Pon tu nombre.' });
    if (un && !/^[a-z0-9_]{3,20}$/.test(un)) return send(res, 400, { ok: false, error: 'El nombre de usuario debe tener de 3 a 20 letras, números o guion bajo.' });
    if (un && un !== a.username && db.prepare('SELECT id FROM accounts WHERE username=?').get(un)) return send(res, 409, { ok: false, error: 'Ese nombre de usuario ya está en uso.', field: 'username' });
    db.prepare('UPDATE accounts SET name=?, username=? WHERE id=?').run(nm, un || a.username, a.id);
    return send(res, 200, { ok: true, account: publicAccount(db.prepare('SELECT * FROM accounts WHERE id=?').get(a.id)) });
  }

  // ---- Anuncios de entrada flotantes (v1.3.5) ----
  // El Inicio NO muestra anuncios. Al entrar a Viajes, Negocios o Mandados
  // aparece UN solo anuncio flotante, elegido AL AZAR entre los anuncios
  // activos que rotan en esa entrada (uno a la vez; con 2 anuncios, unas
  // veces uno y otras el otro, para cada usuario, tenga o no historial).
  // El anuncio es SOLO imagen, obligatoria para publicar. Libre (sin
  // enlace) o De un negocio (con selector de negocios activos; al tocarlo
  // va a su ficha).
  // /api/ads se conserva como lista de activos (compatibilidad y panel).
  // v1.10.14: 'home' (Inicio) es una superficie más. Los anuncios
  // viejos guardaron solo viajes/negocios/mandados (no existía la
  // opción): Inicio les queda ENCENDIDO por defecto (Premium app-wide
  // ya salía en el flotante de Inicio desde v1.10.12). Para apagarlo
  // al editar se guarda el centinela '__no_home', que distingue el
  // apagado explícito del anuncio viejo sin la opción.
  function adEntries(a) {
    try { const e = JSON.parse(a.entries || 'null');
      if (Array.isArray(e) && e.length) {
        const clean = e.filter(x => AD_ENTRIES.includes(x));
        if (!e.includes('__no_home') && !clean.includes('home')) clean.unshift('home');
        return clean;
      } } catch (e) {}
    return AD_ENTRIES.slice(); // anuncios viejos (sin entradas): rotan en todas
  }
  // v1.10.16: '__no_home' SOLO si el cliente nuevo lo apagó a
  // propósito (home_explicit). Un cliente viejo (sin casilla Inicio)
  // mandaba viajes/negocios/mandados y eso NO era apagar Inicio: se
  // guarda sin centinela y adEntries le enciende home por defecto.
  function storedAdEntries(entries, explicitNoHome) {
    const clean = (Array.isArray(entries) ? entries : []).filter(x => AD_ENTRIES.includes(String(x)));
    if (!clean.includes('home') && explicitNoHome !== false) clean.push('__no_home');
    return JSON.stringify(clean);
  }
  // v1.10.7: contrato de medios de un anuncio app-wide (tabla ads).
  // Causa del carrusel en blanco (foto del usuario 2026-12-11): el
  // anuncio horizontal guardaba su imagen SOLO en banner_image, con
  // image=NULL y format=NULL (slot panel del admin), y las fotos solo
  // se servían por /api/admin/ad-photos (403 para un cliente normal,
  // tras el aligeramiento v1.10.5). Un cliente que lee `image` (el
  // campo histórico) pintaba la caja beige vacía con puntos. Ahora
  // TODO anuncio trae campos explícitos por superficie y `image`
  // SIEMPRE trae una imagen usable (alias del banner en horizontal,
  // para clientes viejos); la superficie manda por format/campo:
  //   carrusel Negocios/chofer: carousel_image (= banner_image)
  //   flotante de entrada:      entry_image  (= vertical_image)
  //   inicio:                   home_image   (vertical Premium; v1.10.12 el flotante de Inicio la pinta vía entry_image, sin tarjeta inline)
  //   foto perezosa cliente:    photo_url -> GET /api/ad-photos?ids=
  // OJO: en un horizontal, image es alias del banner SOLO para
  // compatibilidad; NO es vertical (vertical_image/entry_image van
  // en null y /api/entry-ad sigue filtrando la fila cruda, así el
  // horizontal nunca rota como flotante).
  // v1.10.18 (usuario 2026-12-11 23:26): los anuncios de negocios
  // NO llegan al Inicio (se ve abarrotado); salen en Viajes,
  // Mandados y Negocios + popup de su perfil. Inicio = solo
  // anuncios del admin/SanFerGo (sin negocio y sin enlace en
  // business_ads).
  function adIsBusiness(a){
    if (a.business_id) return true;
    return !!db.prepare('SELECT id FROM business_ads WHERE ads_id=? LIMIT 1').get(a.id);
  }
  // v1.10.19: negocio en Inicio SOLO si 'home' quedó guardado, y eso
  // solo pasa si el admin lo palomeó en Editar (la migración quitó el
  // home viejo y la dueña nunca lo puede mandar).
  function adHomeStored(a){
    try { const e = JSON.parse(a.entries || 'null'); return Array.isArray(e) && e.includes('home'); } catch (e) { return false; }
  }
  function adEntriesVisible(a, isBiz){
    const e = adEntries(a);
    return (isBiz && !adHomeStored(a)) ? e.filter(x => x !== 'home') : e;
  }
  function adWithBusiness(a) {
    if (!a) return null;
    let businessName = null;
    if (a.business_id) { const b = db.prepare('SELECT name FROM businesses WHERE id=?').get(a.business_id); businessName = b ? b.name : null; }
    const vertical = (a.format === 'vertical' || !a.format) ? (a.image || null) : null;
    const horizontal = a.banner_image || null;
    const format = a.format || (horizontal && !vertical ? 'horizontal' : (vertical && !horizontal ? 'vertical' : null));
    return { ...a, format,
      image: vertical || horizontal, banner_image: horizontal,
      vertical_image: vertical, horizontal_image: horizontal,
      carousel_image: horizontal, entry_image: vertical,
      home_image: (a.format === 'vertical' || !a.format) ? vertical : null, // v1.10.16: vertical del admin nace con format NULL
      video: a.video || null, video_poster: vertical,
      has_image: !!(vertical || horizontal), has_banner_image: !!horizontal,
      has_video: !!a.video,
      photo_url: '/api/ad-photos?ids=' + a.id,
      is_business_ad: adIsBusiness(a),
      entries: adEntriesVisible(a, adIsBusiness(a)), business_name: businessName };
  }
  // v1.10.7: mismo contrato para la publicidad propia del negocio
  // (tabla business_ads: UNA imagen en `image` según format, o el
  // video). El banner del perfil ahora también trae banner_image /
  // horizontal_image / carousel_image; el popup trae vertical_image /
  // entry_image y video_poster (null en video: no hay póster guardado,
  // el cliente pinta el video o nada, nunca una caja vacía).
  function bizAdPublic(ba) {
    if (!ba) return null;
    const fmt = ba.format || 'horizontal';
    const img = ba.image || null;
    const vertical = fmt === 'vertical' ? img : null;
    const horizontal = fmt === 'horizontal' ? img : null;
    return { ...ba, format: fmt, image: img,
      banner_image: horizontal, vertical_image: vertical,
      horizontal_image: horizontal, carousel_image: horizontal,
      entry_image: vertical, home_image: vertical,
      video: ba.video || null, video_poster: vertical,
      has_image: !!img, has_banner_image: !!horizontal,
      has_video: !!ba.video,
      entries: adEntries(ba).filter(x => x !== 'home'), photo_url: '/api/business-ad-photos?ids=' + ba.id };
  }
  // v1.6.8: un anuncio de un negocio sale en toda la app (carrusel,
  // flotante de entrada, inicio) si está aprobado y el negocio es
  // Premium AHORA MISMO. Ya no hay alcance elegido: el Premium lo
  // pone en toda la app solo; sin Premium, la publicidad es solo de
  // su perfil (popup/banner propio, gratis). Los anuncios del admin
  // (sin fila en business_ads) se muestran como antes.
  function adVisibleAppWide(a){
    // (v1.7.7) El video NUNCA sale en toda la app: solo vive en el
    // perfil del negocio (popup al abrirlo). Aunque quede una fila
    // vieja con formato video en ads, aquí se esconde.
    if (a.format === 'video') return false;
    const ba = db.prepare(`SELECT * FROM business_ads WHERE ads_id=? ORDER BY id DESC LIMIT 1`).get(a.id);
    if(!ba) return true;
    if(ba.status !== 'aprobado') return false;
    const b = db.prepare('SELECT premium_until, streak_ads_until FROM businesses WHERE id=?').get(a.business_id);
    return businessAdsBoostActive(b);
  }
  if (pathname === '/api/ads') {
    // v1.10.7: ?surface=carousel|home|entry recorta los medios que
    // esa superficie no usa (el payload completo traía vertical +
    // banner + video en base64 y competía con la carga de Negocios
    // detrás del flotante). Sin surface: payload completo de siempre.
    const surface = String(q.get('surface') || '');
    let ads = db.prepare('SELECT * FROM ads WHERE active=1 ORDER BY id DESC').all().filter(adVisibleAppWide).map(adWithBusiness);
    if (surface === 'carousel') ads = ads.filter(a => a.carousel_image).map(a => ({ ...a, image: a.carousel_image, vertical_image: null, entry_image: null, home_image: null, video: null, video_poster: null }));
    // v1.10.16: surface=home también trae verticales del admin (sin business_id)
    else if (surface === 'home') ads = ads.filter(a => a.home_image && a.entries.includes('home')).map(a => ({ ...a, banner_image: null, horizontal_image: null, carousel_image: null, video: null })); // v1.10.19: Inicio admin + negocio solo con paloma del admin
    else if (surface === 'entry') ads = ads.filter(a => a.entry_image).map(a => ({ ...a, banner_image: null, horizontal_image: null, carousel_image: null, video: null }));
    return send(res, 200, { ok: true, ads });
  }
  // v1.10.7: fotos de anuncios app-wide para un cliente NORMAL (antes
  // solo existía /api/admin/ad-photos, 403 sin admin: un cliente que
  // pidiera la foto perezosa se quedaba con la caja en blanco). Solo
  // anuncios activos y visibles en toda la app; sin ids, todos ellos.
  if (pathname === '/api/ad-photos') {
    const ids = parseIdsParam(q, body);
    let rows = db.prepare('SELECT * FROM ads WHERE active=1 ORDER BY id DESC').all().filter(adVisibleAppWide);
    if (ids.length) rows = rows.filter(a => ids.includes(a.id));
    return send(res, 200, { ok: true, ads: rows.map(a => { const p = adWithBusiness(a);
      return { id: p.id, format: p.format, image: p.image, banner_image: p.banner_image,
        vertical_image: p.vertical_image, horizontal_image: p.horizontal_image,
        carousel_image: p.carousel_image, entry_image: p.entry_image,
        home_image: p.home_image, video: p.video, video_poster: p.video_poster,
        has_image: p.has_image, has_banner_image: p.has_banner_image, has_video: p.has_video }; }) });
  }
  // v1.10.7: fotos de la publicidad propia aprobada (perfil: banner /
  // popup / video) para un cliente normal; la de admin sigue igual.
  if (pathname === '/api/business-ad-photos') {
    const ids = parseIdsParam(q, body);
    if (!ids.length) return send(res, 200, { ok: true, ads: [] });
    const rows = db.prepare(`SELECT * FROM business_ads WHERE status='aprobado' AND id IN (${inPlaceholders(ids)})`).all(...ids);
    const byId = new Map(rows.map(r => [r.id, bizAdPublic(r)]));
    return send(res, 200, { ok: true, ads: ids.filter(id => byId.has(id)).map(id => byId.get(id)) });
  }
  if (pathname === '/api/entry-ad') {
    const entry = String(q.get('entry') || 'viajes');
    if (entry !== 'home' && !AD_ENTRIES.includes(entry)) return send(res, 400, { ok: false, error: 'Entrada no válida: home, viajes, negocios o mandados.' });
    const all = db.prepare('SELECT * FROM ads WHERE active=1 ORDER BY id ASC').all()
      // (v1.8.2) El flotante es SOLO vertical: solo admite anuncios con
      // 'image' (la vertical). Un anuncio solo-horizontal ('banner_image')
      // pertenece al carrusel, nunca al flotante; el video nunca sale en
      // toda la app (adVisibleAppWide también lo esconde).
      // v1.10.12: Inicio (entry=home) usa el MISMO flotante en vez de la
      // tarjeta inline que recortaba la vertical: rota al azar entre
      // las verticales de negocios Premium (adVisibleAppWide exige
      // Premium vigente), sin mirar `entries` — los anuncios viejos
      // guardaron solo viajes/negocios/mandados y también deben salir
      // en Inicio, como salían en la tarjeta. Sin vertical Premium:
      // ad=null y no hay popup.
      // v1.10.16 (usuario 2026-12-11 22:58): el flotante de Inicio no
      // rotaba — solo salía la pizza. Causa: el filtro exigía
      // business_id y format='vertical', y la vertical subida por el
      // ADMIN (Valmar) nace sin negocio o con format NULL, así que el
      // pool quedaba en 1. Ahora Inicio admite verticales del admin
      // (libres o vinculadas, legacy con home por defecto vía
      // adEntries) y de negocios Premium; el Free sigue fuera por
      // adVisibleAppWide y el '__no_home' explícito se respeta.
      .filter(a => entry === 'home'
        ? ((a.format === 'vertical' || !a.format) && a.image && (adIsBusiness(a) ? adHomeStored(a) : adEntries(a).includes('home')) && adVisibleAppWide(a))
        : (a.image && adEntries(a).includes(entry) && adVisibleAppWide(a))).map(adWithBusiness);
    if (!all.length) return send(res, 200, { ok: true, ad: null });
    // Sorteo AL AZAR entre TODOS los anuncios activos de esta entrada, sin
    // preferencia por historial: con historial la persona también debe ver
    // los demás anuncios.
    const pool = all;
    const ad = pool[Math.floor(Math.random() * pool.length)];
    return send(res, 200, { ok: true, ad });
  }
  if (pathname === '/api/admin-ads') {
    const a = accountFromToken(q.get('token') || body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    // v1.10.5: ligero, sin imágenes/video en base64 (van por
    // /api/admin/ad-photos cuando la pantalla las necesita).
    const rows = db.prepare(`SELECT ads.id, ads.title, ads.text, ads.business_id, ads.label, ads.entries,
      ads.active, ads.created_at, ads.format, b.name AS business_name,
      (ads.image IS NOT NULL AND ads.image <> '') AS has_image,
      (ads.banner_image IS NOT NULL AND ads.banner_image <> '') AS has_banner_image,
      (ads.video IS NOT NULL AND ads.video <> '') AS has_video,
      EXISTS(SELECT 1 FROM business_ads ba WHERE ba.ads_id=ads.id) AS linked_biz
      FROM ads LEFT JOIN businesses b ON b.id=ads.business_id ORDER BY ads.id DESC`).all();
    const ads = rows.map(r => { const isBiz = !!(r.business_id || r.linked_biz); return { ...r, image: null, banner_image: null, video: null,
      has_image: !!r.has_image, has_banner_image: !!r.has_banner_image, has_video: !!r.has_video,
      is_business_ad: isBiz,
      entries: adEntriesVisible(r, isBiz), business_name: r.business_name || null }; });
    return send(res, 200, { ok: true, ads, total: ads.length });
  }
  if (pathname === '/api/admin/ad-photos') {
    const a = accountFromToken(q.get('token') || body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    const ids = parseIdsParam(q, body);
    if (!ids.length) return send(res, 200, { ok: true, ads: [] });
    const rows = db.prepare(`SELECT id, image, banner_image FROM ads WHERE id IN (${inPlaceholders(ids)})`).all(...ids);
    const byId = new Map(rows.map(r => [r.id, r]));
    return send(res, 200, { ok: true, ads: ids.filter(id => byId.has(id)).map(id => byId.get(id)) });
  }
  if (pathname === '/api/create-ad') {
    const a = accountFromToken(body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    // El anuncio es SOLO imagen: la imagen es obligatoria para publicar.
    if (!body.image || String(body.image).length < 100) return send(res, 400, { ok: false, error: 'El anuncio es solo imagen: sube una imagen para publicarlo.' });
    const label = String(body.label || body.title || '').trim().slice(0, 120) || null;
    const kind = body.kind || (body.business_id ? 'negocio' : 'libre');
    let businessId = null;
    if (kind === 'negocio') {
      businessId = parseInt(body.business_id, 10) || null;
      const b = businessId ? db.prepare('SELECT * FROM businesses WHERE id=?').get(businessId) : null;
      if (!b || b.status !== 'activo') return send(res, 400, { ok: false, error: 'Elige un negocio activo para vincular el anuncio.' });
    }
    let entries = AD_ENTRIES.slice();
    // v1.4.30: UN anuncio, DOS imágenes — 'image' es la vertical del
    // flotante de entrada; 'banner_image' es la horizontal del panel de
    // Negocios. El cliente manda la imagen subida y el slot que llena.
    const slot = String(body.slot || 'flotante');
    if (!['flotante', 'panel'].includes(slot)) return send(res, 400, { ok: false, error: 'Ubicación del anuncio no válida: flotante o panel de Negocios.' });
    if (slot === 'panel') entries = ['negocios']; // panel: nunca flotante (storedAdEntries apaga home)
    else if (Array.isArray(body.entries) && body.entries.length) {
      const clean = body.entries.filter(x => AD_ENTRIES.includes(String(x)));
      if (clean.length) entries = clean;
    }
    if (kind === 'negocio') entries = entries.filter(x => x !== 'home'); // v1.10.18: negocio nunca en Inicio
    // De un negocio: si el negocio YA tiene anuncio, se actualiza EL
    // MISMO (su slot), sin duplicar y sin tocar el otro slot; el banner
    // tampoco toca las entradas. Libre: siempre se crea uno nuevo.
    if (kind === 'negocio') {
      const prev = db.prepare('SELECT * FROM ads WHERE business_id=? ORDER BY id DESC LIMIT 1').get(businessId);
      if (prev) {
        if (slot === 'panel') db.prepare('UPDATE ads SET banner_image=? WHERE id=?').run(body.image, prev.id);
        else db.prepare('UPDATE ads SET image=?, entries=? WHERE id=?').run(body.image, storedAdEntries(entries, body.home_explicit === true), prev.id);
        return send(res, 200, { ok: true, ad: adWithBusiness(db.prepare('SELECT * FROM ads WHERE id=?').get(prev.id)) });
      }
    }
    const r = db.prepare('INSERT INTO ads (title, text, image, banner_image, business_id, label, entries, active) VALUES (?,?,?,?,?,?,?,1)')
      .run(label, null, slot === 'panel' ? null : body.image, slot === 'panel' ? body.image : null, businessId, label, storedAdEntries(entries, slot === 'panel' ? true : body.home_explicit === true));
    return send(res, 200, { ok: true, ad: adWithBusiness(db.prepare('SELECT * FROM ads WHERE id=?').get(r.lastInsertRowid)) });
  }
  if (pathname === '/api/set-ad-active') {
    const a = accountFromToken(body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    if (!validId(body.ad_id)) return badId(res);
    db.prepare('UPDATE ads SET active=? WHERE id=?').run(body.active ? 1 : 0, body.ad_id);
    return send(res, 200, { ok: true });
  }
  // v1.10.18: el admin marca en la tarjeta de cada anuncio dónde
  // aparece (Inicio/Viajes/Negocios/Mandados); se guarda al instante.
  // Negocio: Inicio solo con la paloma del admin (v1.10.19).
  if (pathname === '/api/admin/set-ad-entries') {
    const a = accountFromToken(body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    if (!validId(body.ad_id)) return badId(res);
    const ad = db.prepare('SELECT * FROM ads WHERE id=?').get(body.ad_id);
    if (!ad) return send(res, 404, { ok: false, error: 'Anuncio no encontrado.' });
    if (!Array.isArray(body.entries)) return send(res, 400, { ok: false, error: 'Elige dónde aparece el anuncio.' });
    const isBiz = adIsBusiness(ad);
    // v1.10.19: override del admin — si palomea Inicio en un anuncio
    // de negocio, SÍ sale en Inicio; sin paloma queda fuera.
    const clean = body.entries.map(String).filter(x => AD_ENTRIES.includes(x));
    const stored = storedAdEntries(clean, true);
    db.prepare('UPDATE ads SET entries=? WHERE id=?').run(stored, ad.id);
    db.prepare('UPDATE business_ads SET entries=? WHERE ads_id=?').run(stored, ad.id);
    return send(res, 200, { ok: true, ad_id: ad.id, is_business_ad: isBiz, entries: clean });
  }
  if (pathname === '/api/delete-ad') {
    const a = accountFromToken(body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    if (!validId(body.ad_id)) return badId(res);
    db.prepare('DELETE FROM ads WHERE id=?').run(body.ad_id);
    return send(res, 200, { ok: true });
  }
  // ---- Tiendas (catálogo; la edición llega cuando se reactive Negocios) ----
  if (pathname === '/api/stores') {
    const stores = db.prepare('SELECT * FROM stores WHERE active=1 ORDER BY id ASC').all()
      .map(s => ({ ...s, products: db.prepare('SELECT * FROM store_products WHERE store_id=? ORDER BY id ASC').all(s.id) }));
    return send(res, 200, { ok: true, stores });
  }
  if (pathname === '/api/admin-stores') {
    const a = accountFromToken(q.get('token') || body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    const stores = db.prepare('SELECT * FROM stores ORDER BY id ASC').all()
      .map(s => ({ ...s, products: db.prepare('SELECT * FROM store_products WHERE store_id=? ORDER BY id ASC').all(s.id) }));
    return send(res, 200, { ok: true, stores });
  }
  // ---- Negocios (v1.3.5) ----
  // v1.4.64: CANDADO de Negocios — por defecto BLOQUEADO (sin fila en
  // admin_state = bloqueado). Solo entran el perfil del dueño
  // (@thegrafferz10) y el admin; el admin lo abre/cierra desde el panel
  // (POST /api/admin/set-negocios-locked). El candado se aplica en el
  // SERVIDOR, no solo se esconde en el cliente: los dos endpoints que
  // sirven el contenido de Negocios a los pasajeros (/api/businesses y
  // /api/business) devuelven 403 con locked:true a quien no esté exento.
  function negociosLocked(){
    const row = db.prepare(`SELECT value FROM admin_state WHERE key='negocios_locked'`).get();
    return !row || row.value === '1'; // sin fila = bloqueado (v1.10.26: la fila explícita del admin manda; Negocios trae '0')
  }
  function negociosExempt(a){ return !!a && (a.role === 'admin' || a.username === 'thegrafferz10'); }
  function negociosLockError(){ return { ok: false, locked: true, error: 'Negocios está bloqueado por ahora.' }; }
  // v1.4.79: CANDADO de Mandados — mientras se afina el flujo, por
  // defecto BLOQUEADO (sin fila en admin_state = bloqueado). Solo entran
  // el perfil del dueño (@thegrafferz10) y el admin; el admin lo
  // abre/cierra desde el panel (POST /api/admin/set-mandados-locked).
  // Espejo del candado de Negocios (v1.4.64): mismo almacenamiento
  // (admin_state), misma exención, mismo valor seguro por defecto. Se
  // aplica en el SERVIDOR al publicar un mandado (/api/create-request
  // con kind='mandado' devuelve 403 con locked:true a quien no esté
  // exento); la bandeja del chofer y los mandados ya publicados no se
  // tocan. Los viajes nunca pasan por este candado.
  function mandadosLocked(){
    const row = db.prepare(`SELECT value FROM admin_state WHERE key='mandados_locked'`).get();
    return !row || row.value === '1'; // sin fila = bloqueado (v1.10.26: Mandados bloqueado a propósito por el admin)
  }
  function mandadosExempt(a){ return !!a && (a.role === 'admin' || a.username === 'thegrafferz10'); }
  function mandadosLockError(){ return { ok: false, locked: true, error: 'Mandados está bloqueado por ahora.' }; }
  // Negocios activos y visibles para todos. (v1.7.8) Orden: primero
  // los ABIERTOS (Premium antes que gratis) y luego los CERRADOS
  // (también Premium antes que gratis), con sus productos: el abierto
  // es el efectivo (override manual vigente u horario), así un negocio
  // cerrado se va hasta abajo junto con todo lo que vende.
  if (pathname === '/api/businesses') {
    const a = accountFromToken(q.get('token') || body.token);
    if (negociosLocked() && !negociosExempt(a)) return send(res, 403, negociosLockError());
    const list = db.prepare(`SELECT * FROM businesses WHERE status='activo' ORDER BY id ASC`).all()
      .map(publicBusinessLight)
      .sort((x, y) => (y.open - x.open) || (y.is_premium - x.is_premium) || (x.id - y.id));
    return send(res, 200, { ok: true, businesses: list });
  }
  // (v1.7.9) Solo el abierto efectivo de cada negocio activo, sin fotos
  // ni productos: es lo que el sondeo de apertura/cierre pide cada ~60 s
  // para voltear el chip ABIERTO/CERRADO con la app ya abierta, sin
  // bajar la lista completa (que pesa megabytes por las fotos base64).
  if (pathname === '/api/business-open') {
    const list = db.prepare(`SELECT id, open, open_manual_at, schedule FROM businesses WHERE status='activo' ORDER BY id ASC`).all()
      .map(b => { const effectiveOpen = bizEffectiveOpen(b); return { id: b.id, open: effectiveOpen, open_manual: effectiveOpen }; });
    return send(res, 200, { ok: true, businesses: list });
  }
  // (v1.8.1) Fotos perezosas de la lista: SOLO las fotos (portada,
  // logo y fotos de productos/servicios) de los negocios activos, sin
  // metadatos. El cliente pinta primero la lista ligera
  // (/api/businesses, sin fotos) y luego baja estas fotos en segundo
  // plano. Mismo candado que /api/businesses; sin `ids` trae todos.
  if (pathname === '/api/business-photos') {
    const a = accountFromToken(q.get('token') || body.token);
    if (negociosLocked() && !negociosExempt(a)) return send(res, 403, negociosLockError());
    const ids = (q.get('ids') || '').split(',').map(s => parseInt(s, 10)).filter(n => Number.isFinite(n) && n > 0);
    // (v1.8.1) Activos para todos; los PROPIOS también aunque no estén
    // activos (pendiente/suspendido): la dueña necesita la foto de su
    // negocio en Administrar aunque esté suspendido, para no perderla
    // al guardar la ficha.
    let rows;
    // v1.10.5: el admin recibe negocios de CUALQUIER estado (también
    // pendiente/suspendido, para las fotos del panel); los demás igual.
    if (a && a.role === 'admin') rows = db.prepare(`SELECT id, photo, logo FROM businesses ORDER BY id ASC`).all();
    else if (a) rows = db.prepare(`SELECT id, photo, logo FROM businesses WHERE status='activo' OR owner_account_id=? ORDER BY id ASC`).all(a.id);
    else rows = db.prepare(`SELECT id, photo, logo FROM businesses WHERE status='activo' ORDER BY id ASC`).all();
    if (ids.length) rows = rows.filter(b => ids.includes(b.id));
    return send(res, 200, { ok: true, businesses: rows.map(b => ({
      id: b.id, photo: b.photo || null, logo: b.logo || null,
      products: businessProducts(b.id).map(p => ({ id: p.id, image: p.image || null })),
      services: businessServices(b.id).map(s => ({ id: s.id, image: s.image || null })),
    })) });
  }
  if (pathname === '/api/business') {
    const a = accountFromToken(q.get('token') || body.token);
    const bid = q.get('id');
    if (!validId(bid)) return badId(res);
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(bid);
    if (!b) return send(res, 404, { ok: false, error: 'Negocio no encontrado.' });
    // v1.6.0: la dueña (o el admin) puede ver el negocio aunque siga
    // pendiente — así lo configura desde su perfil antes de que se
    // active; para los demás sigue sin existir hasta que se active.
    // v1.10.6: is_owner es SOLO la dueña verdadera. Antes incluía al
    // admin y al visitar cualquier negocio como cliente le salían los
    // controles de dueña (Agregar/Editar/Borrar, Configuración) en
    // todos los estilos. El admin conserva ver pendientes, pero su
    // vista del perfil es de cliente.
    const isOwner = isBusinessOwner(a, b);
    const canViewNonActive = isOwner || !!(a && a.role === 'admin');
    // El candado de Negocios esconde la sección a los clientes, pero no
    // a la dueña de su propio negocio: si no pudiera abrir su perfil, no
    // podría configurarlo antes de que se active.
    if (negociosLocked() && !negociosExempt(a) && !isOwner) return send(res, 403, negociosLockError());
    // Suspendido no se ve en la ficha pública para nadie (ni la dueña ni
    // el admin: ellos lo ven en el panel): el negocio queda fuera de
    // Negocios hasta que se reactive.
    if (b.status === 'suspendido') return send(res, 404, { ok: false, error: 'Negocio no encontrado.' });
    if (b.status !== 'activo' && !canViewNonActive) return send(res, 404, { ok: false, error: 'Negocio no encontrado.' });
    if (b.status === 'activo') { try { db.prepare('UPDATE businesses SET views = COALESCE(views,0)+1 WHERE id=?').run(b.id); } catch (e) {} }
    const out = publicBusiness(db.prepare('SELECT * FROM businesses WHERE id=?').get(b.id));
    out.is_owner = isOwner ? 1 : 0;
    // v1.10.11: conteos de la colaboración solo para dueña/admin (tarjeta Premium).
    if (isOwner || (a && a.role === 'admin')) out.promo_stats = promoStatsForBusiness(b.id);
    out.following = a && db.prepare('SELECT 1 FROM business_follows WHERE business_id=? AND account_id=?').get(b.id, a.id) ? 1 : 0;
    out.liked = a && db.prepare('SELECT 1 FROM business_likes WHERE business_id=? AND account_id=?').get(b.id, a.id) ? 1 : 0;
    // v1.6.4: la publicidad propia aprobada del negocio (gratis, con o sin
    // Premium): la vertical o el video salen como popup al abrir el
    // perfil; la horizontal sale como banner dentro del perfil.
    // (v1.6.8) Bienvenida al azar: si el negocio tiene vertical Y video,
    // cada vez que se abre el perfil se sortea UNO solo (nunca los dos).
    out.approved_ad_popup = bizAdPublic(db.prepare(`SELECT * FROM business_ads WHERE business_id=? AND status='aprobado' AND format IN ('vertical','video') ORDER BY RANDOM() LIMIT 1`).get(b.id) || null);
    // (v1.7.2) Todos los anuncios de popup aprobados (vertical + video):
    // el cliente sortea uno en CADA apertura del perfil. Antes el
    // servidor sorteaba uno solo por carga y el caché (v1.7.0) lo
    // congelaba, así el video nunca salía al entrar y salir del perfil.
    out.approved_ad_popups = db.prepare(`SELECT * FROM business_ads WHERE business_id=? AND status='aprobado' AND format IN ('vertical','video') ORDER BY id`).all(b.id).map(bizAdPublic);
    out.approved_ad_banner = bizAdPublic(db.prepare(`SELECT * FROM business_ads WHERE business_id=? AND status='aprobado' AND format='horizontal' ORDER BY id DESC LIMIT 1`).get(b.id) || null);
    // (v1.6.9) Formatos con anuncio activo: la pantalla de subir
    // publicidad avisa debajo de cada tarjeta si ya hay uno en ese
    // formato (en Free, subir otro lo reemplaza).
    out.active_ad_formats = db.prepare(`SELECT DISTINCT format FROM business_ads WHERE business_id=? AND status='aprobado'`).all(b.id).map(r => r.format);
    // v1.10.43: Promocion del negocio: la duena ve sus anuncios
    // activos y pausados arriba (pausar/reactivar/borrar); las
    // opciones de subir van abajo. Cliente/admin no reciben my_ads.
    out.my_ads = isOwner ? db.prepare(`SELECT * FROM business_ads WHERE business_id=? AND status IN ('aprobado','pausado') ORDER BY id DESC`).all(b.id).map(bizAdPublic) : [];
    out.has_vertical_ad = out.active_ad_formats.includes('vertical') ? 1 : 0; // v1.10.11: aviso-anuncio a la dueña sin vertical
    { const va = db.prepare(`SELECT entries FROM business_ads WHERE business_id=? AND format='vertical' AND status='aprobado' ORDER BY id DESC LIMIT 1`).get(b.id);
      out.vertical_ad_entries = va ? adEntries(va).filter(x => x !== 'home') : null; } // v1.10.14: precarga de casillas al editar
    return send(res, 200, { ok: true, business: out });
  }
  // Crear un negocio = mandar solicitud. (v1.9.7) Ya no se pregunta el
  // tipo: se deriva de la categoría. Gratis: SOLO un negocio por cuenta.
  if (pathname === '/api/request-business') {
    const a = accountFromToken(body.token);
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    const name = String(body.name || '').trim();
    const categoryIn = String(body.category || '').trim().slice(0, 60) || null;
    const type = bizTypeForCatSrv(categoryIn) || String(body.type || '').trim();
    if (!BIZ_TYPES.includes(type)) return send(res, 400, { ok: false, error: 'Elige la categoría de tu negocio.' });
    if (name.length < 2 || name.length > 80) return send(res, 400, { ok: false, error: 'Pon el nombre del negocio.' });
    const whatsapp = String(body.whatsapp || '').trim();
    if (!whatsapp) return send(res, 400, { ok: false, error: 'Pon el WhatsApp del negocio.' });
    if (!businessIsPremium({ premium_until: (db.prepare('SELECT premium_until FROM businesses WHERE owner_account_id=? AND premium_until IS NOT NULL ORDER BY premium_until DESC LIMIT 1').get(a.id) || {}).premium_until }) && ownerBusinessCount(a.id) >= FREE_BIZ_LIMIT) {
      return send(res, 400, { ok: false, error: 'La versión gratis permite crear solo un negocio por cuenta. Activa el paquete Premium ($100 al mes) para crear más negocios.' });
    }
    const category = categoryIn;
    const colony = String(body.colony || '').trim().slice(0, 60) || null;
    const schedule = String(body.schedule || '').trim().slice(0, 120) || null;
    let deliveryFee = Number(body.delivery_fee);
    if (!Number.isFinite(deliveryFee)) deliveryFee = BIZ_DELIVERY_FEE;
    deliveryFee = Math.max(20, Math.round(deliveryFee / 5) * 5); // de $20 en adelante, de cinco en cinco
    const style = bizStyleOrNull(body.style) || bizStyleForCatSrv(category); // v1.9.7: estilo preseleccionado según la categoría si el cliente no manda uno válido
    const r = db.prepare(`INSERT INTO businesses (owner_account_id, name, type, description, whatsapp, photo, logo, status, open, category, colony, schedule, delivery_fee, style)
      VALUES (?,?,?,?,?,?,?, 'pendiente', 1, ?,?,?,?,?)`).run(a.id, name, type, String(body.description || '').trim() || null, whatsapp, body.photo || null, body.logo || null, category, colony, schedule, deliveryFee, style);
    return send(res, 200, { ok: true, pending: true, message: 'Tu solicitud se mandó al administrador. Cuando la active, tu negocio aparecerá en Negocios.', business: publicBusiness(db.prepare('SELECT * FROM businesses WHERE id=?').get(r.lastInsertRowid)) });
  }
  if (pathname === '/api/my-businesses') {
    const a = accountFromToken(body.token || q.get('token'));
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    // (v1.8.1) También ligera: renderBizMain la espera ANTES que la
    // lista pública, así que con fotos pesaba lo mismo (~MB) para la
    // dueña. La foto del avatar de Administrar llega perezosa con
    // /api/business-photos; la pantalla de Administrar usa /api/business
    // (completa) para no perder la foto al guardar la ficha.
    const list = db.prepare('SELECT * FROM businesses WHERE owner_account_id=? ORDER BY id ASC').all(a.id)
      .map(b => ({ ...publicBusinessLight(b), promo_stats: promoStatsForBusiness(b.id),
        has_vertical_ad: db.prepare(`SELECT 1 FROM business_ads WHERE business_id=? AND status='aprobado' AND format='vertical'`).get(b.id) ? 1 : 0 })); // v1.10.11
    return send(res, 200, { ok: true, businesses: list });
  }
  // (v1.10.1) Visita a un negocio: avisa a la dueña en la app
  // ('👀 ¡Están viendo tu negocio!'), máx. 1 por visitante+negocio
  // por hora. La visita de la propia dueña o del admin no cuenta.
  // Sin identidad del visitante en el aviso. Push web si hay VAPID.
  if (pathname === '/api/business-visit') {
    const a = accountFromToken(body.token || q.get('token'));
    const bid = body.business_id || body.id || q.get('id');
    if (!validId(bid)) return badId(res);
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(bid);
    if (!b || b.status !== 'activo') return send(res, 200, { ok: true, notified: false });
    if (a && (a.id === b.owner_account_id || a.role === 'admin')) return send(res, 200, { ok: true, notified: false, own: true });
    let visitorKey = a ? ('acct:' + a.id) : String(body.visitor_key || '').trim().slice(0, 80);
    if (!visitorKey) {
      const raw = String((req.headers && req.headers['x-forwarded-for']) || req.socket.remoteAddress || '') + '|' + String((req.headers && req.headers['user-agent']) || '');
      visitorKey = 'anon:' + crypto.createHash('sha256').update(raw).digest('hex').slice(0, 32);
    }
    const recent = db.prepare(`SELECT id FROM owner_notifications WHERE business_id=? AND visitor_key=? AND created_at > datetime('now','-60 minutes') ORDER BY id DESC LIMIT 1`).get(b.id, visitorKey);
    if (recent) return send(res, 200, { ok: true, notified: false, throttled: true });
    const title = '👀 ¡Están viendo tu negocio!';
    const bodyTxt = 'Alguien entró a ver ' + b.name + ' hace un momento.';
    const r = db.prepare(`INSERT INTO owner_notifications (owner_account_id, business_id, type, title, body, visitor_key, link_target, link_id) VALUES (?,?, 'visit', ?, ?, ?, 'negocio', ?)`)
      .run(b.owner_account_id, b.id, title, bodyTxt, visitorKey, b.id);
    sendPushToAccount(b.owner_account_id, bodyTxt, 'biz-visit-' + b.id, title);
    return send(res, 200, { ok: true, notified: true, id: r.lastInsertRowid });
  }
  // v1.10.20: notificaciones del administrador.
  if (pathname === '/api/admin/notifications' && req.method === 'GET') {
    const a = accountFromToken(q.get('token') || body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    sweepAdminNotifications();
    const list = db.prepare(`SELECT * FROM admin_notifications ORDER BY id DESC LIMIT 100`).all()
      .map(n => ({ ...n, account_ids: (()=>{ try { return JSON.parse(n.account_ids||'[]'); } catch(e){ return []; } })() }));
    return send(res, 200, { ok: true, notifications: list });
  }
  if (pathname === '/api/admin/notifications') {
    const a = accountFromToken(body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    const title = String(body.title || '').trim().slice(0, 120);
    const text = String(body.body || '').trim().slice(0, 500);
    if (!text) return send(res, 400, { ok: false, error: 'Escribe el mensaje.' }); // v1.10.38 titulo opcional
    const audience = ['todos','choferes','pasajeros','negocios','personas'].includes(body.audience) ? body.audience : 'todos';
    let accountIds = [];
    if (audience === 'personas') {
      accountIds = [...new Set((Array.isArray(body.account_ids) ? body.account_ids : []).map(x=>parseInt(x,10)).filter(x=>x>0))];
      if (!accountIds.length) return send(res, 400, { ok: false, error: 'Elige al menos una persona.' });
    }
    // scheduled_at llega en ISO UTC (el cliente convierte desde hora Chiapas).
    let scheduledAt = null;
    if (body.scheduled_at) {
      const t = Date.parse(body.scheduled_at);
      if (!Number.isFinite(t)) return send(res, 400, { ok: false, error: 'Fecha u hora no válida.' });
      if (t > Date.now() + 30000) scheduledAt = new Date(t).toISOString().slice(0,19).replace('T',' ');
    }
    // v1.10.21: enlace opcional al tocar: negocio (picker) / viaje / mandado / ninguno.
    const linkTarget = ['negocio','viajes','mandados'].includes(body.link_target) ? body.link_target : null;
    let linkId = null;
    if (linkTarget === 'negocio') {
      linkId = parseInt(body.link_id, 10) || 0;
      if (!linkId || !db.prepare('SELECT id FROM businesses WHERE id=?').get(linkId))
        return send(res, 400, { ok: false, error: 'Elige el negocio del enlace.' });
    }
    const r = db.prepare(`INSERT INTO admin_notifications (title, body, audience, account_ids, scheduled_at, status, created_by, link_target, link_id) VALUES (?,?,?,?,?,'pendiente',?,?,?)`)
      .run(title, text, audience, JSON.stringify(accountIds), scheduledAt, a.id, linkTarget, linkId);
    const row = db.prepare(`SELECT * FROM admin_notifications WHERE id=?`).get(r.lastInsertRowid);
    let recipients = 0;
    if (!scheduledAt) recipients = deliverAdminNotification(row);
    const out = db.prepare(`SELECT * FROM admin_notifications WHERE id=?`).get(r.lastInsertRowid);
    return send(res, 200, { ok: true, notification: { ...out, account_ids: accountIds }, recipients });
  }
  if (pathname === '/api/admin/notifications/cancel') {
    const a = accountFromToken(body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    if (!validId(body.id)) return badId(res);
    const n = db.prepare(`SELECT * FROM admin_notifications WHERE id=?`).get(body.id);
    if (!n) return send(res, 404, { ok: false, error: 'Notificación no encontrada.' });
    if (n.status !== 'pendiente') return send(res, 400, { ok: false, error: 'Esa notificación ya no está programada.' });
    db.prepare(`UPDATE admin_notifications SET status='cancelada' WHERE id=?`).run(body.id);
    return send(res, 200, { ok: true });
  }
  if (pathname === '/api/owner-notifications') {
    sweepAdminNotifications(); checkAppointmentReminders();
    const a = accountFromToken(body.token || q.get('token'));
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    const list = db.prepare(`SELECT n.id, n.business_id, b.name AS business_name, n.type, n.title, n.body, n.read_at, n.created_at, n.link_target, n.link_id
      FROM owner_notifications n LEFT JOIN businesses b ON b.id=n.business_id
      WHERE n.owner_account_id=? ORDER BY n.id DESC LIMIT 50`).all(a.id);
    const unread = db.prepare(`SELECT COUNT(*) c FROM owner_notifications WHERE owner_account_id=? AND read_at IS NULL`).get(a.id).c;
    return send(res, 200, { ok: true, notifications: list, unread });
  }
  if (pathname === '/api/owner-notifications/read') {
    const a = accountFromToken(body.token || q.get('token'));
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    if (body.id) db.prepare(`UPDATE owner_notifications SET read_at=datetime('now') WHERE id=? AND owner_account_id=? AND read_at IS NULL`).run(body.id, a.id);
    else db.prepare(`UPDATE owner_notifications SET read_at=datetime('now') WHERE owner_account_id=? AND read_at IS NULL`).run(a.id);
    const unread = db.prepare(`SELECT COUNT(*) c FROM owner_notifications WHERE owner_account_id=? AND read_at IS NULL`).get(a.id).c;
    return send(res, 200, { ok: true, unread });
  }
  // v1.10.20: borrar una notificación propia (deslizar → Borrar).
  if (pathname === '/api/owner-notifications/delete') {
    const a = accountFromToken(body.token);
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    if (!validId(body.id)) return badId(res);
    const r = db.prepare(`DELETE FROM owner_notifications WHERE id=? AND owner_account_id=?`).run(body.id, a.id);
    if (!r.changes) return send(res, 404, { ok: false, error: 'Notificación no encontrada.' });
    const unread = db.prepare(`SELECT COUNT(*) c FROM owner_notifications WHERE owner_account_id=? AND read_at IS NULL`).get(a.id).c;
    return send(res, 200, { ok: true, unread });
  }
  if (pathname === '/api/admin-business-requests') {
    const a = accountFromToken(body.token || q.get('token'));
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    // v1.10.5: ligero (sin fotos ni catálogo); el catálogo va por
    // /api/admin/business-catalog y las fotos por /api/business-photos.
    const rows = db.prepare(`SELECT ${ADMIN_BUSINESS_COLS} FROM businesses b LEFT JOIN accounts a ON a.id=b.owner_account_id WHERE b.status='pendiente' ORDER BY b.id ASC`).all();
    return send(res, 200, { ok: true, businesses: adminBusinessList(rows), total: rows.length });
  }
  if (pathname === '/api/admin-businesses') {
    const a = accountFromToken(body.token || q.get('token'));
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    const rows = db.prepare(`SELECT ${ADMIN_BUSINESS_COLS} FROM businesses b LEFT JOIN accounts a ON a.id=b.owner_account_id ORDER BY b.id DESC`).all();
    return send(res, 200, { ok: true, businesses: adminBusinessList(rows), total: rows.length });
  }
  // v1.10.5: catálogo de UN negocio para el admin, cualquier estado
  // (activo/pendiente/suspendido), sin imágenes (solo has_image).
  if (pathname === '/api/admin/business-catalog') {
    const a = accountFromToken(q.get('token') || body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    const bid = q.get('id') != null ? q.get('id') : body.id;
    if (!validId(bid)) return send(res, 404, { ok: false, error: 'Negocio no encontrado.' });
    const b = db.prepare('SELECT id, name, type, status, premium_until FROM businesses WHERE id=?').get(bid);
    if (!b) return send(res, 404, { ok: false, error: 'Negocio no encontrado.' });
    const products = db.prepare(`SELECT id, business_id, name, price, available, description, section, created_at,
      (image IS NOT NULL AND image <> '') AS has_image
      FROM business_products WHERE business_id=? ORDER BY id ASC`).all(b.id)
      .map(r => ({ ...r, image: null, has_image: !!r.has_image }));
    const services = db.prepare(`SELECT id, business_id, name, price, duration_minutes, available, description, section, created_at,
      (image IS NOT NULL AND image <> '') AS has_image
      FROM business_services WHERE business_id=? ORDER BY id ASC`).all(b.id)
      .map(r => ({ ...r, image: null, has_image: !!r.has_image }));
    return send(res, 200, { ok: true, business: { id: b.id, name: b.name, type: b.type, status: b.status,
      is_premium: businessIsPremium(b) ? 1 : 0, premium_until: b.premium_until || null, streak_ads_until: b.streak_ads_until || null, products, services } });
  }
  // v1.10.4: el admin prende/apaga la promo cita $30 de un negocio
  // (Administrador → Negocios/Tiendas). Apagarla no quita los créditos
  // ya ganados: solo deja de otorgar nuevos al confirmar citas.
  if (pathname === '/api/admin/set-business-promo') {
    const a = accountFromToken(body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    if (!validId(body.business_id)) return badId(res);
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(body.business_id);
    if (!b) return send(res, 404, { ok: false, error: 'Negocio no encontrado.' });
    const enabled = body.enabled === true || body.enabled === 1 || body.enabled === '1';
    // Activar (o reactivar) pone la vigencia a UN MES desde ahorita;
    // desactivar la apaga y limpia la fecha. Los créditos ya ganados
    // se quedan y se pueden usar hasta gastarlos (no vencen).
    const until = enabled ? new Date(Date.now() + PROMO_CITA_DAYS * 24 * 3600 * 1000).toISOString() : null;
    db.prepare('UPDATE businesses SET promo_cita_30=?, promo_cita_30_until=? WHERE id=?').run(enabled ? 1 : 0, until, b.id);
    return send(res, 200, { ok: true, business: publicBusiness(db.prepare('SELECT * FROM businesses WHERE id=?').get(b.id)), promo_stats: promoStatsForBusiness(b.id) });
  }
  // v1.10.50: el admin prende/apaga la colaboración envío gratis de
  // un negocio de comida/entrega o catálogo (un mes, como la cita).
  // Apagarla no cambia pedidos ya hechos: conservan su envío gratis.
  if (pathname === '/api/admin/set-business-free-delivery') {
    const a = accountFromToken(body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    if (!validId(body.business_id)) return badId(res);
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(body.business_id);
    if (!b) return send(res, 404, { ok: false, error: 'Negocio no encontrado.' });
    if (b.type !== 'entrega' && b.type !== 'catalogo') return send(res, 400, { ok: false, error: 'La colaboración de envío gratis es solo para negocios de comida/entrega o catálogo.' });
    const enabled = body.enabled === true || body.enabled === 1 || body.enabled === '1';
    const until = enabled ? new Date(Date.now() + FREE_DELIVERY_DAYS * 24 * 3600 * 1000).toISOString() : null;
    db.prepare('UPDATE businesses SET free_delivery=?, free_delivery_until=? WHERE id=?').run(enabled ? 1 : 0, until, b.id);
    return send(res, 200, { ok: true, business: publicBusiness(db.prepare('SELECT * FROM businesses WHERE id=?').get(b.id)) });
  }
  if (pathname === '/api/approve-business') {
    const a = accountFromToken(body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    if (!validId(body.business_id)) return badId(res);
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(body.business_id);
    if (!b) return send(res, 404, { ok: false, error: 'Negocio no encontrado.' });
    db.prepare(`UPDATE businesses SET status='activo' WHERE id=?`).run(body.business_id);
    return send(res, 200, { ok: true, business: publicBusiness(db.prepare('SELECT * FROM businesses WHERE id=?').get(body.business_id)) });
  }
  if (pathname === '/api/reject-business') {
    const a = accountFromToken(body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    if (!validId(body.business_id)) return badId(res);
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(body.business_id);
    if (!b) return send(res, 404, { ok: false, error: 'Negocio no encontrado.' });
    if (b.status === 'activo') return send(res, 400, { ok: false, error: 'Ese negocio ya está activo.' });
    db.prepare(`UPDATE businesses SET status='rechazado' WHERE id=?`).run(body.business_id);
    return send(res, 200, { ok: true });
  }
  // ---- Suspender / eliminar un negocio existente (v1.4.58, solo admin) ----
  // Suspender: el negocio deja de verse en Negocios (la lista pública solo
  // trae status='activo') pero conserva TODOS sus datos y se puede
  // reactivar con el mismo endpoint (activo <-> suspendido). Eliminar:
  // borra el negocio con sus productos, servicios, pedidos y citas; sus
  // anuncios vinculados quedan como libres (business_id en NULL) en vez
  // de borrarse.
  if (pathname === '/api/admin/suspend-business') {
    const a = accountFromToken(body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    if (!validId(body.business_id)) return badId(res);
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(body.business_id);
    if (!b) return send(res, 404, { ok: false, error: 'Negocio no encontrado.' });
    if (b.status !== 'activo' && b.status !== 'suspendido') return send(res, 400, { ok: false, error: 'Solo se puede suspender o reactivar un negocio activo.' });
    const next = b.status === 'activo' ? 'suspendido' : 'activo';
    db.prepare(`UPDATE businesses SET status=? WHERE id=?`).run(next, b.id);
    return send(res, 200, { ok: true, business: publicBusiness(db.prepare('SELECT * FROM businesses WHERE id=?').get(b.id)) });
  }
  if (pathname === '/api/admin/delete-business') {
    const a = accountFromToken(body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    if (!validId(body.business_id)) return badId(res);
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(body.business_id);
    if (!b) return send(res, 404, { ok: false, error: 'Negocio no encontrado.' });
    db.prepare(`DELETE FROM business_products WHERE business_id=?`).run(b.id);
    db.prepare(`DELETE FROM business_services WHERE business_id=?`).run(b.id);
    db.prepare(`DELETE FROM business_appointments WHERE business_id=?`).run(b.id);
    db.prepare(`DELETE FROM business_orders WHERE business_id=?`).run(b.id);
    db.prepare(`UPDATE ads SET business_id=NULL WHERE business_id=?`).run(b.id);
    db.prepare(`DELETE FROM promo_credits WHERE business_id=?`).run(b.id); // v1.10.4
    db.prepare(`DELETE FROM admin_business_wa_notices WHERE business_id=?`).run(b.id); // v1.10.12
    db.prepare(`DELETE FROM businesses WHERE id=?`).run(b.id);
    return send(res, 200, { ok: true });
  }
  // Ficha del negocio (solo la dueña, v1.10.6): nombre, qué vende, WhatsApp, foto y
  // botón abierto/cerrado.
  if (pathname === '/api/update-business') {
    const a = accountFromToken(body.token);
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    if (!validId(body.business_id)) return badId(res);
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(body.business_id);
    if (!b) return send(res, 404, { ok: false, error: 'Negocio no encontrado.' });
    if (!isBusinessOwner(a, b)) return send(res, 403, { ok: false, error: 'Solo la dueña del negocio puede editarlo.' });
    let fee = b.delivery_fee != null ? b.delivery_fee : BIZ_DELIVERY_FEE;
    if (body.delivery_fee != null && Number.isFinite(Number(body.delivery_fee))) fee = Math.max(20, Math.round(Number(body.delivery_fee) / 5) * 5);
    // v1.7.4: cambiar el estilo del perfil (solo valores válidos; un
    // valor inválido deja el estilo que ya tenía).
    let style = body.style != null ? (bizStyleOrNull(body.style) || b.style) : b.style;
    // v1.10.45: cambiar categoría recalcula solo el tipo de
    // operación; el perfil elegido entre los 4 estilos se respeta
    // (si en la misma petición manda style válido, ese manda).
    // Sin estilo guardado, se deriva de la categoría nueva.
    const newCategory = body.category != null ? String(body.category).trim() : b.category;
    const catType = (newCategory && newCategory !== b.category) ? bizTypeForCatSrv(newCategory) : null;
    const newType = catType || b.type;
    if(catType && !bizStyleOrNull(style)) style = bizStyleForCatSrv(newCategory);
    // v1.8.6: tono del perfil (solo valores de la paleta; un valor
    // inválido deja el tono que ya tenía). Viaja en publicBusiness
    // (spread de la fila), así la lista y la ficha lo traen.
    const accentColor = body.accent_color != null ? (bizToneOrNull(body.accent_color) || b.accent_color) : b.accent_color;
    // (v1.8.7) Sello del override manual: se pone cuando la dueña
    // cambia el estado vigente (o el interruptor guardado, en filas
    // viejas cuyo override ya venció). Editar otra cosa —o mandar el
    // mismo estado que ya rige— no refresca el sello, así el override
    // vence en el siguiente límite del horario como se pidió.
    const nextOpen = body.open != null ? (body.open ? 1 : 0) : (b.open ? 1 : 0);
    const openManualAt = (body.open != null && (nextOpen !== (b.open ? 1 : 0) || nextOpen !== bizEffectiveOpen(b)))
      ? new Date().toISOString() : (b.open_manual_at || null);
    // (v1.8.9) Pin exacto del negocio: lat/lng (también se aceptan
    // latitude/longitude). Si no vienen, se conserva el pin guardado;
    // si vienen los dos en null, se borra; si viene uno solo o fuera
    // de rango, se rechaza sin tocar la ficha.
    let bizLat = b.lat != null ? b.lat : null;
    let bizLng = b.lng != null ? b.lng : null;
    const hasBizLat = Object.prototype.hasOwnProperty.call(body, 'lat') || Object.prototype.hasOwnProperty.call(body, 'latitude');
    const hasBizLng = Object.prototype.hasOwnProperty.call(body, 'lng') || Object.prototype.hasOwnProperty.call(body, 'longitude');
    if (hasBizLat || hasBizLng) {
      const rawLat = Object.prototype.hasOwnProperty.call(body, 'lat') ? body.lat : body.latitude;
      const rawLng = Object.prototype.hasOwnProperty.call(body, 'lng') ? body.lng : body.longitude;
      if (!hasBizLat || !hasBizLng) return send(res, 400, { ok: false, error: 'Marca el punto completo en el mapa.' });
      if (rawLat == null && rawLng == null) { bizLat = null; bizLng = null; }
      else {
        const badPin = rawLat == null || rawLng == null || rawLat === '' || rawLng === '' || typeof rawLat === 'boolean' || typeof rawLng === 'boolean';
        bizLat = Number(rawLat); bizLng = Number(rawLng);
        if (badPin || !Number.isFinite(bizLat) || !Number.isFinite(bizLng) || bizLat < -90 || bizLat > 90 || bizLng < -180 || bizLng > 180) {
          return send(res, 400, { ok: false, error: 'Esa ubicación del mapa no es válida. Marca el punto otra vez.' });
        }
      }
    }
    // v1.10.30: datos de transferencia (banco/CLABE/titular). CLABE
    // vacia = borrar; si viene, 18 digitos exactos o se rechaza.
    let bankName = b.bank_name || null, bankClabe = b.bank_clabe || null, bankHolder = b.bank_holder || null;
    if (body.bank_name != null) bankName = String(body.bank_name).trim().slice(0, 60) || null;
    if (body.bank_holder != null) bankHolder = String(body.bank_holder).trim().slice(0, 80) || null;
    if (body.bank_clabe != null) {
      const cl = String(body.bank_clabe).replace(/\D/g, '');
      if (cl && cl.length !== 18) return send(res, 400, { ok: false, error: 'La CLABE debe tener 18 dígitos. Revísala y vuelve a guardar.' });
      bankClabe = cl || null;
    }
    db.prepare(`UPDATE businesses SET name=?, description=?, whatsapp=?, photo=?, logo=?, open=?, open_manual_at=?, category=?, type=?, colony=?, schedule=?, delivery_fee=?, style=?, accent_color=?, lat=?, lng=?, bank_name=?, bank_clabe=?, bank_holder=? WHERE id=?`).run(
      String(body.name || b.name).trim(), body.description != null ? String(body.description).trim() : b.description,
      body.whatsapp != null ? String(body.whatsapp).trim() : b.whatsapp,
      body.photo != null ? body.photo : b.photo,
      body.logo != null ? body.logo : b.logo,
      nextOpen, openManualAt,
      newCategory, newType,
      body.colony != null ? String(body.colony).trim() : b.colony,
      body.schedule != null ? String(body.schedule).trim() : b.schedule,
      fee, style, accentColor, bizLat, bizLng, bankName, bankClabe, bankHolder, body.business_id);
    return send(res, 200, { ok: true, business: publicBusiness(db.prepare('SELECT * FROM businesses WHERE id=?').get(body.business_id)) });
  }
  // Productos y servicios (solo la dueña, v1.10.6). Topes gratis: 10 productos y
  // 10 servicios por negocio; con Premium, ilimitados.
  if (pathname === '/api/add-product') {
    const a = accountFromToken(body.token);
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    if (!validId(body.business_id)) return badId(res);
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(body.business_id);
    if (!b) return send(res, 404, { ok: false, error: 'Negocio no encontrado.' });
    if (!isBusinessOwner(a, b)) return send(res, 403, { ok: false, error: 'Solo la dueña del negocio puede agregar productos.' });
    // (v1.8.8) La barbería (tipo citas + estilo citas) sí vende
    // productos en su pestaña Productos; uñas sigue solo con servicios.
    if (b.type === 'citas' && b.style !== 'citas') return send(res, 400, { ok: false, error: 'Un negocio de citas vende servicios, no productos.' });
    if (!businessIsPremium(b) && businessProducts(b.id).length >= FREE_BIZ_MAX_PRODUCTS) return send(res, 400, { ok: false, error: `La versión gratis permite hasta ${FREE_BIZ_MAX_PRODUCTS} productos por negocio. Activa el paquete Premium ($100 al mes) para productos ilimitados.` });
    const name = String(body.name || '').trim();
    const price = Number(body.price);
    if (!name || !Number.isFinite(price) || price <= 0) return send(res, 400, { ok: false, error: 'Pon el nombre y el precio del producto.' });
    // (v1.9.4/v1.9.5) La foto del PRODUCTO es OBLIGATORIA: sin foto
    // no se guarda. Los productos viejos sin foto quedan como están.
    if (!body.image || !String(body.image).trim()) return send(res, 400, { ok: false, error: 'Sube una foto del producto para guardarlo.' });
    const section = String(body.section || '').trim().slice(0, 60) || null; // v1.6.0: apartado del menú
    const r = db.prepare('INSERT INTO business_products (business_id, name, price, image, available, description, section) VALUES (?,?,?,?,?,?,?)').run(b.id, name, price, body.image, body.available === 0 ? 0 : 1, String(body.description || '').trim() || null, section);
    if (section) ensureBusinessCollection(b.id, section); // v1.9.3: nombre nuevo = colección creada
    return send(res, 200, { ok: true, product: publicProduct(db.prepare('SELECT * FROM business_products WHERE id=?').get(r.lastInsertRowid)), collections: businessCollections(b.id) });
  }
  // (v1.9.3) Crear una colección SOLO la colección (sin producto):
  // queda persistente aunque esté vacía. Duplicada = no-op amable.
  // (v1.9.5) En restaurante las colecciones son los "apartados" del
  // menú (usuario): misma tabla/mecanismo, mensajes de apartado.
  if (pathname === '/api/add-collection') {
    const a = accountFromToken(body.token);
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    if (!validId(body.business_id)) return badId(res);
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(body.business_id);
    if (!b) return send(res, 404, { ok: false, error: 'Negocio no encontrado.' });
    const isRes = !b.style || b.style === 'restaurante';
    if (!isBusinessOwner(a, b)) return send(res, 403, { ok: false, error: isRes ? 'Solo la dueña del negocio puede crear apartados.' : 'Solo la dueña del negocio puede crear colecciones.' });
    const name = String(body.name || '').trim().slice(0, 60);
    if (!name) return send(res, 400, { ok: false, error: isRes ? 'Pon el nombre del apartado.' : 'Pon el nombre de la colección.' });
    const existed = businessCollections(b.id).includes(name);
    ensureBusinessCollection(b.id, name);
    return send(res, 200, { ok: true, created: !existed, existed, name, collections: businessCollections(b.id),
      message: isRes ? (existed ? 'Ese apartado ya existe.' : 'Apartado creado.') : (existed ? 'Esa colección ya existe.' : 'Colección creada.') });
  }
  // (v1.10.3) Editar/borrar apartado-colección: renombrar mueve
  // productos y servicios al nuevo nombre; borrar NO borra productos,
  // los deja sin apartado (Menú general).
  if (pathname === '/api/rename-collection' || pathname === '/api/delete-collection') {
    const a = accountFromToken(body.token);
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    if (!validId(body.business_id)) return badId(res);
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(body.business_id);
    if (!b) return send(res, 404, { ok: false, error: 'Negocio no encontrado.' });
    const isRes = !b.style || b.style === 'restaurante';
    const noun = isRes ? 'apartado' : 'colección';
    if (!isBusinessOwner(a, b)) return send(res, 403, { ok: false, error: `Solo la dueña del negocio puede ${pathname.includes('rename') ? 'editar' : 'borrar'} ${isRes ? 'apartados' : 'colecciones'}.` });
    const oldName = String(body.old_name != null ? body.old_name : body.name || '').trim().slice(0, 60);
    if (!oldName) return send(res, 400, { ok: false, error: `Pon el nombre del ${noun}.` });
    const cols = businessCollections(b.id);
    // Apartados viejos que solo viven en productos/servicios también cuentan.
    const inItems = db.prepare(`SELECT COUNT(*) c FROM (SELECT section FROM business_products WHERE business_id=? AND section=? UNION ALL SELECT section FROM business_services WHERE business_id=? AND section=?)`).get(b.id, oldName, b.id, oldName).c;
    if (!cols.includes(oldName) && !inItems) return send(res, 404, { ok: false, error: `Ese ${noun} ya no existe.` });
    if (pathname === '/api/rename-collection') {
      const newName = String(body.new_name || '').trim().slice(0, 60);
      if (!newName) return send(res, 400, { ok: false, error: `Pon el nombre del ${noun}.` });
      if (newName !== oldName && cols.includes(newName)) return send(res, 409, { ok: false, error: isRes ? 'Ese apartado ya existe.' : 'Esa colección ya existe.' });
      db.exec('BEGIN');
      try {
        if (cols.includes(oldName)) db.prepare('UPDATE business_collections SET name=? WHERE business_id=? AND name=?').run(newName, b.id, oldName);
        else ensureBusinessCollection(b.id, newName);
        db.prepare('UPDATE business_products SET section=? WHERE business_id=? AND section=?').run(newName, b.id, oldName);
        db.prepare('UPDATE business_services SET section=? WHERE business_id=? AND section=?').run(newName, b.id, oldName);
        db.exec('COMMIT');
      } catch (e) { db.exec('ROLLBACK'); throw e; }
      return send(res, 200, { ok: true, old_name: oldName, name: newName, collections: businessCollections(b.id),
        products: businessProducts(b.id), services: businessServices(b.id),
        message: isRes ? 'Apartado actualizado.' : 'Colección actualizada.' });
    }
    db.exec('BEGIN');
    let moved = 0;
    try {
      moved = db.prepare('UPDATE business_products SET section=NULL WHERE business_id=? AND section=?').run(b.id, oldName).changes
        + db.prepare('UPDATE business_services SET section=NULL WHERE business_id=? AND section=?').run(b.id, oldName).changes;
      db.prepare('DELETE FROM business_collections WHERE business_id=? AND name=?').run(b.id, oldName);
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    return send(res, 200, { ok: true, name: oldName, moved, collections: businessCollections(b.id),
      products: businessProducts(b.id), services: businessServices(b.id),
      message: isRes ? 'Apartado borrado.' : 'Colección borrada.' });
  }
  // v1.10.12 (usuario, 2026-12-11): el apartado general (Menú general,
  // los productos SIN apartado) también se edita/borra con su lapicito,
  // igual que los apartados. Editar = nombre personalizado del
  // encabezado (default_section_label, por negocio; los productos no
  // se mueven, siguen sin apartado bajo ese encabezado). Borrar =
  // quitar el nombre personalizado y volver al de siempre según el
  // estilo; NINGÚN producto se borra ni cambia de apartado. Solo la
  // dueña verdadera (admin como cliente = 403, como los apartados).
  if (pathname === '/api/set-default-section-label' || pathname === '/api/reset-default-section-label') {
    const a = accountFromToken(body.token);
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    if (!validId(body.business_id)) return badId(res);
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(body.business_id);
    if (!b) return send(res, 404, { ok: false, error: 'Negocio no encontrado.' });
    const isRes = !b.style || b.style === 'restaurante';
    const noun = isRes ? 'apartado' : 'colección';
    if (!isBusinessOwner(a, b)) return send(res, 403, { ok: false, error: `Solo la dueña del negocio puede ${pathname.includes('set-') ? 'editar' : 'borrar'} ${isRes ? 'apartados' : 'colecciones'}.` });
    const defaultLabel = isRes ? 'Platos Populares' : 'Otros productos';
    if (pathname === '/api/reset-default-section-label') {
      db.prepare('UPDATE businesses SET default_section_label=NULL WHERE id=?').run(b.id);
      return send(res, 200, { ok: true, default_section_label: null, default_label: defaultLabel,
        products: businessProducts(b.id), services: businessServices(b.id),
        message: 'Nombre restablecido.' });
    }
    const label = String(body.label != null ? body.label : body.name || '').trim();
    if (!label) return send(res, 400, { ok: false, error: `Pon el nombre del ${noun}.` });
    if (label.length > 60) return send(res, 400, { ok: false, error: `El nombre del ${noun} es muy largo (máximo 60 letras).` });
    if (businessCollections(b.id).includes(label)) return send(res, 409, { ok: false, error: isRes ? 'Ese apartado ya existe.' : 'Esa colección ya existe.' });
    db.prepare('UPDATE businesses SET default_section_label=? WHERE id=?').run(label, b.id);
    return send(res, 200, { ok: true, default_section_label: label, default_label: defaultLabel,
      products: businessProducts(b.id), services: businessServices(b.id),
      message: isRes ? 'Apartado actualizado.' : 'Colección actualizada.' });
  }
  if (pathname === '/api/set-product-available') {
    const a = accountFromToken(body.token);
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    if (!validId(body.product_id)) return badId(res);
    const pr = db.prepare('SELECT * FROM business_products WHERE id=?').get(body.product_id);
    if (!pr) return send(res, 404, { ok: false, error: 'Producto no encontrado.' });
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(pr.business_id);
    if (!isBusinessOwner(a, b)) return send(res, 403, { ok: false, error: 'Solo la dueña del negocio puede cambiarlo.' });
    db.prepare('UPDATE business_products SET available=? WHERE id=?').run(body.available ? 1 : 0, body.product_id);
    return send(res, 200, { ok: true });
  }
  if (pathname === '/api/set-service-available') {
    const a = accountFromToken(body.token);
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    if (!validId(body.service_id)) return badId(res);
    const sv = db.prepare('SELECT * FROM business_services WHERE id=?').get(body.service_id);
    if (!sv) return send(res, 404, { ok: false, error: 'Servicio no encontrado.' });
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(sv.business_id);
    if (!isBusinessOwner(a, b)) return send(res, 403, { ok: false, error: 'Solo la dueña del negocio puede cambiarlo.' });
    db.prepare('UPDATE business_services SET available=? WHERE id=?').run(body.available ? 1 : 0, body.service_id);
    return send(res, 200, { ok: true });
  }
  if (pathname === '/api/delete-product') {
    const a = accountFromToken(body.token);
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    if (!validId(body.product_id)) return badId(res);
    const pr = db.prepare('SELECT * FROM business_products WHERE id=?').get(body.product_id);
    if (!pr) return send(res, 404, { ok: false, error: 'Producto no encontrado.' });
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(pr.business_id);
    if (!isBusinessOwner(a, b)) return send(res, 403, { ok: false, error: 'Solo la dueña del negocio puede borrar productos.' });
    db.prepare('DELETE FROM business_products WHERE id=?').run(body.product_id);
    return send(res, 200, { ok: true });
  }
  // (v1.7.8) Editar un producto existente (nombre, precio, foto,
  // descripción, apartado): sin esto la dueña tenía que borrarlo y
  // volverlo a crear solo para ponerle foto. Dueña o admin, igual que
  // al borrar. Solo se cambia lo que viene en el cuerpo.
  if (pathname === '/api/update-product') {
    const a = accountFromToken(body.token);
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    if (!validId(body.product_id)) return badId(res);
    const pr = db.prepare('SELECT * FROM business_products WHERE id=?').get(body.product_id);
    if (!pr) return send(res, 404, { ok: false, error: 'Producto no encontrado.' });
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(pr.business_id);
    if (!isBusinessOwner(a, b)) return send(res, 403, { ok: false, error: 'Solo la dueña del negocio puede editar productos.' });
    const name = body.name != null ? String(body.name).trim() : pr.name;
    const price = body.price != null ? Number(body.price) : pr.price;
    if (!name || !Number.isFinite(price) || price <= 0) return send(res, 400, { ok: false, error: 'Pon el nombre y el precio del producto.' });
    // (v1.9.4/v1.9.5) Foto de producto obligatoria al editar: la que ya tenía
    // cuenta; un producto sin foto no se guarda hasta subirle una.
    const nextImage = body.image != null ? (body.image || null) : pr.image;
    if (!nextImage || !String(nextImage).trim()) return send(res, 400, { ok: false, error: 'Sube una foto del producto para guardarlo.' });
    // (v1.9.1) La disponibilidad del producto se edita dentro del
    // formulario Editar (ya no hay toggle en la tarjeta).
    db.prepare(`UPDATE business_products SET name=?, price=?, image=?, description=?, section=?, available=? WHERE id=?`).run(
      name, price, nextImage,
      body.description != null ? (String(body.description).trim() || null) : pr.description,
      body.section != null ? (String(body.section).trim().slice(0, 60) || null) : pr.section,
      body.available != null ? (body.available ? 1 : 0) : pr.available,
      body.product_id);
    if (body.section != null) ensureBusinessCollection(pr.business_id, body.section); // v1.9.3
    return send(res, 200, { ok: true, product: publicProduct(db.prepare('SELECT * FROM business_products WHERE id=?').get(body.product_id)), collections: businessCollections(pr.business_id) });
  }
  if (pathname === '/api/add-service') {
    const a = accountFromToken(body.token);
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    if (!validId(body.business_id)) return badId(res);
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(body.business_id);
    if (!b) return send(res, 404, { ok: false, error: 'Negocio no encontrado.' });
    if (!isBusinessOwner(a, b)) return send(res, 403, { ok: false, error: 'Solo la dueña del negocio puede agregar servicios.' });
    if (b.type === 'entrega') return send(res, 400, { ok: false, error: 'Un negocio de entrega vende productos, no servicios.' });
    if (!businessIsPremium(b) && businessServices(b.id).length >= FREE_BIZ_MAX_SERVICES) return send(res, 400, { ok: false, error: `La versión gratis permite hasta ${FREE_BIZ_MAX_SERVICES} servicios por negocio. Activa el paquete Premium ($100 al mes) para servicios ilimitados.` });
    const name = String(body.name || '').trim();
    const price = Number(body.price);
    if (!name || !Number.isFinite(price) || price <= 0) return send(res, 400, { ok: false, error: 'Pon el nombre y el precio del servicio.' });
    // (v1.9.5) La foto obligatoria es solo para PRODUCTOS; en
    // servicios es opcional otra vez.
    const section = String(body.section || '').trim().slice(0, 60) || null; // v1.6.0: apartado de servicios
    const r = db.prepare('INSERT INTO business_services (business_id, name, price, duration_minutes, image, available, description, section) VALUES (?,?,?,?,?,?,?,?)')
      .run(b.id, name, price, body.duration_minutes != null ? parseInt(body.duration_minutes, 10) : null, body.image || null, body.available === 0 ? 0 : 1, String(body.description || '').trim() || null, section);
    return send(res, 200, { ok: true, service: db.prepare('SELECT * FROM business_services WHERE id=?').get(r.lastInsertRowid) });
  }
  if (pathname === '/api/delete-service') {
    const a = accountFromToken(body.token);
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    if (!validId(body.service_id)) return badId(res);
    const sv = db.prepare('SELECT * FROM business_services WHERE id=?').get(body.service_id);
    if (!sv) return send(res, 404, { ok: false, error: 'Servicio no encontrado.' });
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(sv.business_id);
    if (!isBusinessOwner(a, b)) return send(res, 403, { ok: false, error: 'Solo la dueña del negocio puede borrar servicios.' });
    db.prepare('DELETE FROM business_services WHERE id=?').run(body.service_id);
    return send(res, 200, { ok: true });
  }
  // (v1.7.8) Editar un servicio existente (nombre, precio, foto,
  // descripción, apartado, duración). Espejo de /api/update-product.
  if (pathname === '/api/update-service') {
    const a = accountFromToken(body.token);
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    if (!validId(body.service_id)) return badId(res);
    const sv = db.prepare('SELECT * FROM business_services WHERE id=?').get(body.service_id);
    if (!sv) return send(res, 404, { ok: false, error: 'Servicio no encontrado.' });
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(sv.business_id);
    if (!isBusinessOwner(a, b)) return send(res, 403, { ok: false, error: 'Solo la dueña del negocio puede editar servicios.' });
    const name = body.name != null ? String(body.name).trim() : sv.name;
    const price = body.price != null ? Number(body.price) : sv.price;
    if (!name || !Number.isFinite(price) || price <= 0) return send(res, 400, { ok: false, error: 'Pon el nombre y el precio del servicio.' });
    const nextSvcImage = body.image != null ? (body.image || null) : sv.image; // v1.9.5: foto de servicio opcional
    db.prepare(`UPDATE business_services SET name=?, price=?, image=?, description=?, section=?, duration_minutes=?, available=? WHERE id=?`).run(
      name, price, nextSvcImage,
      body.description != null ? (String(body.description).trim() || null) : sv.description,
      body.section != null ? (String(body.section).trim().slice(0, 60) || null) : sv.section,
      body.duration_minutes != null ? (parseInt(body.duration_minutes, 10) || null) : sv.duration_minutes,
      body.available != null ? (body.available ? 1 : 0) : sv.available,
      body.service_id);
    return send(res, 200, { ok: true, service: db.prepare('SELECT * FROM business_services WHERE id=?').get(body.service_id) });
  }
  // ---- Seguir / Me gusta de negocios (v1.6.0) ----
  // Son interruptores: el mismo endpoint sigue y deja de seguir (o da y
  // quita el me gusta) y devuelve el estado y el conteo actualizado.
  if (pathname === '/api/business-follow') {
    const a = accountFromToken(body.token);
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    if (!validId(body.business_id)) return badId(res);
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(body.business_id);
    if (!b) return send(res, 404, { ok: false, error: 'Negocio no encontrado.' });
    if (b.owner_account_id === a.id) return send(res, 400, { ok: false, error: 'No puedes seguir tu propio negocio.' });
    const has = db.prepare('SELECT id FROM business_follows WHERE business_id=? AND account_id=?').get(b.id, a.id);
    if (has) db.prepare('DELETE FROM business_follows WHERE id=?').run(has.id);
    else db.prepare('INSERT INTO business_follows (business_id, account_id) VALUES (?,?)').run(b.id, a.id);
    return send(res, 200, { ok: true, following: has ? 0 : 1, followers: businessFollowers(b.id) });
  }
  if (pathname === '/api/business-like') {
    const a = accountFromToken(body.token);
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    if (!validId(body.business_id)) return badId(res);
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(body.business_id);
    if (!b) return send(res, 404, { ok: false, error: 'Negocio no encontrado.' });
    if (b.owner_account_id === a.id) return send(res, 400, { ok: false, error: 'No puedes darte me gusta a tu propio negocio.' });
    const has = db.prepare('SELECT id FROM business_likes WHERE business_id=? AND account_id=?').get(b.id, a.id);
    if (has) db.prepare('DELETE FROM business_likes WHERE id=?').run(has.id);
    else db.prepare('INSERT INTO business_likes (business_id, account_id) VALUES (?,?)').run(b.id, a.id);
    return send(res, 200, { ok: true, liked: has ? 0 : 1, likes: businessLikes(b.id) });
  }
  // ---- Fotos del negocio (v1.6.0): galería aparte de la portada ----
  if (pathname === '/api/add-business-photo') {
    const a = accountFromToken(body.token);
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    if (!validId(body.business_id)) return badId(res);
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(body.business_id);
    if (!b) return send(res, 404, { ok: false, error: 'Negocio no encontrado.' });
    if (!isBusinessOwner(a, b)) return send(res, 403, { ok: false, error: 'Solo la dueña del negocio puede agregar fotos.' });
    if (!body.image) return send(res, 400, { ok: false, error: 'Falta la foto.' });
    const r = db.prepare('INSERT INTO business_photos (business_id, image) VALUES (?,?)').run(b.id, body.image);
    return send(res, 200, { ok: true, photo: db.prepare('SELECT * FROM business_photos WHERE id=?').get(r.lastInsertRowid) });
  }
  if (pathname === '/api/delete-business-photo') {
    const a = accountFromToken(body.token);
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    if (!validId(body.photo_id)) return badId(res);
    const ph = db.prepare('SELECT * FROM business_photos WHERE id=?').get(body.photo_id);
    if (!ph) return send(res, 404, { ok: false, error: 'Foto no encontrada.' });
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(ph.business_id);
    if (!isBusinessOwner(a, b)) return send(res, 403, { ok: false, error: 'Solo la dueña del negocio puede borrar fotos.' });
    db.prepare('DELETE FROM business_photos WHERE id=?').run(ph.id);
    return send(res, 200, { ok: true });
  }
  // ---- Publicidad del negocio (v1.6.3, formatos v1.6.4, reglas v1.6.8, límite Free v1.6.9) ----
  // La dueña sube su publicidad desde el engranaje de su perfil: GRATIS
  // para todos los negocios (sin pago y sin Premium). Tres formatos:
  // 'vertical' (imagen 9:16, popup al abrir su perfil), 'horizontal'
  // (v1.7.7) Reglas nuevas: Premium máx. 3 anuncios (uno por formato:
  // vertical, horizontal y video), con reemplazo al subir uno nuevo
  // del mismo formato; Free máx. 2 (horizontal + vertical, sin video).
  // En toda la app solo salen horizontal y vertical de negocios
  // Premium (carrusel/flotante/inicio, en rotación al azar); el video
  // solo vive en su propio perfil (popup al abrir el negocio). Si el
  // Premium vence, vuelven a ser solo de su perfil. ads_id enlaza el
  // anuncio de toda la app que se creó al subirla o al activar el
  // Premium (un anuncio por negocio y formato). El admin solo puede
  // quitar una publicidad (rechazarla).
  // Publica la publicidad app-wide de un negocio en la tabla ads (un
  // anuncio por negocio y formato). Solo si el negocio es Premium
  // ahora mismo; si no, no se crea nada (queda pendiente de Premium).
  // (v1.7.7) El video NUNCA se publica en toda la app.
  function publishBizAdAppWide(ba){
    if ((ba.format || 'horizontal') === 'video') return null;
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(ba.business_id);
    if(!b || !businessAdsBoostActive(b)) return null;
    const fmt = ba.format || 'horizontal';
    const prev = db.prepare(`SELECT * FROM ads WHERE business_id=? AND COALESCE(format,'horizontal')=? ORDER BY id DESC LIMIT 1`).get(ba.business_id, fmt);
    const entries = fmt === 'horizontal' ? ['negocios'] : adEntries(ba).filter(x => x !== 'home'); // v1.10.18: negocio sin Inicio
    const media = fmt === 'video' ? { image: null, banner_image: null, video: ba.video }
      : fmt === 'vertical' ? { image: ba.image, banner_image: null, video: null }
      : { image: null, banner_image: ba.image, video: null };
    if(prev){
      db.prepare(`UPDATE ads SET image=?, banner_image=?, video=?, format=?, label=?, entries=?, active=1 WHERE id=?`).run(media.image, media.banner_image, media.video, fmt, ba.text, storedAdEntries(entries), prev.id);
      return prev.id;
    }
    const r = db.prepare(`INSERT INTO ads (title, text, image, banner_image, video, format, business_id, label, entries, active) VALUES (?,?,?,?,?,?,?,?,?,1)`)
      .run(ba.text, null, media.image, media.banner_image, media.video, fmt, ba.business_id, ba.text, storedAdEntries(entries));
    return r.lastInsertRowid;
  }
  // Al pagar/activar el Premium, la publicidad aprobada del negocio
  // (horizontal y vertical) se coloca SOLA en toda la app, sin que la
  // dueña haga nada más; el video se queda solo en su perfil (v1.7.7:
  // publishBizAdAppWide ya no publica videos). Si el Premium vence,
  // /api/ads y /api/entry-ad la esconden solas (filtro por Premium
  // actual) y la publicidad vuelve a ser solo de su perfil.
  function syncBizAppWideAds(businessId){
    const rows = db.prepare(`SELECT * FROM business_ads WHERE business_id=? AND status='aprobado' ORDER BY id ASC`).all(businessId);
    for(const ba of rows){
      const adsId = publishBizAdAppWide(ba);
      if(adsId) db.prepare(`UPDATE business_ads SET ads_id=? WHERE id=?`).run(adsId, ba.id);
    }
  }
  if (pathname === '/api/upload-business-ad') {
    const a = accountFromToken(body.token);
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    if (!validId(body.business_id)) return badId(res);
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(body.business_id);
    if (!b) return send(res, 404, { ok: false, error: 'Negocio no encontrado.' });
    if (!isBusinessOwner(a, b)) return send(res, 403, { ok: false, error: 'Solo la dueña del negocio puede subir su publicidad.' });
    const format = body.format === undefined ? 'horizontal' : String(body.format);
    if (!['vertical', 'horizontal', 'video'].includes(format)) return send(res, 400, { ok: false, error: 'Formato no válido: vertical, horizontal o video.' });
    // (v1.7.7) El video de inicio es solo Premium: un negocio Free no
    // puede subir video (solo horizontal + vertical).
    if (format === 'video' && !businessIsPremium(b)) return send(res, 400, { ok: false, error: 'El video de inicio es solo para negocios Premium ($100 al mes). Con la versión gratis puedes subir tu publicidad en horizontal y en vertical.' });
    // (v1.6.8) Ya no hay alcance elegido ni revisión: el anuncio queda
    // activo en su propio perfil desde ahorita; el Premium decide solo
    // si también sale en toda la app. El 'scope' que mande un cliente
    // viejo se ignora (queda guardado como 'propio').
    let image = '', video = null;
    if (format === 'video') {
      if (!body.video || String(body.video).length < 100 || !String(body.video).startsWith('data:video/')) return send(res, 400, { ok: false, error: 'El video de inicio es solo video: sube un video.' });
      video = String(body.video);
    } else {
      if (!body.image || String(body.image).length < 100) return send(res, 400, { ok: false, error: 'La publicidad es solo imagen: sube una imagen.' });
      image = String(body.image);
    }
    const text = String(body.text || '').trim().slice(0, 120) || null;
    // (v1.7.7) Tope por formato para TODOS: un solo anuncio activo por
    // formato (Premium: máx. 3, uno por formato; Free: máx. 2,
    // horizontal + vertical, el video ya se rechazó arriba). Al subir
    // uno nuevo se REEMPLAZA el anterior del mismo formato: el anterior
    // se desactiva y nunca vuelve a salir (ni en su perfil ni en la
    // bienvenida al azar).
    let replaced = 0;
    {
      const prev = db.prepare(`SELECT id, ads_id FROM business_ads WHERE business_id=? AND format=? AND status IN ('aprobado','pausado')`).all(b.id, format);
      for (const p of prev) {
        if (p.ads_id) db.prepare('UPDATE ads SET active=0 WHERE id=?').run(p.ads_id);
        db.prepare(`UPDATE business_ads SET status='rechazado', ads_id=NULL WHERE id=?`).run(p.id);
      }
      replaced = prev.length;
    }
    // v1.10.14: superficies del flotante vertical elegidas por la
    // dueña (Inicio primero); sin entries (cliente viejo) = todas.
    let bizEntries = ['viajes', 'negocios', 'mandados']; // v1.10.18: sin Inicio
    if (format === 'vertical' && Array.isArray(body.entries) && body.entries.length) {
      const clean = body.entries.filter(x => AD_ENTRIES.includes(String(x)) && x !== 'home');
      if (clean.length) bizEntries = clean;
    }
    const r = db.prepare(`INSERT INTO business_ads (business_id, image, video, text, format, scope, status, entries) VALUES (?,?,?,?,?,'propio','aprobado',?)`).run(b.id, image, video, text, format, storedAdEntries(bizEntries, true));
    const ad = db.prepare('SELECT * FROM business_ads WHERE id=?').get(r.lastInsertRowid);
    // (v1.6.8) Si el negocio ya es Premium, el anuncio sale en toda la
    // app desde ahorita, sin esperar nada.
    if (businessAdsBoostActive(b)) {
      const adsId = publishBizAdAppWide(ad);
      if (adsId) db.prepare(`UPDATE business_ads SET ads_id=? WHERE id=?`).run(adsId, ad.id);
    }
    return send(res, 200, { ok: true, ad: bizAdPublic(db.prepare('SELECT * FROM business_ads WHERE id=?').get(r.lastInsertRowid)), replaced });
  }
  // v1.10.43: la duena pausa/reactiva/borra su anuncio desde
  // Promocion del negocio. Pausado no sale en perfil ni en toda la
  // app; reactivar lo vuelve a publicar (Premium: tambien app-wide).
  // v1.10.43: Borrar negocio (Configuracion, hasta abajo, solo
  // duena, permanente con confirmacion en el cliente). Borra el
  // negocio y todo lo suyo: productos, servicios, pedidos, citas,
  // fotos, colecciones, anuncios, seguidores/me gusta, avisos y
  // reclamos. Un credito de cita aun disponible se conserva para el
  // cliente (business_id negativo, ya sin negocio).
  if (pathname === '/api/delete-business') {
    const a = accountFromToken(body.token);
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    if (!validId(body.business_id)) return badId(res);
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(body.business_id);
    if (!b) return send(res, 404, { ok: false, error: 'Negocio no encontrado.' });
    if (!isBusinessOwner(a, b)) return send(res, 403, { ok: false, error: 'Solo la dueña del negocio puede borrarlo.' });
    if (body.confirm !== true) return send(res, 400, { ok: false, error: 'Confirma que quieres borrar tu negocio para siempre.' });
    const bid = b.id;
    const orderReqs = db.prepare('SELECT request_id FROM business_orders WHERE business_id=? AND request_id IS NOT NULL').all(bid);
    for (const o of orderReqs) db.prepare(`UPDATE requests SET status='cancelado', cancel_reason='negocio_borrado' WHERE id=? AND status='buscando'`).run(o.request_id);
    db.prepare('DELETE FROM appointment_services WHERE appointment_id IN (SELECT id FROM business_appointments WHERE business_id=?)').run(bid);
    for (const t of ['business_appointments','business_orders','business_products','business_services','business_photos','business_collections','business_follows','business_likes','business_ads','owner_notifications','payment_claims']) {
      db.prepare(`DELETE FROM ${t} WHERE business_id=?`).run(bid);
    }
    db.prepare('DELETE FROM ads WHERE business_id=?').run(bid);
    db.prepare(`UPDATE promo_credits SET business_id=?, appointment_id=NULL WHERE business_id=? AND status IN ('available','reserved')`).run(-bid, bid);
    db.prepare('DELETE FROM promo_credits WHERE business_id=?').run(bid);
    db.prepare('DELETE FROM businesses WHERE id=?').run(bid);
    return send(res, 200, { ok: true, deleted: true, business_id: bid, name: b.name });
  }
  if (pathname === '/api/my-business-ad-action') {
    const a = accountFromToken(body.token);
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    if (!validId(body.business_id) || !validId(body.ad_id)) return badId(res);
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(body.business_id);
    if (!b) return send(res, 404, { ok: false, error: 'Negocio no encontrado.' });
    if (!isBusinessOwner(a, b)) return send(res, 403, { ok: false, error: 'Solo la dueña del negocio puede pausar o borrar su publicidad.' });
    const ba = db.prepare('SELECT * FROM business_ads WHERE id=? AND business_id=?').get(body.ad_id, b.id);
    if (!ba) return send(res, 404, { ok: false, error: 'Publicidad no encontrada.' });
    const action = String(body.action || '');
    if (!['pause', 'resume', 'delete'].includes(action)) return send(res, 400, { ok: false, error: 'Acción no válida: pause, resume o delete.' });
    if (action === 'delete') {
      if (ba.ads_id) db.prepare('DELETE FROM ads WHERE id=? AND business_id=?').run(ba.ads_id, b.id);
      db.prepare('DELETE FROM business_ads WHERE id=?').run(ba.id);
      return send(res, 200, { ok: true, deleted: true, ad_id: ba.id });
    }
    if (action === 'pause') {
      if (ba.ads_id) db.prepare('UPDATE ads SET active=0 WHERE id=?').run(ba.ads_id);
      db.prepare(`UPDATE business_ads SET status='pausado' WHERE id=?`).run(ba.id);
    } else {
      // Reactivar: un solo activo por formato (el otro se pausa).
      const others = db.prepare(`SELECT id, ads_id FROM business_ads WHERE business_id=? AND format=? AND status='aprobado' AND id<>?`).all(b.id, ba.format, ba.id);
      for (const o of others) {
        if (o.ads_id) db.prepare('UPDATE ads SET active=0 WHERE id=?').run(o.ads_id);
        db.prepare(`UPDATE business_ads SET status='pausado' WHERE id=?`).run(o.id);
      }
      db.prepare(`UPDATE business_ads SET status='aprobado' WHERE id=?`).run(ba.id);
      const fresh = db.prepare('SELECT * FROM business_ads WHERE id=?').get(ba.id);
      const adsId = publishBizAdAppWide(fresh);
      if (adsId) db.prepare('UPDATE business_ads SET ads_id=? WHERE id=?').run(adsId, ba.id);
      else if (ba.ads_id) db.prepare('UPDATE ads SET active=0 WHERE id=?').run(ba.ads_id);
    }
    return send(res, 200, { ok: true, ad: bizAdPublic(db.prepare('SELECT * FROM business_ads WHERE id=?').get(ba.id)) });
  }
  if (pathname === '/api/admin-business-ads') {
    const a = accountFromToken(q.get('token') || body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    // v1.10.5: ligero, sin imagen/video (van por
    // /api/admin/business-ad-photos).
    const rows = db.prepare(`SELECT ba.id, ba.business_id, ba.text, ba.status, ba.ads_id, ba.created_at,
      ba.format, ba.scope, b.name AS business_name,
      (ba.image IS NOT NULL AND ba.image <> '') AS has_image,
      (ba.video IS NOT NULL AND ba.video <> '') AS has_video
      FROM business_ads ba LEFT JOIN businesses b ON b.id = ba.business_id ORDER BY ba.id DESC`).all();
    const ads = rows.map(r => ({ ...r, image: null, video: null,
      has_image: !!r.has_image, has_video: !!r.has_video, business_name: r.business_name || null }));
    return send(res, 200, { ok: true, ads, total: ads.length });
  }
  if (pathname === '/api/admin/business-ad-photos') {
    const a = accountFromToken(q.get('token') || body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    const ids = parseIdsParam(q, body);
    if (!ids.length) return send(res, 200, { ok: true, ads: [] });
    const rows = db.prepare(`SELECT id, image, video FROM business_ads WHERE id IN (${inPlaceholders(ids)})`).all(...ids);
    const byId = new Map(rows.map(r => [r.id, r]));
    return send(res, 200, { ok: true, ads: ids.filter(id => byId.has(id)).map(id => byId.get(id)) });
  }
  if (pathname === '/api/set-business-ad-status') {
    const a = accountFromToken(body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    if (!validId(body.ad_id)) return badId(res);
    const ba = db.prepare('SELECT * FROM business_ads WHERE id=?').get(body.ad_id);
    if (!ba) return send(res, 404, { ok: false, error: 'Publicidad no encontrada.' });
    const status = String(body.status || '').trim();
    if (status !== 'aprobado' && status !== 'rechazado') return send(res, 400, { ok: false, error: 'Estado no válido: aprobado o rechazado.' });
    if (status === 'aprobado') {
      const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(ba.business_id);
      if (!b || b.status !== 'activo') return send(res, 400, { ok: false, error: 'El negocio debe estar activo para publicar su publicidad.' });
      // (v1.6.8) Ya no hay revisión: aprobar solo vuelve a activar una
      // publicidad que el admin había quitado. Si el negocio es Premium
      // ahora mismo, se publica en toda la app (v1.7.7: solo horizontal
      // y vertical; el video se queda en su perfil); si no, queda
      // activa solo en su propio perfil (popup/banner desde
      // /api/business).
      const adsId = publishBizAdAppWide(ba);
      if (adsId) db.prepare(`UPDATE business_ads SET status='aprobado', ads_id=? WHERE id=?`).run(adsId, ba.id);
      else db.prepare(`UPDATE business_ads SET status='aprobado' WHERE id=?`).run(ba.id);
    } else {
      // (v1.6.8) Quitar ESTA publicidad: si hay otra aprobada del mismo
      // negocio y formato, esa vuelve a ser la que se ve en toda la app
      // (se republica con su imagen); si no queda ninguna, se apaga el
      // anuncio. En su perfil siempre manda la aprobada más reciente.
      const other = db.prepare(`SELECT * FROM business_ads WHERE business_id=? AND format=? AND status='aprobado' AND id<>? ORDER BY id DESC LIMIT 1`).get(ba.business_id, ba.format, ba.id);
      if (other) {
        const adsId = publishBizAdAppWide(other);
        if (adsId) db.prepare(`UPDATE business_ads SET ads_id=? WHERE id=?`).run(adsId, other.id);
        else if (ba.ads_id) db.prepare('UPDATE ads SET active=0 WHERE id=?').run(ba.ads_id);
      } else if (ba.ads_id) {
        db.prepare('UPDATE ads SET active=0 WHERE id=?').run(ba.ads_id);
      }
      // (v1.6.8) Al quitarla se suelta su enlace al anuncio de toda la
      // app: si no, adVisibleAppWide seguiría viendo esta fila rechazada
      // como la más reciente del anuncio y lo escondería aunque otra
      // aprobada del mismo formato haya vuelto a publicarse.
      db.prepare(`UPDATE business_ads SET status='rechazado', ads_id=NULL WHERE id=?`).run(ba.id);
    }
    return send(res, 200, { ok: true, ad: bizAdPublic(db.prepare('SELECT * FROM business_ads WHERE id=?').get(ba.id)) });
  }
  // ---- Apartados del menú (v1.6.0): mover un producto/servicio de apartado ----
  // El apartado nace al subir el platillo con su nombre (el formulario
  // sugiere los que ya existen); aquí se cambia el de uno que ya existe
  // (vacío = sin apartado).
  if (pathname === '/api/set-product-section') {
    const a = accountFromToken(body.token);
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    if (!validId(body.product_id)) return badId(res);
    const pr = db.prepare('SELECT * FROM business_products WHERE id=?').get(body.product_id);
    if (!pr) return send(res, 404, { ok: false, error: 'Producto no encontrado.' });
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(pr.business_id);
    if (!isBusinessOwner(a, b)) return send(res, 403, { ok: false, error: 'Solo la dueña del negocio puede cambiarlo.' });
    const section = String(body.section || '').trim().slice(0, 60) || null;
    db.prepare('UPDATE business_products SET section=? WHERE id=?').run(section, pr.id);
    if (section) ensureBusinessCollection(pr.business_id, section); // v1.9.3
    return send(res, 200, { ok: true, product: db.prepare('SELECT * FROM business_products WHERE id=?').get(pr.id) });
  }
  if (pathname === '/api/set-service-section') {
    const a = accountFromToken(body.token);
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    if (!validId(body.service_id)) return badId(res);
    const sv = db.prepare('SELECT * FROM business_services WHERE id=?').get(body.service_id);
    if (!sv) return send(res, 404, { ok: false, error: 'Servicio no encontrado.' });
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(sv.business_id);
    if (!isBusinessOwner(a, b)) return send(res, 403, { ok: false, error: 'Solo la dueña del negocio puede cambiarlo.' });
    const section = String(body.section || '').trim().slice(0, 60) || null;
    db.prepare('UPDATE business_services SET section=? WHERE id=?').run(section, sv.id);
    return send(res, 200, { ok: true, service: db.prepare('SELECT * FROM business_services WHERE id=?').get(sv.id) });
  }
  // v1.10.27: envío por distancia negocio→cliente (tarifa existente,
  // haversine x1.35 mín 0.8km, sugerido $5 mín $20). Sin pin del
  // negocio o sin coords del cliente: costo configurado del negocio.
  function orderDeliveryQuote(b, lat, lng) {
    const la = Number(lat), lo = Number(lng);
    const valid = Number.isFinite(la) && Number.isFinite(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180 && !(la === 0 && lo === 0);
    if (valid && b.lat != null && b.lng != null && Number.isFinite(Number(b.lat)) && Number.isFinite(Number(b.lng))) {
      const km = Math.max(0.8, haversineKm(Number(b.lat), Number(b.lng), la, lo) * 1.35);
      return { fee: suggestedPrice(km), km: Math.round(km * 10) / 10, lat: la, lng: lo, byDistance: true };
    }
    const fee = (b.delivery_fee != null && Number.isFinite(Number(b.delivery_fee))) ? Number(b.delivery_fee) : BIZ_DELIVERY_FEE;
    return { fee, km: null, lat: valid ? la : null, lng: valid ? lo : null, byDistance: false };
  }
  // v1.10.30: negocio sin ubicacion configurada NO recibe pedidos
  // en la aplicacion (sin pin no hay envio por distancia ni punto
  // de recogida para el chofer). Se bloquea cotizacion y pedido,
  // se avisa al cliente y al dueno (max 1 aviso cada 6 h) para que
  // la configure. Por WhatsApp el cliente si puede pedir.
  function bizHasPin(b) {
    return b && b.lat != null && b.lng != null && Number.isFinite(Number(b.lat)) && Number.isFinite(Number(b.lng))
      && !(Number(b.lat) === 0 && Number(b.lng) === 0);
  }
  function notifyOwnerNoLocation(b) {
    if (!b || !b.owner_account_id) return;
    try {
      const recent = db.prepare(`SELECT id FROM owner_notifications WHERE business_id=? AND type='sin_ubicacion' AND created_at > datetime('now','-6 hours') LIMIT 1`).get(b.id);
      if (recent) return;
    } catch (e) {}
    notifyAccount(b.owner_account_id, b.id, 'sin_ubicacion', '📍 Configura tu ubicación para recibir pedidos',
      'Un cliente quiso pedir en la aplicación en ' + b.name + ' pero tu negocio no tiene ubicación configurada. Configúrala en Configuración → Contacto y ubicación para poder recibir pedidos en la app. Por WhatsApp sí te pueden pedir.',
      'sin-ubicacion-' + b.id, 'negocio', b.id);
  }
  const NO_LOCATION_ERROR = 'Este negocio aún no configura su ubicación, por eso no se puede pedir en la aplicación. Puedes pedir por WhatsApp.';
  if (pathname === '/api/order-delivery-quote') {
    if (!validId(body.business_id)) return badId(res);
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(body.business_id);
    if (!b || b.status !== 'activo') return send(res, 404, { ok: false, error: 'Negocio no encontrado o no activo.' });
    if (!bizHasPin(b)) { notifyOwnerNoLocation(b); return send(res, 400, { ok: false, error: NO_LOCATION_ERROR, code: 'no_location' }); }
    const q = orderDeliveryQuote(b, body.delivery_lat, body.delivery_lng);
    const freeDel = bizFreeDeliveryActive(b); return send(res, 200, { ok: true, delivery_fee: freeDel ? 0 : q.fee, driver_delivery_fee: q.fee, free_delivery: freeDel ? 1 : 0, delivery_km: q.km, by_distance: q.byDistance });
  }
  // v1.10.27: despacho a choferes como mandado (Enviar) cuando el
  // negocio ACEPTA/prepara. Efectivo: chofer LLEVA $productos para
  // pagar al negocio, cliente le paga TOTAL. Transferencia: ya
  // pagado, no lleva, cliente paga solo envío.
  function dispatchBusinessOrder(o) {
    if (!o || o.request_id) return o && o.request_id;
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(o.business_id);
    if (!b) return null;
    let items = []; try { items = JSON.parse(o.items_json || '[]'); } catch (e) {}
    const descItems = items.map(i => i.qty + '× ' + i.name).join(', ');
    const acct = o.account_id ? db.prepare('SELECT * FROM accounts WHERE id=?').get(o.account_id) : null;
    const efectivo = o.payment_method !== 'transferencia';
    const ins = db.prepare(`INSERT INTO requests (kind, passenger_id, passenger_name, passenger_phone,
      origin_zone, origin_detail, origin_lat, origin_lng, dest_zone, dest_detail, dest_lat, dest_lng,
      distance_km, eta_minutes, price, payment_method, description, recipient_phone, recipient_name,
      order_payment, order_amount, items_json, vehicle, client_pays, business_order_id, status, trip_stage)
      VALUES ('mandado',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'mototaxi', ?, ?, 'buscando', 'confirmado')`).run(
      acct && acct.passenger_id ? acct.passenger_id : null, o.passenger_name || null, o.passenger_phone || null,
      b.name, 'Pedido de ' + b.name + ': ' + descItems, b.lat != null ? Number(b.lat) : null, b.lng != null ? Number(b.lng) : null,
      o.delivery_zone || null, o.delivery_address || null, o.delivery_lat, o.delivery_lng,
      o.delivery_km, o.delivery_km ? Math.max(3, Math.round(o.delivery_km * 3.5)) : 10, o.delivery_fee,
      efectivo ? 'efectivo' : 'transferencia',
      'Pedido ' + b.name + ': ' + descItems + (o.note ? ' · Nota: ' + o.note : '') + (o.free_delivery ? ' · 🚚 ENVÍO GRATIS para el cliente: el negocio te paga el envío de $' + o.delivery_fee : ''),
      o.passenger_phone || null, o.passenger_name || null,
      efectivo ? 'por_pagar' : 'pagado', efectivo ? o.products_total : 0,
      o.items_json, efectivo ? o.total : (o.free_delivery ? 0 : Math.max(0, o.delivery_fee - (o.promo_discount || 0))), o.id);
    db.prepare('UPDATE business_orders SET request_id=? WHERE id=?').run(ins.lastInsertRowid, o.id);
    notifyDriversNewRequest(db.prepare('SELECT * FROM requests WHERE id=?').get(ins.lastInsertRowid), '🛍️ Nuevo pedido de ' + b.name); // v1.10.37
    if (o.promo_credit_id) {
      db.prepare('UPDATE requests SET promo_credit_id=?, promo_discount=?, client_pays=? WHERE id=?')
        .run(o.promo_credit_id, o.promo_discount || 0, efectivo ? o.total : Math.max(0, o.delivery_fee - (o.promo_discount || 0)), ins.lastInsertRowid);
      db.prepare("UPDATE promo_credits SET request_id=? WHERE id=? AND status='reserved'").run(ins.lastInsertRowid, o.promo_credit_id);
    }
    return ins.lastInsertRowid;
  }

  // v1.10.48: agrupar 2+ pedidos aceptados del mismo negocio en UN
  // solo despacho/chofer. Cada cliente conserva su total y su envío
  // ya cobrados; el chofer recibe la suma de envíos y entrega parada
  // por parada (cada pedido lleva su estado).
  if (pathname === '/api/group-orders') {
    const a = accountFromToken(body.token);
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    const ids = [...new Set((Array.isArray(body.order_ids)?body.order_ids:[]).map(x=>parseInt(x,10)).filter(x=>Number.isInteger(x)&&x>0))];
    if (ids.length < 2) return send(res, 400, { ok: false, error: 'Selecciona al menos 2 pedidos para mandarlos juntos.' });
    const orders = ids.map(id=>db.prepare('SELECT * FROM business_orders WHERE id=?').get(id));
    if (orders.some(o=>!o)) return send(res, 404, { ok: false, error: 'Un pedido no existe.' });
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(orders[0].business_id);
    if (!isBusinessOwner(a, b)) return send(res, 403, { ok: false, error: 'Solo la dueña del negocio puede agrupar sus pedidos.' });
    if (orders.some(o=>o.business_id!==b.id)) return send(res, 400, { ok: false, error: 'Los pedidos deben ser del mismo negocio.' });
    if (orders.some(o=>!['aceptado','preparando','listo'].includes(o.status))) return send(res, 400, { ok: false, error: 'Solo se agrupan pedidos aceptados que aún no salen.' });
    for (const o of orders) {
      if (o.request_id) {
        const rq = db.prepare('SELECT status FROM requests WHERE id=?').get(o.request_id);
        if (rq && rq.status==='aceptado') return send(res, 400, { ok: false, error: 'Un chofer ya aceptó uno de esos pedidos; ya no se puede agrupar.' });
      }
    }
    // cancelar despachos individuales en búsqueda
    for (const o of orders) if (o.request_id) db.prepare("UPDATE requests SET status='cancelado', cancel_reason='agrupado' WHERE id=? AND status='buscando'").run(o.request_id);
    const stops = orders.map((o,i)=>{
      let items=[]; try{items=JSON.parse(o.items_json||'[]');}catch(e){}
      return { stop:i+1, order_id:o.id, customer_name:o.passenger_name||'', customer_phone:o.passenger_phone||'',
        zone:o.delivery_zone||'', address:o.delivery_address||'', lat:o.delivery_lat, lng:o.delivery_lng,
        items:items.map(x=>({name:x.name,qty:x.qty,price:x.price})), products_total:o.products_total,
        delivery_fee:o.delivery_fee, total:o.total, payment_method:o.payment_method||'efectivo',
        collect: o.payment_method==='transferencia' ? (o.free_delivery ? 0 : Math.max(0,o.delivery_fee-(o.promo_discount||0))) : o.total, free_delivery:o.free_delivery?1:0, business_pays_delivery:o.business_pays_delivery||0, status:o.status };
    });
    const feeSum = stops.reduce((n,x)=>n+(x.delivery_fee||0),0);
    const collectSum = stops.reduce((n,x)=>n+(x.collect||0),0);
    const cashProducts = orders.filter(o=>o.payment_method!=='transferencia').reduce((n,o)=>n+(o.products_total||0),0);
    const desc = '📦 ENVÍO AGRUPADO de '+b.name+' · '+stops.length+' pedidos en un solo viaje. Recoge todo en el negocio y entrega en orden: '
      + stops.map(x=>'PARADA '+x.stop+': '+x.customer_name+' ('+(x.zone||'')+' · '+(x.address||'')+') — '+x.items.map(i=>i.qty+'× '+i.name).join(', ')+' — cobrar $'+x.collect+(x.free_delivery?' · envío gratis, el negocio te paga $'+x.business_pays_delivery:'')).join('  |  ');
    const first = orders[0];
    const ins = db.prepare(`INSERT INTO requests (kind, passenger_id, passenger_name, passenger_phone,
      origin_zone, origin_detail, origin_lat, origin_lng, dest_zone, dest_detail, dest_lat, dest_lng,
      distance_km, eta_minutes, price, payment_method, description, recipient_phone, recipient_name,
      order_payment, order_amount, items_json, vehicle, client_pays, business_order_id, group_orders_json, status, trip_stage)
      VALUES ('mandado',NULL,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'mototaxi', ?, ?, ?, 'buscando', 'confirmado')`).run(
      b.name, b.whatsapp||null, b.name, desc, b.lat!=null?Number(b.lat):null, b.lng!=null?Number(b.lng):null,
      first.delivery_zone||null, first.delivery_address||null, first.delivery_lat, first.delivery_lng,
      first.delivery_km, 15, feeSum, 'efectivo', desc,
      first.passenger_phone||null, first.passenger_name||null,
      cashProducts>0?'por_pagar':'pagado', cashProducts,
      JSON.stringify(stops.flatMap(x=>x.items.map(i=>({...i,order_id:x.order_id,customer_name:x.customer_name})))),
      collectSum, first.id, JSON.stringify(stops));
    orders.forEach((o,i)=>db.prepare('UPDATE business_orders SET request_id=?, group_id=?, group_stop=? WHERE id=?').run(ins.lastInsertRowid, ins.lastInsertRowid, i+1, o.id));
    notifyDriversNewRequest(db.prepare('SELECT * FROM requests WHERE id=?').get(ins.lastInsertRowid), '📦 Envío agrupado de '+b.name+' · '+stops.length+' pedidos');
    return send(res, 200, { ok:true, request_id:ins.lastInsertRowid, stops, delivery_fee_total:feeSum, collect_total:collectSum });
  }
  // Chofer marca entregada UNA parada del envío agrupado; el destino
  // pasa a la siguiente y al entregar la última se finaliza el viaje.
  if (pathname === '/api/group-order-delivered') {
    const { driver_id, request_id, order_id } = body;
    if (!validId(request_id) || !validId(order_id)) return badId(res);
    const r = db.prepare('SELECT * FROM requests WHERE id=?').get(request_id);
    if (!r) return send(res, 404, { ok:false, error:'No encontrado.' });
    if (r.driver_id !== driver_id) return send(res, 403, { ok:false, error:'Solo el conductor asignado.' });
    const o = db.prepare('SELECT * FROM business_orders WHERE id=? AND request_id=?').get(order_id, request_id);
    if (!o) return send(res, 404, { ok:false, error:'Esa parada no es de este envío.' });
    db.prepare("UPDATE business_orders SET status='entregado' WHERE id=?").run(o.id);
    try { const gs=JSON.parse(r.group_orders_json||'[]'); gs.forEach(x=>{ if(x.order_id===o.id) x.status='entregado'; }); db.prepare('UPDATE requests SET group_orders_json=? WHERE id=?').run(JSON.stringify(gs), request_id); } catch(e){}
    consumePromoForOrder(o);
    if (o.account_id) notifyAccount(o.account_id, o.business_id, 'pedido', '✅ Tu pedido fue entregado', 'Pedido de $'+o.total+'. ¡Gracias!', 'pedido-entregado-'+o.id, 'mi_pedido', o.id);
    const pending = db.prepare("SELECT * FROM business_orders WHERE request_id=? AND status IN ('aceptado','preparando','listo','en_camino') ORDER BY group_stop ASC").all(request_id);
    if (!pending.length) {
      db.prepare("UPDATE requests SET trip_stage='entregado', status='finalizado', finished_at=datetime('now') WHERE id=?").run(request_id);
      consumePromoForRequest(request_id);
    } else {
      const nx = pending[0];
      db.prepare('UPDATE requests SET dest_zone=?, dest_detail=?, dest_lat=?, dest_lng=?, recipient_name=?, recipient_phone=? WHERE id=?')
        .run(nx.delivery_zone||null, nx.delivery_address||null, nx.delivery_lat, nx.delivery_lng, nx.passenger_name||null, nx.passenger_phone||null, request_id);
      db.prepare("UPDATE business_orders SET status='en_camino' WHERE id=?").run(nx.id);
    }
    return send(res, 200, { ok:true, pending:pending.length, request:decorateRequest(db.prepare('SELECT * FROM requests WHERE id=?').get(request_id)) });
  }
  // Pedido (entrega y catálogo/bazar v1.10.35): productos y envío SIEMPRE separados.
  // La entrega se hace como un mandado normal que pide el propio negocio.
  // Tope gratis: 30 pedidos/citas al mes por negocio; con Premium, ilimitados.
  if (pathname === '/api/create-order') {
    const a = accountFromToken(body.token);
    if (!a && !String(body.customer_phone || '').trim()) return send(res, 401, { ok: false, error: 'Inicia sesión primero o escribe tu número de teléfono.' });
    if (!validId(body.business_id)) return badId(res);
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(body.business_id);
    if (!b || b.status !== 'activo') return send(res, 404, { ok: false, error: 'Negocio no encontrado o no activo.' });
    if (b.type !== 'entrega' && b.type !== 'catalogo') return send(res, 400, { ok: false, error: 'Este negocio no vende por entrega.' }); // v1.10.35 bazar/catálogo
    if (!bizEffectiveOpen(b)) return send(res, 400, { ok: false, error: 'El negocio está cerrado por ahora.' }); // v1.9.1: abierto EFECTIVO (horario + override), no el crudo
    if (!bizHasPin(b)) { notifyOwnerNoLocation(b); return send(res, 400, { ok: false, error: NO_LOCATION_ERROR, code: 'no_location' }); } // v1.10.30
    if (!businessIsPremium(b) && businessMonthCount(b.id) >= FREE_BIZ_MAX_MONTHLY) return send(res, 400, { ok: false, error: `Este negocio llegó a sus ${FREE_BIZ_MAX_MONTHLY} pedidos/citas gratis del mes. Activa el paquete Premium ($100 al mes) para pedidos ilimitados.` });
    // v1.10.29: un pedido activo por cliente+negocio.
    const dupPhone = cleanPhone(body.customer_phone || (a && a.phone) || '');
    const dup = db.prepare(`SELECT id FROM business_orders WHERE business_id=? AND status IN ('pendiente','aceptado','preparando','listo','en_camino') AND ((? IS NOT NULL AND account_id=?) OR (?<>'' AND passenger_phone=?)) LIMIT 1`).get(b.id, a?a.id:null, a?a.id:null, dupPhone, dupPhone);
    if (dup) return send(res, 409, { ok: false, error: 'Ya tienes un pedido en curso en este negocio. Espera a que concluya para pedir de nuevo.', active_order_id: dup.id });
    const items = Array.isArray(body.items) ? body.items : [];
    if (!items.length) return send(res, 400, { ok: false, error: 'El carrito está vacío.' });
    let productsTotal = 0;
    const cleanItems = [];
    for (const it of items) {
      if (!validId(it.product_id)) return send(res, 400, { ok: false, error: 'Un producto del carrito no es válido.' });
      const pr = db.prepare('SELECT * FROM business_products WHERE id=? AND business_id=?').get(it.product_id, b.id);
      if (!pr) return send(res, 400, { ok: false, error: 'Un producto del carrito no es de este negocio.' });
      const qty = Math.max(1, Math.min(99, parseInt(it.qty, 10) || 1));
      productsTotal += pr.price * qty;
      cleanItems.push({ product_id: pr.id, name: pr.name, price: pr.price, qty });
    }
    productsTotal = Math.round(productsTotal * 100) / 100;
    // v1.10.27: envío VALIDADO en servidor desde coords (nunca el del
    // cliente); sin coords/pin cae al costo configurado del negocio.
    const quote = orderDeliveryQuote(b, body.delivery_lat, body.delivery_lng);
    const deliveryFee = quote.fee; // envío del chofer (por distancia)
    const freeDel = bizFreeDeliveryActive(b); // v1.10.50 cliente $0, negocio paga al chofer
    const payMethod = body.payment_method === 'transferencia' ? 'transferencia' : 'efectivo';
    // v1.10.33: credito (racha/cita) descuenta SOLO el envio; paga diferencia.
    let orderCredit = null, orderDiscount = 0;
    if (!freeDel && (body.use_promo_credit === true || body.use_promo_credit === 1 || body.use_promo_credit === '1' || body.promo_credit_id != null)) {
      if (!a) return send(res, 400, { ok: false, error: 'Inicia sesión para usar tu crédito.' });
      orderCredit = body.promo_credit_id != null
        ? db.prepare("SELECT * FROM promo_credits WHERE id=? AND account_id=? AND status='available'").get(body.promo_credit_id, a.id)
        : db.prepare("SELECT * FROM promo_credits WHERE account_id=? AND status='available' ORDER BY created_at ASC, id ASC LIMIT 1").get(a.id);
      if (!orderCredit) return send(res, 400, { ok: false, error: 'No tienes un crédito disponible.' });
      orderDiscount = promoDiscountFor(deliveryFee, orderCredit.amount);
    }
    const custName = String(body.customer_name || (a && a.name) || '').trim();
    const custPhone = String(body.customer_phone || (a && a.phone) || '').trim();
    const zoneTxt = String(body.delivery_zone || '').trim() || null;
    const addrTxt = String(body.delivery_address || body.detail || '').trim() || null;
    if (!addrTxt) return send(res, 400, { ok: false, error: 'Pon una referencia de tu casa para que el chofer te encuentre.' }); // v1.10.30 referencia obligatoria
    const r = db.prepare(`INSERT INTO business_orders (business_id, account_id, passenger_name, passenger_phone, items_json, products_total, delivery_fee, total, status, detail, delivery_zone, delivery_address, payment_method, note, delivery_lat, delivery_lng, delivery_km, promo_credit_id, promo_discount, free_delivery, business_pays_delivery)
      VALUES (?,?,?,?,?,?,?,?, 'pendiente', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(b.id, a ? a.id : null, custName, custPhone, JSON.stringify(cleanItems), productsTotal, deliveryFee, productsTotal + (freeDel ? 0 : deliveryFee - orderDiscount),
      String(body.detail || body.delivery_address || '').trim() || null,
      zoneTxt, addrTxt, payMethod, String(body.note || '').trim() || null,
      quote.lat, quote.lng, quote.km, orderCredit ? orderCredit.id : null, orderDiscount, freeDel ? 1 : 0, freeDel ? deliveryFee : 0);
    if (orderCredit) {
      const updC = db.prepare("UPDATE promo_credits SET status='reserved' WHERE id=? AND status='available'").run(orderCredit.id);
      if (!updC.changes) { db.prepare('DELETE FROM business_orders WHERE id=?').run(r.lastInsertRowid); return send(res, 400, { ok: false, error: 'Ese crédito ya no está disponible.' }); }
    }
    if (b.owner_account_id && (!a || a.id !== b.owner_account_id)) {
      notifyAccount(b.owner_account_id, b.id, 'pedido', '🛍️ Nuevo pedido en ' + b.name,
        (custName || 'Un cliente') + ' pidió ' + cleanItems.map(i=>i.qty + '× ' + i.name).join(', ') + ' · Total $' + (productsTotal + (freeDel ? 0 : deliveryFee - orderDiscount)) + (freeDel ? ' · 🚚 Envío gratis: tú le pagas $' + deliveryFee + ' al chofer' : '') + '. Revísalo en Pedidos.',
        'pedido-' + r.lastInsertRowid, 'pedidos', r.lastInsertRowid);
    }
    return send(res, 200, { ok: true, order: db.prepare('SELECT * FROM business_orders WHERE id=?').get(r.lastInsertRowid) });
  }
  // Pedidos por teléfono, SIN exigir sesión (v1.4.0: "Ver mi pedido").
  if (pathname === '/api/orders-by-phone') {
    expireStaleOrders();
    const ph = cleanPhone(q.get('phone') || body.phone);
    if (ph.length !== 10) return send(res, 400, { ok: false, error: 'Escribe tu número de 10 dígitos.' });
    const list = db.prepare(`SELECT o.*, b.name AS business_name, b.bank_name AS business_bank_name, b.bank_clabe AS business_bank_clabe, b.bank_holder AS business_bank_holder, b.whatsapp AS business_whatsapp, (b.logo IS NOT NULL AND b.logo <> '') AS business_has_logo, r.status AS request_status, r.trip_stage AS request_stage, r.driver_name AS request_driver, (SELECT o2.id FROM offers o2 WHERE o2.request_id=o.request_id AND o2.kind='contraoferta' AND o2.status='pendiente' ORDER BY o2.id DESC LIMIT 1) AS counter_offer_id, (SELECT o2.price FROM offers o2 WHERE o2.request_id=o.request_id AND o2.kind='contraoferta' AND o2.status='pendiente' ORDER BY o2.id DESC LIMIT 1) AS counter_price, (SELECT o2.driver_name FROM offers o2 WHERE o2.request_id=o.request_id AND o2.kind='contraoferta' AND o2.status='pendiente' ORDER BY o2.id DESC LIMIT 1) AS counter_driver FROM business_orders o JOIN businesses b ON b.id=o.business_id LEFT JOIN requests r ON r.id=o.request_id WHERE o.passenger_phone=? AND COALESCE(o.hidden_by_client,0)=0 ORDER BY o.id DESC LIMIT 50`).all(ph);
    return send(res, 200, { ok: true, orders: list });
  }
  if (pathname === '/api/cancel-order') {
    const ph = cleanPhone(body.phone || '');
    if (!validId(body.order_id)) return badId(res);
    const o = db.prepare('SELECT * FROM business_orders WHERE id=?').get(body.order_id);
    if (!o) return send(res, 404, { ok: false, error: 'Pedido no encontrado.' });
    const a = accountFromToken(body.token);
    const mine = (a && o.account_id === a.id) || (ph.length === 10 && cleanPhone(o.passenger_phone) === ph);
    if (!mine) return send(res, 403, { ok: false, error: 'Solo quien hizo el pedido puede cancelarlo.' });
    if (o.status !== 'pendiente') return send(res, 400, { ok: false, error: 'Este pedido ya fue aceptado por el negocio y no se puede cancelar.' });
    db.prepare(`UPDATE business_orders SET status='cancelado' WHERE id=?`).run(body.order_id);
    releasePromoForOrder(o);
    if (o.request_id) db.prepare("UPDATE requests SET status='cancelado' WHERE id=? AND status='buscando'").run(o.request_id);
    const ob = db.prepare('SELECT * FROM businesses WHERE id=?').get(o.business_id);
    if (ob && ob.owner_account_id && (!a || a.id !== ob.owner_account_id))
      notifyAccount(ob.owner_account_id, ob.id, 'pedido', '❌ Pedido cancelado en ' + ob.name,
        (o.passenger_name || 'El cliente') + ' canceló su pedido de $' + o.total + '.', 'pedido-cancel-' + o.id, 'pedidos', o.id);
    return send(res, 200, { ok: true });
  }
  if (pathname === '/api/my-orders') {
    expireStaleOrders();
    const a = accountFromToken(body.token || q.get('token'));
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    const list = db.prepare(`SELECT o.*, b.name AS business_name, b.bank_name AS business_bank_name, b.bank_clabe AS business_bank_clabe, b.bank_holder AS business_bank_holder, b.whatsapp AS business_whatsapp, (b.logo IS NOT NULL AND b.logo <> '') AS business_has_logo, r.status AS request_status, r.trip_stage AS request_stage, r.driver_name AS request_driver, (SELECT o2.id FROM offers o2 WHERE o2.request_id=o.request_id AND o2.kind='contraoferta' AND o2.status='pendiente' ORDER BY o2.id DESC LIMIT 1) AS counter_offer_id, (SELECT o2.price FROM offers o2 WHERE o2.request_id=o.request_id AND o2.kind='contraoferta' AND o2.status='pendiente' ORDER BY o2.id DESC LIMIT 1) AS counter_price, (SELECT o2.driver_name FROM offers o2 WHERE o2.request_id=o.request_id AND o2.kind='contraoferta' AND o2.status='pendiente' ORDER BY o2.id DESC LIMIT 1) AS counter_driver FROM business_orders o JOIN businesses b ON b.id=o.business_id LEFT JOIN requests r ON r.id=o.request_id WHERE o.account_id=? AND COALESCE(o.hidden_by_client,0)=0 ORDER BY o.id DESC LIMIT 50`).all(a.id);
    return send(res, 200, { ok: true, orders: list });
  }
  // v1.10.29: cliente borra de SU lista pedido concluido/cancelado
  // (deslizar -> X). Se oculta; negocio/estadisticas intactos.
  if (pathname === '/api/my-active-order') {
    expireStaleOrders();
    const a = accountFromToken(body.token || q.get('token'));
    const ph = cleanPhone(q.get('phone') || body.phone || (a && a.phone) || '');
    const bid = q.get('business_id') || body.business_id;
    if (!validId(bid)) return badId(res);
    const o = db.prepare(`SELECT o.*, b.name AS business_name, b.bank_name AS business_bank_name, b.bank_clabe AS business_bank_clabe, b.bank_holder AS business_bank_holder, b.whatsapp AS business_whatsapp, (b.logo IS NOT NULL AND b.logo <> '') AS business_has_logo, r.status AS request_status, r.driver_name AS request_driver, (SELECT o2.id FROM offers o2 WHERE o2.request_id=o.request_id AND o2.kind='contraoferta' AND o2.status='pendiente' ORDER BY o2.id DESC LIMIT 1) AS counter_offer_id, (SELECT o2.price FROM offers o2 WHERE o2.request_id=o.request_id AND o2.kind='contraoferta' AND o2.status='pendiente' ORDER BY o2.id DESC LIMIT 1) AS counter_price, (SELECT o2.driver_name FROM offers o2 WHERE o2.request_id=o.request_id AND o2.kind='contraoferta' AND o2.status='pendiente' ORDER BY o2.id DESC LIMIT 1) AS counter_driver FROM business_orders o JOIN businesses b ON b.id=o.business_id LEFT JOIN requests r ON r.id=o.request_id WHERE o.business_id=? AND o.status IN ('pendiente','aceptado','preparando','listo','en_camino') AND ((? IS NOT NULL AND o.account_id=?) OR (?<>'' AND o.passenger_phone=?)) ORDER BY o.id DESC LIMIT 1`).get(bid, a?a.id:null, a?a.id:null, ph, ph);
    return send(res, 200, { ok: true, order: o || null });
  }
  if (pathname === '/api/delete-my-order') {
    if (!validId(body.order_id)) return badId(res);
    const o = db.prepare('SELECT * FROM business_orders WHERE id=?').get(body.order_id);
    if (!o) return send(res, 404, { ok: false, error: 'Pedido no encontrado.' });
    const a = accountFromToken(body.token);
    const ph = cleanPhone(body.phone || '');
    const mine = (a && o.account_id === a.id) || (ph.length === 10 && cleanPhone(o.passenger_phone) === ph);
    if (!mine) return send(res, 403, { ok: false, error: 'Solo quien hizo el pedido puede borrarlo de su lista.' });
    if (!['entregado','entregado_por_negocio','cancelado','rechazado'].includes(o.status))
      return send(res, 400, { ok: false, error: 'Este pedido todavia no concluye: solo puedes cancelarlo si sigue pendiente.' });
    db.prepare(`UPDATE business_orders SET hidden_by_client=1 WHERE id=?`).run(o.id);
    return send(res, 200, { ok: true });
  }
  if (pathname === '/api/business-orders') {
    expireStaleOrders();
    const a = accountFromToken(body.token || q.get('token'));
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    const bid = q.get('business_id') || body.business_id;
    if (!validId(bid)) return badId(res);
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(bid);
    if (!b) return send(res, 404, { ok: false, error: 'Negocio no encontrado.' });
    if (!isBusinessOwner(a, b)) return send(res, 403, { ok: false, error: 'Solo la dueña del negocio puede ver sus pedidos.' });
    const list = db.prepare(`SELECT o.*, r.status AS request_status, r.trip_stage AS request_stage, r.driver_name AS request_driver, r.created_at AS request_created_at, r.kind AS request_kind, r.origin_zone AS request_origin, r.dest_zone AS request_dest, r.price AS request_price, r.description AS request_description FROM business_orders o LEFT JOIN requests r ON r.id=o.request_id WHERE o.business_id=? ORDER BY o.id DESC LIMIT 100`).all(b.id);
    return send(res, 200, { ok: true, orders: list });
  }
  if (pathname === '/api/set-order-status') {
    expireStaleOrders();
    const a = accountFromToken(body.token);
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    if (!validId(body.order_id)) return badId(res);
    const o = db.prepare('SELECT * FROM business_orders WHERE id=?').get(body.order_id);
    if (!o) return send(res, 404, { ok: false, error: 'Pedido no encontrado.' });
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(o.business_id);
    if (!isBusinessOwner(a, b)) return send(res, 403, { ok: false, error: 'Solo la dueña del negocio puede cambiar el pedido.' });
    if (!['pendiente', 'aceptado', 'preparando', 'listo', 'en_camino', 'entregado', 'entregado_por_negocio', 'cancelado', 'rechazado'].includes(String(body.status))) return send(res, 400, { ok: false, error: 'Estado no válido.' });
    // v1.10.28: 'Enviarlo por mi cuenta' — solo tras aceptar y si
    // ningún chofer de SanFerGo ya lo tomó; cierra el pedido.
    if (String(body.status) === 'entregado_por_negocio') {
      if (!['aceptado','preparando','listo','en_camino'].includes(o.status))
        return send(res, 400, { ok: false, error: 'Primero acepta el pedido; después puedes enviarlo por tu cuenta.' });
      const rq = o.request_id ? db.prepare('SELECT status FROM requests WHERE id=?').get(o.request_id) : null;
      if (rq && rq.status === 'aceptado')
        return send(res, 400, { ok: false, error: 'Un chofer de SanFerGo ya aceptó este pedido y va por él.' });
    }
    if (String(body.status) === 'aceptado') {
      const prep = [20,30,40,50,60].includes(parseInt(body.prep_minutes,10)) ? parseInt(body.prep_minutes,10) : 30;
      db.prepare(`UPDATE business_orders SET status='aceptado', prep_minutes=?, accepted_at=datetime('now'), ready_at=datetime('now', '+' || ? || ' minutes') WHERE id=?`).run(prep, prep, o.id);
    } else {
      db.prepare('UPDATE business_orders SET status=?' + (String(body.status)==='entregado_por_negocio' ? ', own_delivery=1' : '') + ' WHERE id=?').run(body.status, body.order_id);
    }
    if (['aceptado','preparando','listo'].includes(String(body.status))) dispatchBusinessOrder(db.prepare('SELECT * FROM business_orders WHERE id=?').get(o.id));
    // v1.10.31: Pedido listo avisa al cliente y al chofer asignado.
    if (String(body.status) === 'listo') {
      if (o.account_id) notifyAccount(o.account_id, b.id, 'pedido', '✅ Tu pedido está listo en ' + b.name, 'El mototaxi pasará a recogerlo para llevártelo.', 'pedido-listo-' + o.id, 'mi_pedido', o.id);
      const rq2 = o.request_id ? db.prepare('SELECT driver_id, driver_name FROM requests WHERE id=?').get(o.request_id) : null;
      if (rq2 && rq2.driver_id) {
        const dAcct = db.prepare('SELECT id FROM accounts WHERE driver_id=? ORDER BY id LIMIT 1').get(rq2.driver_id);
        if (dAcct) notifyAccount(dAcct.id, b.id, 'pedido', '✅ Pedido listo en ' + b.name, 'El pedido de ' + (o.passenger_name || 'tu cliente') + ' ya está listo: pasa a recogerlo.', 'pedido-listo-chofer-' + o.id, 'mandados', o.request_id);
      }
    }
    if (['cancelado','rechazado'].includes(String(body.status))) releasePromoForOrder(o);
    if (['entregado','entregado_por_negocio'].includes(String(body.status))) consumePromoForOrder(o);
    if (['cancelado','rechazado','entregado_por_negocio'].includes(String(body.status)) && o.request_id) {
      const others = db.prepare("SELECT COUNT(*) c FROM business_orders WHERE request_id=? AND id<>? AND status IN ('aceptado','preparando','listo','en_camino')").get(o.request_id, o.id).c;
      if (!others) db.prepare("UPDATE requests SET status='cancelado' WHERE id=? AND status='buscando'").run(o.request_id);
      else db.prepare('UPDATE business_orders SET group_id=NULL, group_stop=NULL WHERE id=?').run(o.id);
    }
    if (o.account_id && ['aceptado','rechazado','cancelado','en_camino','entregado','entregado_por_negocio'].includes(String(body.status))) {
      const lbl = { aceptado:'✅ Tu pedido fue aceptado', rechazado:'❌ Tu pedido no fue aceptado', cancelado:'❌ Tu pedido fue cancelado', en_camino:'🛺 Tu pedido va en camino', entregado:'✅ Tu pedido fue entregado', entregado_por_negocio:'🛺 Tu pedido va en camino' }[body.status];
      notifyAccount(o.account_id, b.id, 'pedido', lbl + ' en ' + b.name, String(body.status)==='entregado_por_negocio' ? b.name + ' enviará tu pedido por su cuenta con su chofer de confianza. El pedido quedó concluido en SanFerGo.' : String(body.status)==='aceptado' ? 'Estara listo en unos ' + (db.prepare('SELECT prep_minutes FROM business_orders WHERE id=?').get(o.id).prep_minutes || 30) + ' minutos. Pedido de $' + o.total + '.' : 'Pedido de $' + o.total + ' en ' + b.name + '.', 'pedido-status-' + o.id + '-' + body.status, 'mi_pedido', o.id);
    }
    return send(res, 200, { ok: true });
  }
  // Cita (solo tipo 'citas'): reserva por día y hora, sin encimes.
  // v1.8.3 (wizard): servicios de una cita (varios por sesión) + total.
  // Las citas viejas no tienen filas en appointment_services: se cae
  // al service_id único de siempre.
  function apptServices(apId) {
    return db.prepare(`SELECT s.id, s.name, s.price, s.duration_minutes FROM appointment_services a JOIN business_services s ON s.id=a.service_id WHERE a.appointment_id=? ORDER BY a.rowid ASC`).all(apId);
  }
  function apptWithServices(list) {
    return list.map(ap => {
      let svcs = [];
      try { svcs = apptServices(ap.id); } catch (e) { svcs = []; }
      if (!svcs.length && ap.service_id) { const s = db.prepare('SELECT id, name, price, duration_minutes FROM business_services WHERE id=?').get(ap.service_id); if (s) svcs = [s]; }
      const total = Math.round(svcs.reduce((n,s)=> n + (s.price || 0), 0) * 100) / 100;
      return Object.assign({}, ap, { services: svcs.map(s=>({ id: s.id, name: s.name, price: s.price, duration_minutes: (s.duration_minutes != null ? s.duration_minutes : 60) || 60 })), total_price: total });
    });
  }
  // v1.10.20: próximas (pendiente/confirmada futura) arriba por fecha;
  // canceladas/concluidas abajo, más recientes primero.
  function apptFinished(ap){
    const slotMs = Date.parse(ap.date + 'T' + ap.time + ':00-06:00') + ((ap.duration_minutes || 60) * 60000);
    return ap.status === 'cancelada' || ap.status === 'realizada' || slotMs <= Date.now();
  }
  function apptSorted(list){
    return list.slice().sort((x,y)=>{
      const fx = apptFinished(x) ? 1 : 0, fy = apptFinished(y) ? 1 : 0;
      if(fx !== fy) return fx - fy;
      const kx = x.date + ' ' + x.time, ky = y.date + ' ' + y.time;
      return fx ? (kx < ky ? 1 : kx > ky ? -1 : 0) : (kx < ky ? -1 : kx > ky ? 1 : 0);
    });
  }
  if (pathname === '/api/create-appointment') {
    const a = accountFromToken(body.token);
    if (!a && !String(body.client_phone || '').trim()) return send(res, 401, { ok: false, error: 'Inicia sesión primero o escribe tu número de WhatsApp.' });
    if (!validId(body.business_id)) return badId(res);
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(body.business_id);
    if (!b || b.status !== 'activo') return send(res, 404, { ok: false, error: 'Negocio no encontrado o no activo.' });
    if (b.type !== 'citas') return send(res, 400, { ok: false, error: 'Este negocio no agenda citas.' });
    // v1.10.13 (usuario, 2026-12-11): con el negocio cerrado AHORA
    // (fuera de horario o cierre manual) SÍ se puede agendar una cita
    // futura dentro de su horario; solo se marca para avisar que se
    // confirmará cuando abra. Los pedidos de restaurante conservan
    // su guarda de cerrado en /api/create-order.
    const bookedWhileClosed = bizEffectiveOpen(b) ? 0 : 1;
    if (!businessIsPremium(b) && businessMonthCount(b.id) >= FREE_BIZ_MAX_MONTHLY) return send(res, 400, { ok: false, error: `Este negocio llegó a sus ${FREE_BIZ_MAX_MONTHLY} pedidos/citas gratis del mes. Activa el paquete Premium ($100 al mes) para citas ilimitadas.` });
    // v1.8.3 (wizard): VARIOS servicios en una sola cita. service_ids
    // (array) o service_id (uno solo, compat). service_id queda como el
    // primer servicio; la duración total es la SUMA de las duraciones
    // (60 min por defecto cada una sin duración puesta) y el solape se
    // revisa con esa duración total.
    let svcIds = [];
    if (Array.isArray(body.service_ids)) svcIds = body.service_ids.map(x=>parseInt(x,10)).filter(x=>Number.isInteger(x) && x>0);
    else if (validId(body.service_id)) svcIds = [parseInt(body.service_id,10)];
    svcIds = [...new Set(svcIds)];
    if (!svcIds.length) return send(res, 400, { ok: false, error: 'Elige al menos un servicio.' });
    const svcs = [];
    for (const sid of svcIds) {
      const sv = db.prepare('SELECT * FROM business_services WHERE id=? AND business_id=?').get(sid, b.id);
      if (!sv) return send(res, 400, { ok: false, error: 'Servicio no encontrado en este negocio.' });
      if (sv.available === 0) return send(res, 400, { ok: false, error: 'El servicio «' + sv.name + '» no está disponible ahorita.' });
      svcs.push(sv);
    }
    const date = String(body.date || '').trim(), time = String(body.time || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return send(res, 400, { ok: false, error: 'Elige el día (AAAA-MM-DD) y la hora (HH:MM) de tu cita.' });
    // v1.10.13: horario pasado no se agenda (hora de Chiapas, UTC-6).
    const [yy, mo, dd] = date.split('-').map(Number);
    const [hh, mi] = time.split(':').map(Number);
    const slotMs = Date.UTC(yy, mo - 1, dd, hh, mi) + 6 * 3600 * 1000;
    const slotCheck = new Date(slotMs - 6 * 3600 * 1000);
    if (slotCheck.getUTCFullYear() !== yy || slotCheck.getUTCMonth() !== mo - 1 || slotCheck.getUTCDate() !== dd || hh > 23 || mi > 59)
      return send(res, 400, { ok: false, error: 'Elige un día y una hora válidos para tu cita.' });
    if (slotMs <= Date.now()) return send(res, 400, { ok: false, error: 'Esa hora ya pasó. Elige otra hora.' });
    // Sin encimes: solape real de intervalos [inicio, inicio+duración).
    const toMin = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
    const newStart = toMin(time), newDur = svcs.reduce((n,sv)=> n + ((sv.duration_minutes != null ? sv.duration_minutes : 60) || 60), 0), newEnd = newStart + newDur;
    const totalPrice = Math.round(svcs.reduce((n,sv)=> n + (sv.price || 0), 0) * 100) / 100;
    const existing = db.prepare(`SELECT ap.*, s.duration_minutes AS service_duration FROM business_appointments ap
      LEFT JOIN business_services s ON s.id=ap.service_id
      WHERE ap.business_id=? AND ap.date=? AND ap.status!='cancelada'`).all(b.id, date);
    const clash = existing.find(ap => {
      const dur2 = (ap.duration_minutes != null ? ap.duration_minutes : (ap.service_duration != null ? ap.service_duration : 60)) || 60;
      const s2 = toMin(ap.time), e2 = s2 + dur2;
      return newStart < e2 && s2 < newEnd;
    });
    if (clash) return send(res, 400, { ok: false, error: 'Esa hora se cruza con otra cita de este negocio. Elige otra hora.' });
    const r = db.prepare(`INSERT INTO business_appointments (business_id, service_id, account_id, client_name, client_phone, date, time, duration_minutes, booked_while_closed, status)
      VALUES (?,?,?,?,?,?,?,?,?, 'reservada')`).run(b.id, svcs[0].id, a ? a.id : null, String(body.client_name || (a && a.name) || '').trim(), String(body.client_phone || (a && a.phone) || '').trim(), date, time, newDur, bookedWhileClosed);
    const apptId = r.lastInsertRowid;
    for (const sv of svcs) db.prepare(`INSERT OR IGNORE INTO appointment_services (appointment_id, service_id) VALUES (?,?)`).run(apptId, sv.id);
    const appt = db.prepare('SELECT * FROM business_appointments WHERE id=?').get(apptId);
    appt.services = svcs.map(sv=>({ id: sv.id, name: sv.name, price: sv.price, duration_minutes: (sv.duration_minutes != null ? sv.duration_minutes : 60) || 60 }));
    appt.total_price = totalPrice;
    appt.total_duration = newDur;
    if (b.owner_account_id && (!a || a.id !== b.owner_account_id)) {
      notifyAccount(b.owner_account_id, b.id, 'cita', '📅 Nueva cita en ' + b.name,
        svcs.map(sv=>sv.name).join(' + ') + ' · ' + date + ' a las ' + time + ' hrs · ' + (String(body.client_name || (a && a.name) || 'Cliente').trim()) + '. Confírmala en tu agenda.',
        'cita-nueva-' + apptId, 'agenda', apptId);
    }
    return send(res, 200, { ok: true, appointment: appt, booked_while_closed: bookedWhileClosed,
      message: bookedWhileClosed ? '✅ Tu cita se envió. Se confirmará cuando abra el negocio.' : null });
  }
  // v1.8.3 (wizard): huecos ocupados de un día, para pintar las horas
  // en gris en el paso 2. Público, sin nombres ni teléfonos: solo hora
  // y duración de las citas no canceladas.
  if (pathname === '/api/appointment-day') {
    const bid = q.get('business_id');
    if (!validId(bid)) return badId(res);
    const date = String(q.get('date') || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return send(res, 400, { ok: false, error: 'Fecha inválida.' });
    const bb = db.prepare('SELECT * FROM businesses WHERE id=?').get(bid);
    if (!bb) return send(res, 404, { ok: false, error: 'Negocio no encontrado.' });
    const list = db.prepare(`SELECT time, duration_minutes FROM business_appointments WHERE business_id=? AND date=? AND status!='cancelada' ORDER BY time ASC`).all(bb.id, date);
    return send(res, 200, { ok: true, appointments: list.map(x=>({ time: x.time, duration_minutes: (x.duration_minutes != null ? x.duration_minutes : 60) || 60 })) });
  }
  // Citas por teléfono, SIN exigir sesión (v1.4.0: "Ver mi cita").
  if (pathname === '/api/appointments-by-phone') {
    const ph = cleanPhone(q.get('phone') || body.phone);
    if (ph.length !== 10) return send(res, 400, { ok: false, error: 'Escribe tu número de 10 dígitos.' });
    const list = db.prepare(`SELECT ap.*, b.name AS business_name, s.name AS service_name FROM business_appointments ap
      JOIN businesses b ON b.id=ap.business_id LEFT JOIN business_services s ON s.id=ap.service_id
      WHERE ap.client_phone=? AND COALESCE(ap.hidden_by_client,0)=0 ORDER BY ap.date DESC, ap.time DESC LIMIT 50`).all(ph);
    return send(res, 200, { ok: true, appointments: apptWithServices(apptSorted(list)) });
  }
  if (pathname === '/api/my-appointments') {
    const a = accountFromToken(body.token || q.get('token'));
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    const list = db.prepare(`SELECT ap.*, b.name AS business_name, s.name AS service_name FROM business_appointments ap
      JOIN businesses b ON b.id=ap.business_id LEFT JOIN business_services s ON s.id=ap.service_id
      WHERE ap.account_id=? AND COALESCE(ap.hidden_by_client,0)=0 ORDER BY ap.date DESC, ap.time DESC LIMIT 50`).all(a.id);
    return send(res, 200, { ok: true, appointments: apptWithServices(apptSorted(list)) });
  }
  if (pathname === '/api/business-appointments') {
    const a = accountFromToken(body.token || q.get('token'));
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    const bid = q.get('business_id') || body.business_id;
    if (!validId(bid)) return badId(res);
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(bid);
    if (!b) return send(res, 404, { ok: false, error: 'Negocio no encontrado.' });
    if (!isBusinessOwner(a, b)) return send(res, 403, { ok: false, error: 'Solo la dueña del negocio puede ver su agenda.' });
    const list = db.prepare(`SELECT ap.*, s.name AS service_name FROM business_appointments ap
      LEFT JOIN business_services s ON s.id=ap.service_id WHERE ap.business_id=? AND COALESCE(ap.hidden_by_owner,0)=0 ORDER BY ap.date ASC, ap.time ASC LIMIT 200`).all(b.id);
    return send(res, 200, { ok: true, appointments: apptWithServices(apptSorted(list)) });
  }
  // (v1.8.4) Conteo de citas pendientes de confirmación para la bolita
  // del botón "Ver citas" del perfil (solo la dueña o el admin).
  if (pathname === '/api/business-appointments-pending-count') {
    const a = accountFromToken(body.token || q.get('token'));
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    const bid = q.get('business_id') || body.business_id;
    if (!validId(bid)) return badId(res);
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(bid);
    if (!b) return send(res, 404, { ok: false, error: 'Negocio no encontrado.' });
    if (!isBusinessOwner(a, b)) return send(res, 403, { ok: false, error: 'Solo la dueña del negocio puede ver su agenda.' });
    const row = db.prepare(`SELECT COUNT(*) AS n FROM business_appointments WHERE business_id=? AND status='reservada'`).get(b.id);
    return send(res, 200, { ok: true, pending: row ? row.n : 0 });
  }
  // v1.10.20: cliente borra de SU lista una cita concluida/cancelada
  // (deslizar → X). Pendiente/futura no: solo cancelar. Se oculta,
  // no se borra la fila (agenda/estadísticas del negocio intactas).
  if (pathname === '/api/delete-my-appointment') {
    const a = accountFromToken(body.token);
    if (!validId(body.appointment_id)) return badId(res);
    const ap = db.prepare('SELECT * FROM business_appointments WHERE id=?').get(body.appointment_id);
    if (!ap) return send(res, 404, { ok: false, error: 'Cita no encontrada.' });
    const ph = cleanPhone(body.phone || '');
    const mine = (a && ap.account_id === a.id) || (ph.length === 10 && cleanPhone(ap.client_phone) === ph);
    if (!mine) return send(res, 403, { ok: false, error: 'Solo quien reservó puede borrar esta cita de su lista.' });
    const slotMs = Date.parse(ap.date + 'T' + ap.time + ':00-06:00') + ((ap.duration_minutes || 60) * 60000);
    const finished = ap.status === 'cancelada' || ap.status === 'realizada' || slotMs <= Date.now();
    if (!finished) return send(res, 400, { ok: false, error: 'Esta cita todavía no concluye: solo puedes cancelarla.' });
    db.prepare(`UPDATE business_appointments SET hidden_by_client=1 WHERE id=?`).run(ap.id);
    return send(res, 200, { ok: true });
  }
  if (pathname === '/api/delete-owner-appointment') {
    const a = accountFromToken(body.token);
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    if (!validId(body.appointment_id)) return badId(res);
    const ap = db.prepare('SELECT * FROM business_appointments WHERE id=?').get(body.appointment_id);
    if (!ap) return send(res, 404, { ok: false, error: 'Cita no encontrada.' });
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(ap.business_id);
    if (!isBusinessOwner(a, b)) return send(res, 403, { ok: false, error: 'Solo la dueña del negocio puede borrar esta cita de su agenda.' });
    if (!apptFinished(ap)) return send(res, 400, { ok: false, error: 'Esta cita todavía no concluye: solo puedes cancelarla.' });
    db.prepare(`UPDATE business_appointments SET hidden_by_owner=1 WHERE id=?`).run(ap.id);
    return send(res, 200, { ok: true });
  }
  if (pathname === '/api/cancel-appointment') {
    const a = accountFromToken(body.token);
    if (!validId(body.appointment_id)) return badId(res);
    const ap = db.prepare('SELECT * FROM business_appointments WHERE id=?').get(body.appointment_id);
    if (!ap) return send(res, 404, { ok: false, error: 'Cita no encontrada.' });
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(ap.business_id);
    const ph = cleanPhone(body.phone || '');
    const mine = (a && ap.account_id === a.id) || (ph.length === 10 && cleanPhone(ap.client_phone) === ph);
    if (!mine && !isBusinessOwner(a, b)) return send(res, 403, { ok: false, error: 'Solo quien reservó o el negocio pueden cancelar la cita.' });
    db.prepare(`UPDATE business_appointments SET status='cancelada' WHERE id=?`).run(body.appointment_id);
    revokePromoForAppointment(ap); // v1.10.4: crédito sin usar de esta cita se revoca (puede volver a ganar)
    if (b) {
      const whenTxt = ap.date + ' a las ' + ap.time + ' hrs';
      if (isBusinessOwner(a, b) && ap.account_id && ap.account_id !== a.id)
        notifyAccount(ap.account_id, b.id, 'cita', '❌ Tu cita fue cancelada en ' + b.name, 'Tu cita del ' + whenTxt + ' en ' + b.name + ' fue cancelada por el negocio.', 'cita-cancel-' + ap.id, 'mis_citas', ap.id);
      else if (b.owner_account_id && (!a || a.id !== b.owner_account_id))
        notifyAccount(b.owner_account_id, b.id, 'cita', '❌ Cita cancelada en ' + b.name, (ap.client_name || 'El cliente') + ' canceló su cita del ' + whenTxt + '.', 'cita-cancel-' + ap.id, 'agenda', ap.id);
    }
    return send(res, 200, { ok: true });
  }
  // v1.8.3: la dueña (o el admin) confirma o rechaza una cita reservada.
  // Solo desde 'reservada': confirmar → 'confirmada', rechazar →
  // 'cancelada'. En ambos casos se avisa al cliente por push (si
  // reservó con cuenta; las citas por teléfono sin cuenta no tienen a
  // quién avisar). El push nunca rompe la respuesta.
  if (pathname === '/api/confirm-appointment') {
    const a = accountFromToken(body.token);
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    if (!validId(body.appointment_id)) return badId(res);
    const ap = db.prepare('SELECT * FROM business_appointments WHERE id=?').get(body.appointment_id);
    if (!ap) return send(res, 404, { ok: false, error: 'Cita no encontrada.' });
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(ap.business_id);
    if (!b) return send(res, 404, { ok: false, error: 'Negocio no encontrado.' });
    if (!isBusinessOwner(a, b)) return send(res, 403, { ok: false, error: 'Solo la dueña del negocio puede confirmar la cita.' });
    const action = String(body.action || '').trim();
    if (action !== 'confirmar' && action !== 'rechazar') return send(res, 400, { ok: false, error: 'Acción inválida: confirmar o rechazar.' });
    if (ap.status !== 'reservada') return send(res, 400, { ok: false, error: 'Esta cita ya no está pendiente de confirmación.' });
    const status = action === 'confirmar' ? 'confirmada' : 'cancelada';
    // v1.10.20: motivo del rechazo (picker o texto libre de la dueña).
    const reason = action === 'rechazar' ? String(body.reason || '').trim().slice(0, 300) : '';
    db.prepare(`UPDATE business_appointments SET status=?, reject_reason=? WHERE id=?`).run(status, reason || null, ap.id);
    // v1.10.4: al ACEPTAR la cita, si el negocio tiene la promo activa
    // el cliente gana su crédito de $30 (una sola vez por negocio).
    // Rechazar no otorga nada. El aviso (app + push) va en grantPromoCredit.
    const promoCredit = action === 'confirmar' ? grantPromoCredit(ap, b) : null;
    try {
      if (ap.account_id) {
        // v1.8.3 (wizard): el aviso lista TODOS los servicios de la cita.
        let svcNames = [];
        try { svcNames = apptServices(ap.id).map(s=>s.name); } catch (e) { svcNames = []; }
        if (!svcNames.length) { const svc = db.prepare('SELECT name FROM business_services WHERE id=?').get(ap.service_id); if (svc) svcNames = [svc.name]; }
        const svcLabel = svcNames.length ? svcNames.join(' + ') : 'cita';
        const when = ap.date + ' a las ' + ap.time + ' hrs';
        const bodyTxt = action === 'confirmar'
          ? 'Tu cita en ' + b.name + ' fue confirmada: ' + svcLabel + ' el ' + when
          : 'Tu cita en ' + b.name + ' no fue aceptada: ' + svcLabel + ' el ' + when
            + (reason ? '. Motivo: ' + reason : '') + '. Puedes agendar otra fecha cuando quieras.';
        notifyAccount(ap.account_id, b.id, 'cita',
          action === 'confirmar' ? '✅ Tu cita fue confirmada en ' + b.name : '❌ Tu cita no fue aceptada en ' + b.name,
          bodyTxt, 'appt-' + ap.id, 'mis_citas', ap.id);
      }
    } catch (e) { /* el push nunca rompe la respuesta */ }
    return send(res, 200, { ok: true, appointment: db.prepare('SELECT * FROM business_appointments WHERE id=?').get(ap.id), promo_credit: promoCredit, promo_granted: !!promoCredit });
  }
  // Paquete Premium de negocios: $100 al mes (30 días), por transferencia
  // con 'Ya hice la transferencia', igual que choferes. Los datos de la
  // transferencia NO están configurados: se pregunta por WhatsApp.
  if (pathname === '/api/subscribe-business') {
    const a = accountFromToken(body.token);
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    if (!validId(body.business_id)) return badId(res);
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(body.business_id);
    if (!b) return send(res, 404, { ok: false, error: 'Negocio no encontrado.' });
    if (!canManageBusiness(a, b)) return send(res, 403, { ok: false, error: 'Solo la dueña del negocio o el administrador pueden activar el Premium.' });
    // (v1.9.2) Solo el ADMINISTRADOR activa el Premium (desde Tiendas).
    // Si la dueña toca "Ya hice la transferencia", solo se registra el
    // reclamo pendiente de revisión; nada se activa solo.
    if (a.role !== 'admin') {
      const claim = recordPaymentClaim('business', null, b.id, a.id, 'premium', BIZ_PREMIUM_PRICE);
      return send(res, 200, { ok: true, pending: true, claim, price: BIZ_PREMIUM_PRICE, days: BIZ_PREMIUM_DAYS,
        message: 'Tu pago quedó registrado y está pendiente de revisión. El administrador de SanFerGo activará tu Paquete Premium cuando confirme tu transferencia.',
        business: publicBusiness(db.prepare('SELECT * FROM businesses WHERE id=?').get(b.id)) });
    }
    const base = businessIsPremium(b) ? new Date(b.premium_until) : new Date();
    base.setDate(base.getDate() + BIZ_PREMIUM_DAYS);
    db.prepare(`UPDATE businesses SET premium_until=? WHERE id=?`).run(base.toISOString(), b.id);
    resolvePaymentClaims('business', b.id);
    // v1.6.4: al activar el Premium, la publicidad app-wide aprobada se
    // coloca sola en toda la app, sin que la dueña haga nada más.
    syncBizAppWideAds(b.id);
    return send(res, 200, { ok: true, price: BIZ_PREMIUM_PRICE, days: BIZ_PREMIUM_DAYS,
      message: 'Paquete Premium activado por 30 días.',
      business: publicBusiness(db.prepare('SELECT * FROM businesses WHERE id=?').get(b.id)) });
  }
  // Estadísticas del negocio: beneficio Premium (gratis no las ve).
  if (pathname === '/api/business-stats') {
    const a = accountFromToken(body.token || q.get('token'));
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    const bid = q.get('business_id') || body.business_id;
    if (!validId(bid)) return badId(res);
    const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(bid);
    if (!b) return send(res, 404, { ok: false, error: 'Negocio no encontrado.' });
    if (!isBusinessOwner(a, b)) return send(res, 403, { ok: false, error: 'Solo la dueña del negocio puede ver las estadísticas.' });
    if (!businessIsPremium(b)) return send(res, 403, { ok: false, error: 'Las estadísticas son del paquete Premium ($100 al mes).' });
    const orders = db.prepare(`SELECT COUNT(*) c, COALESCE(SUM(total),0) t FROM business_orders WHERE business_id=?`).get(b.id);
    const appts = db.prepare(`SELECT COUNT(*) c FROM business_appointments WHERE business_id=?`).get(b.id);
    const since = new Date(); since.setDate(1); since.setHours(0, 0, 0, 0);
    const iso = since.toISOString().slice(0, 10);
    const om = db.prepare(`SELECT COUNT(*) c FROM business_orders WHERE business_id=? AND substr(created_at,1,10)>=?`).get(b.id, iso);
    const am = db.prepare(`SELECT COUNT(*) c FROM business_appointments WHERE business_id=? AND substr(created_at,1,10)>=?`).get(b.id, iso);
    return send(res, 200, { ok: true, stats: { views: b.views || 0, orders_total: orders.c, orders_amount: Math.round(orders.t * 100) / 100, appointments_total: appts.c, month_count: businessMonthCount(b.id), orders_month: om ? om.c : 0, appointments_month: am ? am.c : 0, products: businessProducts(b.id).length, services: businessServices(b.id).length } });
  }
  // ---- Listas de administrador (cuentas y pasajeros) ----
  if (pathname === '/api/admin-accounts') {
    const a = accountFromToken(q.get('token') || body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    // v1.10.5: búsqueda q + paginado opcional (sin limit, todos).
    const pg = adminPageParams(q, body, null);
    const where = pg.search ? `WHERE (name LIKE ? ESCAPE '\\' OR username LIKE ? ESCAPE '\\' OR phone LIKE ? ESCAPE '\\' OR email LIKE ? ESCAPE '\\')` : '';
    const params = pg.search ? [likePattern(pg.search), likePattern(pg.search), likePattern(pg.search), likePattern(pg.search)] : [];
    const total = db.prepare(`SELECT COUNT(*) c FROM accounts ${where}`).get(...params).c;
    const pageSql = pg.limit != null ? ' LIMIT ? OFFSET ?' : (pg.offset ? ' LIMIT -1 OFFSET ?' : '');
    const pageParams = pg.limit != null ? [pg.limit, pg.offset] : (pg.offset ? [pg.offset] : []);
    const accounts = db.prepare(`SELECT id, name, username, phone, email, email_verified, role, status,
      suspend_reason, passenger_id, driver_id, created_at FROM accounts ${where} ORDER BY id DESC${pageSql}`)
      .all(...params, ...pageParams).map(publicAccount);
    return send(res, 200, { ok: true, accounts, total });
  }
  if (pathname === '/api/admin-passengers') {
    const a = accountFromToken(q.get('token') || body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    // v1.4.30: cada pasajero trae su cuenta (para buscar por usuario,
    // ver su estado y suspender/bloquear/eliminar/reactivar).
    // v1.10.5: ligero, sin face_photo (va por
    // /api/admin/passenger-photos), con q + paginado opcional.
    const pg = adminPageParams(q, body, null);
    const where = pg.search ? `WHERE (p.name LIKE ? ESCAPE '\\' OR a.username LIKE ? ESCAPE '\\' OR p.phone LIKE ? ESCAPE '\\' OR a.phone LIKE ? ESCAPE '\\')` : '';
    const params = pg.search ? [likePattern(pg.search), likePattern(pg.search), likePattern(pg.search), likePattern(pg.search)] : [];
    const total = db.prepare(`SELECT COUNT(*) c FROM passengers p LEFT JOIN accounts a ON a.passenger_id = p.id ${where}`).get(...params).c;
    const pageSql = pg.limit != null ? ' LIMIT ? OFFSET ?' : (pg.offset ? ' LIMIT -1 OFFSET ?' : '');
    const pageParams = pg.limit != null ? [pg.limit, pg.offset] : (pg.offset ? [pg.offset] : []);
    const passengers = db.prepare(`SELECT p.id, p.name, p.phone, p.created_at, p.free_trips,
      (p.face_photo IS NOT NULL AND p.face_photo <> '') AS has_face_photo,
      a.id AS account_id, a.username AS account_username, COALESCE(a.status,'activo') AS account_status,
      a.suspend_reason AS account_suspend_reason, a.role AS account_role,
      CASE WHEN a.driver_id IS NOT NULL THEN 1 ELSE 0 END AS account_has_driver
      FROM passengers p LEFT JOIN accounts a ON a.passenger_id = p.id ${where} ORDER BY p.id DESC${pageSql}`)
      .all(...params, ...pageParams)
      .map(r => ({ ...r, face_photo: null, has_face_photo: !!r.has_face_photo }));
    return send(res, 200, { ok: true, passengers, total });
  }
  if (pathname === '/api/admin/passenger-photos') {
    const a = accountFromToken(q.get('token') || body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    const ids = parseIdsParam(q, body);
    if (!ids.length) return send(res, 200, { ok: true, passengers: [] });
    const rows = db.prepare(`SELECT id, face_photo FROM passengers WHERE id IN (${inPlaceholders(ids)})`).all(...ids);
    const byId = new Map(rows.map(r => [r.id, r]));
    return send(res, 200, { ok: true, passengers: ids.filter(id => byId.has(id)).map(id => byId.get(id)) });
  }
  // ---- Administrar pasajeros: suspender / bloquear / eliminar / reactivar (v1.4.30) ----
  // Salvaguardas (regla del usuario: sus cuentas nunca se tocan): la
  // cuenta con rol admin, la cuenta con la que entró el admin, y cualquier
  // cuenta con perfil de chofer (los choferes se gestionan en
  // Administrar choferes) no se pueden suspender, bloquear ni eliminar
  // desde aquí — así la fila del propio usuario (Josué Eduardo, que
  // también es chofer) nunca es accionable.
  function adminPassengerTarget(a, accountId) {
    if (!validId(accountId)) return { error: 'id inválido', code: 400 };
    const t = db.prepare('SELECT * FROM accounts WHERE id=?').get(accountId);
    if (!t) return { error: 'Cuenta no encontrada.', code: 404 };
    if (t.role === 'admin' || t.id === a.id) return { error: 'La cuenta del administrador no se puede suspender, bloquear ni eliminar.', code: 400 };
    if (t.driver_id) return { error: 'Esa cuenta también tiene perfil de chofer: gestiónala en Administrar choferes.', code: 400 };
    return { account: t };
  }
  if (pathname === '/api/admin/set-account-status') {
    const a = accountFromToken(body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    const st = String(body.status || '');
    if (!['activo', 'suspendido', 'bloqueado'].includes(st)) return send(res, 400, { ok: false, error: 'Estado no válido: activo, suspendido o bloqueado.' });
    const chk = adminPassengerTarget(a, body.account_id);
    if (chk.error) return send(res, chk.code, { ok: false, error: chk.error });
    // v1.4.30: al suspender se guarda el motivo (opcional, puede ir
    // vacío); al reactivar o bloquear se borra.
    const reason = String(body.suspend_reason || '').trim().slice(0, 200) || null;
    db.prepare(`UPDATE accounts SET status=?, suspend_reason=? WHERE id=?`).run(st, st === 'suspendido' ? reason : null, chk.account.id);
    return send(res, 200, { ok: true, account: publicAccount(db.prepare('SELECT * FROM accounts WHERE id=?').get(chk.account.id)) });
  }
  if (pathname === '/api/admin/delete-account') {
    const a = accountFromToken(body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    const chk = adminPassengerTarget(a, body.account_id);
    if (chk.error) return send(res, chk.code, { ok: false, error: chk.error });
    const t = chk.account;
    // La cuenta se borra por completo: al entrar de nuevo tendrá que
    // registrarse desde cero (cuenta y pasajero nuevos).
    db.prepare('DELETE FROM sessions WHERE account_id=?').run(t.id);
    db.prepare('DELETE FROM promo_credits WHERE account_id=?').run(t.id); // v1.10.4
    if (t.passenger_id) db.prepare('DELETE FROM passengers WHERE id=?').run(t.passenger_id);
    db.prepare('DELETE FROM accounts WHERE id=?').run(t.id);
    return send(res, 200, { ok: true });
  }

  // ---- Panel de administrador (solo entrando con la cuenta admin) ----
  if (pathname === '/api/admin-drivers') {
    const a = accountFromToken(body.token || q.get('token'));
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    expireStaleDriverPresence(); // v1.10.10: 🟢/⚪ efectivo en Administrar choferes
    // v1.10.5: ligero (fotos por /api/admin/driver-photos), stats y
    // reclamos en lote, q + paginado opcional (sin limit, todos).
    const pg = adminPageParams(q, body, null);
    const where = pg.search ? `WHERE (name LIKE ? ESCAPE '\\' OR phone LIKE ? ESCAPE '\\' OR unit LIKE ? ESCAPE '\\')` : '';
    const params = pg.search ? [likePattern(pg.search), likePattern(pg.search), likePattern(pg.search)] : [];
    const total = db.prepare(`SELECT COUNT(*) c FROM drivers ${where}`).get(...params).c;
    const pageSql = pg.limit != null ? ' LIMIT ? OFFSET ?' : (pg.offset ? ' LIMIT -1 OFFSET ?' : '');
    const pageParams = pg.limit != null ? [pg.limit, pg.offset] : (pg.offset ? [pg.offset] : []);
    const rows = db.prepare(`SELECT ${ADMIN_DRIVER_COLS} FROM drivers ${where} ORDER BY id DESC${pageSql}`)
      .all(...params, ...pageParams);
    const ids = rows.map(d => d.id);
    const stats = driverStatsMap(ids);
    const claims = pendingClaimsMap('driver', ids);
    const drivers = rows.map(d => ({ ...publicDriverLight(d, stats.get(d.id)), payment_claim: claims.get(d.id) || null }));
    return send(res, 200, { ok: true, drivers, total });
  }
  if (pathname === '/api/admin/driver-photos') {
    const a = accountFromToken(q.get('token') || body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    const ids = parseIdsParam(q, body);
    if (!ids.length) return send(res, 200, { ok: true, drivers: [] });
    const rows = db.prepare(`SELECT id, selfie, vehicle_photo FROM drivers WHERE id IN (${inPlaceholders(ids)})`).all(...ids);
    const byId = new Map(rows.map(r => [r.id, r]));
    return send(res, 200, { ok: true, drivers: ids.filter(id => byId.has(id)).map(id => byId.get(id)) });
  }
  // (v1.9.2) Reclamos de pago pendientes para el panel del admin:
  // quién dice que ya transfirió (chofer o negocio), plan y cuándo.
  if (pathname === '/api/admin/payment-claims') {
    const a = accountFromToken(body.token || q.get('token'));
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    const claims = db.prepare(`SELECT c.*, d.name AS driver_name, d.phone AS driver_phone, b.name AS business_name
      FROM payment_claims c LEFT JOIN drivers d ON d.id=c.driver_id LEFT JOIN businesses b ON b.id=c.business_id
      WHERE c.status='pendiente' ORDER BY c.id DESC`).all();
    return send(res, 200, { ok: true, claims });
  }
  if (pathname === '/api/block-driver') {
    const a = accountFromToken(body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    const { driver_id, reason } = body;
    if (!validId(driver_id)) return badId(res);
    if (!reason || String(reason).trim().length < 3 || String(reason).trim().length > 300) return send(res, 400, { ok: false, error: 'Escribe el motivo del bloqueo (infracción, delito…), entre 3 y 300 caracteres.' });
    const d = db.prepare('SELECT * FROM drivers WHERE id=?').get(driver_id);
    if (!d) return send(res, 404, { ok: false, error: 'Conductor no encontrado.' });
    db.prepare(`UPDATE drivers SET is_blocked=1, block_reason=?, blocked_at=datetime('now'), online=0 WHERE id=?`).run(String(reason).trim(), driver_id);
    return send(res, 200, { ok: true, driver: publicDriver(db.prepare('SELECT * FROM drivers WHERE id=?').get(driver_id)) });
  }
  if (pathname === '/api/unblock-driver') {
    const a = accountFromToken(body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    if (!validId(body.driver_id)) return badId(res);
    const d = db.prepare('SELECT * FROM drivers WHERE id=?').get(body.driver_id);
    if (!d) return send(res, 404, { ok: false, error: 'Conductor no encontrado.' });
    db.prepare(`UPDATE drivers SET is_blocked=0, block_reason=NULL, blocked_at=NULL WHERE id=?`).run(body.driver_id);
    return send(res, 200, { ok: true, driver: publicDriver(db.prepare('SELECT * FROM drivers WHERE id=?').get(body.driver_id)) });
  }
  // ---- Aprobación de choferes nuevos (v1.3.5, solo admin) ----
  // Un chofer nuevo nace PENDIENTE; hasta que el admin lo aprueba no puede
  // ir en línea ni responder. Los choferes ya activos quedan aprobados
  // (la migración al arrancar pone 'aprobado' a los que no tenían estado).
  if (pathname === '/api/admin-driver-requests') {
    const a = accountFromToken(body.token || q.get('token'));
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    // v1.10.5: ligero (fotos por /api/admin/driver-photos), stats en lote.
    const rows = db.prepare(`SELECT ${ADMIN_DRIVER_COLS} FROM drivers WHERE status='pendiente' ORDER BY id ASC`).all();
    const stats = driverStatsMap(rows.map(d => d.id));
    const drivers = rows.map(d => publicDriverLight(d, stats.get(d.id)));
    return send(res, 200, { ok: true, drivers, total: drivers.length });
  }
  if (pathname === '/api/approve-driver') {
    const a = accountFromToken(body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    if (!validId(body.driver_id)) return badId(res);
    const d = db.prepare('SELECT * FROM drivers WHERE id=?').get(body.driver_id);
    if (!d) return send(res, 404, { ok: false, error: 'Conductor no encontrado.' });
    if (d.status === 'aprobado') return send(res, 200, { ok: true, driver: publicDriver(d), already: true });
    db.prepare(`UPDATE drivers SET status='aprobado' WHERE id=?`).run(body.driver_id);
    // Defensa: si hubiera otra fila pendiente con el mismo teléfono (registro
    // duplicado con el número escrito distinto), también queda aprobada: es
    // la misma persona y si no, su perfil seguiría diciendo "pendiente".
    db.prepare(`UPDATE drivers SET status='aprobado' WHERE phone=? AND status='pendiente'`).run(d.phone);
    return send(res, 200, { ok: true, driver: publicDriver(db.prepare('SELECT * FROM drivers WHERE id=?').get(body.driver_id)) });
  }
  if (pathname === '/api/reject-driver') {
    const a = accountFromToken(body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    if (!validId(body.driver_id)) return badId(res);
    const d = db.prepare('SELECT * FROM drivers WHERE id=?').get(body.driver_id);
    if (!d) return send(res, 404, { ok: false, error: 'Conductor no encontrado.' });
    if (d.status === 'aprobado') return send(res, 400, { ok: false, error: 'Ese conductor ya está aprobado; para sacarlo usa el bloqueo con motivo.' });
    // v1.5.0: el rechazo YA NO BORRA la fila: queda 'rechazado' con el
    // motivo guardado, el chofer lo ve en su panel y puede corregirlo y
    // volver a mandar su solicitud (que vuelve a 'pendiente').
    const reason = String(body.reason || '').trim();
    if (!reason) return send(res, 400, { ok: false, error: 'Escribe qué le hace falta para avisarle al chofer.' });
    db.prepare(`UPDATE drivers SET status='rechazado', reject_reason=? WHERE id=?`).run(reason, body.driver_id);
    // Defensa (igual que al aprobar): otra fila pendiente con el mismo
    // teléfono es la misma persona; también queda rechazada con el motivo.
    db.prepare(`UPDATE drivers SET status='rechazado', reject_reason=? WHERE phone=? AND status='pendiente'`).run(reason, d.phone);
    return send(res, 200, { ok: true, driver: publicDriver(db.prepare('SELECT * FROM drivers WHERE id=?').get(body.driver_id)) });
  }
  if (pathname === '/api/delete-driver') {
    const a = accountFromToken(body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    if (!validId(body.driver_id)) return badId(res);
    const d = db.prepare('SELECT * FROM drivers WHERE id=?').get(body.driver_id);
    if (!d) return send(res, 404, { ok: false, error: 'Conductor no encontrado.' });
    db.prepare(`DELETE FROM drivers WHERE id=?`).run(body.driver_id);
    db.prepare(`UPDATE accounts SET driver_id=NULL WHERE driver_id=?`).run(body.driver_id);
    return send(res, 200, { ok: true });
  }
  // Resumen del panel: conteos de solicitudes nuevas (el cliente lo revisa
  // cada 5 segundos y muestra el aviso ámbar 'Tienes N solicitudes nuevas').
  // v1.4.26: también devuelve new_users, las cuentas de pasajero creadas
  // DESPUÉS del marcador 'users_seen_at'. La primera vez no hay marcador:
  // se crea con la hora actual y new_users es 0, así los usuarios que ya
  // existían no cuentan como nuevos; solo cuentan los que se registren
  // de ahí en adelante. created_at y el marcador usan el mismo formato
  // UTC 'YYYY-MM-DD HH:MM:SS' de datetime('now'), así que la comparación
  // de texto es cronológica. (Un registro en el mismo segundo que el
  // marcador no cuenta: ventana de 1 s, despreciable.)
  if (pathname === '/api/admin-overview') {
    const a = accountFromToken(body.token || q.get('token'));
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    const pd = db.prepare(`SELECT COUNT(*) c FROM drivers WHERE status='pendiente'`).get();
    const pb = db.prepare(`SELECT COUNT(*) c FROM businesses WHERE status='pendiente'`).get();
    const pendingDrivers = pd ? pd.c : 0, pendingBusinesses = pb ? pb.c : 0;
    let newUsers = 0;
    const seen = db.prepare(`SELECT value FROM admin_state WHERE key='users_seen_at'`).get();
    if (!seen) {
      db.prepare(`INSERT INTO admin_state (key, value) VALUES ('users_seen_at', datetime('now'))`).run();
    } else {
      const nu = db.prepare(`SELECT COUNT(*) c FROM accounts WHERE role='user' AND created_at > ?`).get(seen.value);
      newUsers = nu ? nu.c : 0;
    }
    return send(res, 200, { ok: true, pending_drivers: pendingDrivers, pending_businesses: pendingBusinesses, pending_total: pendingDrivers + pendingBusinesses, new_users: newUsers });
  }
  // Marcar los usuarios nuevos como vistos (v1.4.26): el cliente lo llama
  // al abrir 'Administrar pasajeros'; el aviso y el badge se limpian
  // hasta que se registre otra cuenta.
  if (pathname === '/api/admin/mark-users-seen') {
    const a = accountFromToken(body.token || q.get('token'));
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    db.prepare(`INSERT OR REPLACE INTO admin_state (key, value) VALUES ('users_seen_at', datetime('now'))`).run();
    return send(res, 200, { ok: true });
  }
  // Respaldo de la base de datos (v1.4.19, solo admin): descarga una copia
  // completa del SQLite vivo como archivo adjunto. La autenticación es la
  // misma de todo el panel: token de sesión (?token= o body.token) y rol
  // 'admin'; sin él se rechaza con 403 y NO sale ningún byte de la base.
  // La base vive en modo WAL: antes de servir el archivo se hace un
  // checkpoint TRUNCATE para que sanfergo.db tenga todos los datos
  // confirmados; las escrituras que lleguen mientras se descarga van al
  // WAL y no tocan el archivo, así que lo servido es una foto consistente.
  if (pathname === '/api/admin/backup') {
    const a = accountFromToken(q.get('token') || body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    const dbFile = path.join(DATA_DIR, 'sanfergo.db');
    try {
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
      const size = fs.statSync(dbFile).size;
      const fname = 'sanfergo-' + todayStr() + '.db';
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="' + fname + '"', 'Content-Length': size });
      fs.createReadStream(dbFile).pipe(res);
      return;
    } catch (e) {
      return send(res, 500, { ok: false, error: 'No se pudo crear el respaldo.' });
    }
  }

  // Desenlazar un perfil de una cuenta (v1.4.21, solo admin): repara los
  // enlaces malos que creó el selector "Elige tu perfil" (un chofer o un
  // pasajero adoptado por otra cuenta). Solo borra el enlace de la cuenta;
  // el perfil (chofer o pasajero) sigue existiendo.
  if (pathname === '/api/admin/unlink-profile') {
    const a = accountFromToken(q.get('token') || body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    const { account_id, kind } = body;
    if (kind !== 'driver' && kind !== 'passenger') return send(res, 400, { ok: false, error: 'Tipo no válido.' });
    if (!validId(account_id)) return badId(res);
    const target = db.prepare('SELECT * FROM accounts WHERE id=?').get(account_id);
    if (!target) return send(res, 404, { ok: false, error: 'Cuenta no encontrada.' });
    if (kind === 'driver') db.prepare('UPDATE accounts SET driver_id=NULL WHERE id=?').run(target.id);
    else db.prepare('UPDATE accounts SET passenger_id=NULL WHERE id=?').run(target.id);
    return send(res, 200, { ok: true, account: publicAccount(db.prepare('SELECT * FROM accounts WHERE id=?').get(target.id)) });
  }

  // Enlazar un perfil a una cuenta (v1.4.23, solo admin): herramienta de
  // reparación del admin para los enlaces malos que creó el selector
  // "Elige tu perfil" (v1.4.21) — /api/admin/unlink-profile solo los
  // quita; este los vuelve a poner bien. Solo escribe el enlace de la
  // cuenta; el perfil (chofer o pasajero) sigue existiendo. Con las
  // mismas reglas de /api/link-profiles: el perfil no puede ser de otra
  // cuenta y, si cuenta y perfil tienen teléfono, deben coincidir.
  if (pathname === '/api/admin/link-profile') {
    const a = accountFromToken(q.get('token') || body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    const { account_id, kind, profile_id } = body;
    if (kind !== 'driver' && kind !== 'passenger') return send(res, 400, { ok: false, error: 'Tipo no válido.' });
    if (!validId(account_id) || !validId(profile_id)) return badId(res);
    const target = db.prepare('SELECT * FROM accounts WHERE id=?').get(account_id);
    if (!target) return send(res, 404, { ok: false, error: 'Cuenta no encontrada.' });
    if (kind === 'driver') {
      const d = db.prepare('SELECT * FROM drivers WHERE id=?').get(profile_id);
      if (!d) return send(res, 404, { ok: false, error: 'Conductor no encontrado.' });
      const otherD = db.prepare('SELECT id FROM accounts WHERE driver_id=? AND id<>?').get(profile_id, target.id);
      if (otherD) return send(res, 400, { ok: false, error: 'Ese perfil de chofer ya está enlazado a otra cuenta.' });
      if (target.phone && cleanPhone(d.phone) && cleanPhone(d.phone) !== target.phone) return send(res, 400, { ok: false, error: 'Ese perfil de chofer tiene otro número.' });
      db.prepare('UPDATE accounts SET driver_id=? WHERE id=?').run(profile_id, target.id);
    } else {
      const p = db.prepare('SELECT * FROM passengers WHERE id=?').get(profile_id);
      if (!p) return send(res, 404, { ok: false, error: 'Pasajero no encontrado.' });
      const otherP = db.prepare('SELECT id FROM accounts WHERE passenger_id=? AND id<>?').get(profile_id, target.id);
      if (otherP) return send(res, 400, { ok: false, error: 'Ese perfil de pasajero ya está enlazado a otra cuenta.' });
      if (target.phone && cleanPhone(p.phone) && cleanPhone(p.phone) !== target.phone) return send(res, 400, { ok: false, error: 'Ese perfil de pasajero tiene otro número.' });
      db.prepare('UPDATE accounts SET passenger_id=? WHERE id=?').run(profile_id, target.id);
    }
    return send(res, 200, { ok: true, account: publicAccount(db.prepare('SELECT * FROM accounts WHERE id=?').get(target.id)) });
  }

  // Cambiar las credenciales del administrador (v1.4.25): el admin
  // cambia su propio usuario y/o su contraseña desde el panel. La
  // contraseña actual se verifica con el hash guardado; el usuario
  // nuevo no puede ser el de otra cuenta; la sesión no depende de la
  // contraseña, así que el cambio no cierra la sesión.
  if (pathname === '/api/admin/change-credentials') {
    const a = accountFromToken(q.get('token') || body.token);
    if (!a || a.role !== 'admin') return send(res, 403, { ok: false, error: 'Solo el administrador de SanFerGo puede hacer esto.' });
    const { current_password, new_username, new_password } = body;
    if (!verifyPassword(String(current_password || ''), a.password_salt, a.password_hash)) return send(res, 400, { ok: false, error: 'Contraseña actual incorrecta.' });
    const un = new_username != null && String(new_username).trim() !== '' ? cleanUsername(new_username) : null;
    const pw = new_password != null && String(new_password) !== '' ? String(new_password) : null;
    if (!un && !pw) return send(res, 400, { ok: false, error: 'Escribe un usuario nuevo o una contraseña nueva.' });
    if (un && !/^[a-z0-9_]{3,20}$/.test(un)) return send(res, 400, { ok: false, error: 'El nombre de usuario debe tener de 3 a 20 letras, números o guion bajo.' });
    if (un && db.prepare('SELECT id FROM accounts WHERE LOWER(username)=? AND id<>?').get(un, a.id)) return send(res, 400, { ok: false, error: 'Ese nombre de usuario ya está en uso. Elige otro.' });
    if (pw && pw.length < 6) return send(res, 400, { ok: false, error: 'La contraseña debe tener al menos 6 caracteres.' });
    if (un) db.prepare('UPDATE accounts SET username=? WHERE id=?').run(un, a.id);
    if (pw) { const h = hashPassword(pw); db.prepare('UPDATE accounts SET password_salt=?, password_hash=? WHERE id=?').run(h.salt, h.hash, a.id); }
    const updated = db.prepare('SELECT * FROM accounts WHERE id=?').get(a.id);
    return send(res, 200, { ok: true, username: updated.username });
  }

  if (pathname === '/api/create-request') {
    const { passenger_id, passenger_name, passenger_phone, kind, origin_zone, origin_detail, origin_lat, origin_lng,
      dest_zone, dest_detail, dest_lat, dest_lng, distance_km, eta_minutes, price, payment_method, description,
      recipient_phone, recipient_name, order_payment, order_amount, items, stops, extra_stops, vehicle, passenger_count } = body;
    if (kind !== 'viaje' && kind !== 'mandado') return send(res, 400, { ok: false, error: 'Tipo no válido.' });
    if (!dest_zone && !dest_detail) return send(res, 400, { ok: false, error: 'Falta el destino.' });
    // No se publica sin número de teléfono del pasajero: el conductor
    // necesita poder marcarle. Si no hay perfil, vienen nombre + teléfono.
    if (passenger_id != null && !validId(passenger_id)) return badId(res);
    const p = passenger_id ? db.prepare('SELECT * FROM passengers WHERE id=?').get(passenger_id) : null;
    const pName = p ? p.name : (passenger_name || '').trim();
    const pPhone = p ? p.phone : (passenger_phone || '').trim();
    if (!pPhone) return send(res, 400, { ok: false, error: 'Falta tu número de teléfono: el conductor necesita poder marcarte. Regístrate como pasajero o escribe tu teléfono.' });
    // v1.4.71: la foto de cara (selfie) es obligatoria para publicar: el
    // conductor reconoce al pasajero por ella. Sin perfil, o con perfil
    // sin foto, no se publica ni el viaje ni el mandado (mismo 400 que
    // sin teléfono). El registro de la cuenta no se toca: el pasajero
    // automático nace sin foto y se completa en el formulario.
    if (!p || !p.face_photo) return send(res, 400, { ok: false, error: 'Falta tu foto de cara (selfie): súbela en tu perfil de pasajero para poder pedir viajes y mandados.' });
    // v1.4.79: "Quiero un mandado" sin ubicación exacta — la parada es
    // solo el texto que escribió el pasajero: la etiqueta es obligatoria,
    // las coordenadas ya no (el cliente las aproxima con el registro de
    // lugares o usa el punto de entrega para estimar el precio).
    if (kind === 'mandado' && body.type !== 'enviar' && !String(origin_zone || '').trim()) return send(res, 400, { ok: false, error: 'Escribe dónde se compra: la tienda o el lugar.' });
    // v1.4.79: candado de Mandados (espejo de Negocios v1.4.64): con el
    // candado puesto, solo el dueño y el admin publican mandados nuevos
    // (Quiero y Enviar). La cuenta se resuelve por el token de la sesión
    // o por el pasajero que publica. Los viajes no pasan por aquí.
    if (kind === 'mandado' && mandadosLocked()) {
      const a = accountFromToken(body.token) || (passenger_id ? db.prepare('SELECT * FROM accounts WHERE passenger_id=?').get(passenger_id) : null);
      if (!mandadosExempt(a)) return send(res, 403, mandadosLockError());
    }
    const km = distance_km ?? (origin_lat != null && dest_lat != null ? haversineKm(origin_lat, origin_lng, dest_lat, dest_lng) : 1);
    // Vehículo elegido para el mandado (el cliente lo manda en "Quiero un
    // mandado": mototaxi predeterminado, moto como opción). En viajes
    // siempre es mototaxi; si no viene, no se restringe.
    const reqVehicle = (vehicle === 'moto' || vehicle === 'mototaxi') ? vehicle : null;
    // Cuántas personas van en el viaje (v1.4.48, solo viajes): 1/2/3.
    // El mínimo sube con las personas (1=$20, 2=$25, 3=$30).
    const pax = kind === 'viaje' ? Math.min(3, Math.max(1, Number(passenger_count) || 1)) : 1;
    // Precio sugerido de mandado: tarifa + $10 por parada extra (solo en
    // la rama sugerida; si el pasajero pone su precio, se respeta tal cual).
    // v1.4.78: el mandado sugiere mínimo $20 (la tarifa sola daba $20).
    const stopsFee = kind === 'mandado' ? MANDADO_EXTRA_STOP * (extra_stops || 0) : 0;
    const finalPrice = price ?? (kind === 'viaje' ? roundUp5For(fareFor(km), pax) : Math.max(MIN_MANDADO, suggestedPrice(km)) + stopsFee);
    if (price != null) {
      if (kind === 'viaje' && finalPrice > maxTripPrice(km, pax)) return send(res, 400, { ok: false, error: `El precio máximo para este viaje es $${maxTripPrice(km, pax)}.` });
      if (kind === 'viaje' && !validNegotiatedPriceFor(finalPrice, pax)) return send(res, 400, { ok: false, error: finalPrice < minForPax(pax) ? `El mínimo para ${pax} ${pax === 1 ? 'persona' : 'personas'} es $${minForPax(pax)}.` : GRID_ERROR });
      if (kind === 'mandado' && !validNegotiatedPriceMandado(finalPrice)) return send(res, 400, { ok: false, error: finalPrice < MIN_MANDADO ? 'El mínimo para un mandado es $20.' : GRID_ERROR });
    }
    // Sin mínimo de distancia: solo hay mínimo de precio ($20). Un viaje
    // corto a $20 se puede publicar.
    if (km > 30) return send(res, 400, { ok: false, error: 'Distancia fuera de rango para SanFerGo.' });
    // Forma de pago OBLIGATORIA al publicar (v1.3.0): es la final del
    // servicio y ya no se vuelve a pedir al confirmar.
    if (payment_method !== 'efectivo' && payment_method !== 'transferencia') return send(res, 400, { ok: false, error: 'Elige la forma de pago: efectivo o transferencia.' });
    // Enviar un mandado (v1.4.34): quien recibe (nombre + WhatsApp de 10
    // dígitos) y cómo se paga el pedido son obligatorios; si se va a pagar,
    // la cantidad que el chofer lleva también lo es.
    if (body.type === 'enviar') {
      if (!String(recipient_name || '').trim()) return send(res, 400, { ok: false, error: 'Escribe el nombre de quién recibe el mandado.' });
      if (!recipient_phone || String(recipient_phone).replace(/\D/g, '').length !== 10) return send(res, 400, { ok: false, error: 'Escribe el WhatsApp completo de quien recibe: 10 dígitos.' });
      if (order_payment !== 'pagado' && order_payment !== 'por_pagar') return send(res, 400, { ok: false, error: 'Elige cómo se paga el pedido: ya pagado o se pagará.' });
      if (order_payment === 'por_pagar' && !(Number(order_amount) > 0)) return send(res, 400, { ok: false, error: 'Escribe la cantidad que el chofer necesita llevar para recoger el mandado.' });
    }
    // v1.4.78: "Quiero un mandado" — el chofer lleva dinero para comprar:
    // si se va a pagar, la cantidad mínima es $50 (el cliente la pone en
    // pasos de $50 desde $150). No toca Enviar: ahí sigue el mínimo >$0.
    if (kind === 'mandado' && body.type !== 'enviar' && order_payment === 'por_pagar' && !(Number(order_amount) >= 50)) return send(res, 400, { ok: false, error: 'La cantidad que lleva el chofer para comprar es mínimo $50.' });
    // v1.4.67: VIAJE GRATIS por recomendación — solo viajes (no
    // mandados), solo si el pasajero tiene viajes gratis sin gastar (los
    // que están buscando o en curso ya cuentan como apartados: el viaje
    // gratis se gasta solo al terminarlo, así que no se pueden publicar
    // dos con un solo saldo) y solo si existe el chofer del dueño, que
    // es el único que los hace.
    const useFree = body.is_free_trip === 1 || body.is_free_trip === true || body.is_free_trip === '1';
    const usePromo = body.use_promo_credit === true || body.use_promo_credit === 1 || body.use_promo_credit === '1' || body.promo_credit_id != null;
    if (useFree && usePromo) return send(res, 400, { ok: false, error: 'No puedes juntar el viaje gratis por recomendación con la promoción de tu cita: usa solo una.' }); // v1.10.4: no se juntan (antes de validar saldo, para que el error sea claro)
    if (useFree) {
      if (kind !== 'viaje') return send(res, 400, { ok: false, error: 'Los viajes gratis son solo para viajes, no para mandados.' });
      if (!ownerDriverId()) return send(res, 400, { ok: false, error: 'Los viajes gratis no están disponibles por ahora.' });
      if (!p) return send(res, 400, { ok: false, error: 'Necesitas tu perfil de pasajero para usar un viaje gratis.' });
      const inFlight = db.prepare(`SELECT COUNT(*) c FROM requests WHERE passenger_id=? AND COALESCE(is_free_trip,0)=1 AND status IN ('buscando','aceptado')`).get(p.id).c;
      if ((p.free_trips || 0) - inFlight <= 0) return send(res, 400, { ok: false, error: 'No tienes viajes gratis disponibles.' });
    }
    // v1.10.4: PROMOCIÓN CITA $30 — el cliente aparta su crédito al
    // publicar (viaje o mandado). No se junta con el viaje gratis por
    // recomendación. El descuento es min($30, precio) y el cliente
    // paga la diferencia; el sobrante NO se guarda. El apartado es
    // transaccional (available → reserved): el mismo crédito no se
    // puede gastar dos veces.
    let promoCredit = null, promoDiscount = null, clientPays = null;
    if (usePromo) {
      const promoAccount = accountFromToken(body.token) || (passenger_id ? db.prepare('SELECT * FROM accounts WHERE passenger_id=?').get(passenger_id) : null);
      if (body.promo_credit_id != null) {
        if (!validId(body.promo_credit_id)) return badId(res);
        promoCredit = db.prepare('SELECT * FROM promo_credits WHERE id=?').get(body.promo_credit_id);
        const owns = promoCredit && ((promoAccount && promoCredit.account_id === promoAccount.id)
          || (passenger_id && promoCredit.passenger_id && Number(promoCredit.passenger_id) === Number(passenger_id)));
        if (!promoCredit || !owns) return send(res, 400, { ok: false, error: 'Ese crédito de promoción no es tuyo.' });
        if (promoCredit.status !== 'available') return send(res, 400, { ok: false, error: 'Ese crédito de promoción ya no está disponible.' });
      } else {
        if (!promoAccount) return send(res, 400, { ok: false, error: 'Inicia sesión para usar tu promoción de la cita.' });
        promoCredit = db.prepare(`SELECT * FROM promo_credits WHERE account_id=? AND status='available' ORDER BY created_at ASC, id ASC LIMIT 1`).get(promoAccount.id);
        if (!promoCredit) return send(res, 400, { ok: false, error: 'No tienes un crédito de promoción disponible.' });
      }
      promoDiscount = promoDiscountFor(finalPrice, promoCredit.amount);
      clientPays = Math.max(0, finalPrice - promoDiscount);
    }
    const itemsJson = items ? JSON.stringify(items) : null;
    const stopsJson = stops ? JSON.stringify(stops) : null;
    let r;
    try {
      if (promoCredit) db.exec('BEGIN IMMEDIATE');
      r = db.prepare(`INSERT INTO requests (kind, passenger_id, passenger_name, passenger_phone, passenger_photo,
      origin_zone, origin_detail, origin_lat, origin_lng, dest_zone, dest_detail, dest_lat, dest_lng,
      distance_km, eta_minutes, price, payment_method, passenger_count, description, recipient_phone, recipient_name, order_payment, order_amount, items_json, stops_json, extra_stops,
      vehicle, is_free_trip, promo_credit_id, promo_discount, client_pays, status, trip_stage)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'buscando', 'confirmado')`).run(
      kind, passenger_id || null, pName || null, pPhone, p ? p.face_photo : null,
      origin_zone || null, origin_detail || null, origin_lat ?? null, origin_lng ?? null,
      dest_zone || null, dest_detail || null, dest_lat ?? null, dest_lng ?? null,
      Math.round(km * 10) / 10, eta_minutes ?? Math.max(3, Math.round(km * 3.5)), finalPrice,
      payment_method, pax, description || '',
      recipient_phone ? String(recipient_phone).trim() : null,
      recipient_name ? String(recipient_name).trim() : null,
      order_payment === 'pagado' || order_payment === 'por_pagar' ? order_payment : null,
      order_payment === 'por_pagar' ? Number(order_amount) || 0 : 0,
      itemsJson, stopsJson, extra_stops || 0, reqVehicle, useFree ? 1 : 0,
      promoCredit ? promoCredit.id : null, promoDiscount, clientPays);
      if (promoCredit) {
        const upd = db.prepare(`UPDATE promo_credits SET status='reserved', request_id=? WHERE id=? AND status='available'`).run(r.lastInsertRowid, promoCredit.id);
        if (!upd.changes) { db.exec('ROLLBACK'); return send(res, 400, { ok: false, error: 'Ese crédito de promoción ya no está disponible.' }); }
        db.exec('COMMIT');
      }
    } catch (e) {
      if (promoCredit) { try { db.exec('ROLLBACK'); } catch (_) {} }
      throw e;
    }
    const newReq = db.prepare('SELECT * FROM requests WHERE id=?').get(r.lastInsertRowid);
    notifyDriversNewRequest(newReq, kind === 'viaje' ? '🛺 Nuevo viaje' : '📦 Nuevo mandado'); // v1.10.37
    return send(res, 200, { ok: true, request: decorateRequest(newReq) });
  }
  // v1.10.46 (usuario): Volver a solicitar tras auto-cancelacion por
  // tiempo (15 min sin chofer). Clona la solicitud vencida del propio
  // pasajero con los mismos datos/precio/puntos, sin rellenar nada.
  if (pathname === '/api/re-request') {
    if (!validId(body.request_id)) return badId(res);
    const old = db.prepare('SELECT * FROM requests WHERE id=?').get(body.request_id);
    if (!old) return send(res, 404, { ok: false, error: 'No se encontró la solicitud.' });
    const acc = accountFromToken(body.token);
    const owns = (acc && acc.passenger_id && Number(acc.passenger_id) === Number(old.passenger_id))
      || (body.passenger_id != null && Number(body.passenger_id) === Number(old.passenger_id));
    if (!owns) return send(res, 403, { ok: false, error: 'Esa solicitud no es tuya.' });
    if (old.status !== 'cancelado' || old.cancel_reason !== 'sin_chofer' || old.business_order_id)
      return send(res, 400, { ok: false, error: 'Solo se puede volver a solicitar cuando se canceló por tiempo sin chofer.' });
    const active = db.prepare(`SELECT id FROM requests WHERE passenger_id=? AND status IN ('buscando','aceptado') LIMIT 1`).get(old.passenger_id);
    if (active) return send(res, 400, { ok: false, error: 'Ya tienes una solicitud en curso.' });
    if (old.kind === 'mandado' && mandadosLocked() && !mandadosExempt(acc || db.prepare('SELECT * FROM accounts WHERE passenger_id=?').get(old.passenger_id)))
      return send(res, 403, mandadosLockError());
    const p = db.prepare('SELECT * FROM passengers WHERE id=?').get(old.passenger_id);
    if (!p || !p.face_photo) return send(res, 400, { ok: false, error: 'Falta tu foto de cara (selfie): súbela en tu perfil de pasajero para poder pedir viajes y mandados.' });
    // Credito de promo: al vencer se libero; si sigue disponible se
    // vuelve a apartar igual que en la solicitud original.
    let promoCredit = null, promoDiscount = null, clientPays = null;
    if (old.promo_credit_id) {
      const pc = db.prepare('SELECT * FROM promo_credits WHERE id=?').get(old.promo_credit_id);
      if (pc && pc.status === 'available') { promoCredit = pc; promoDiscount = promoDiscountFor(old.price, pc.amount); clientPays = Math.max(0, old.price - promoDiscount); }
    }
    let useFree = 0;
    if (old.is_free_trip && old.kind === 'viaje' && ownerDriverId()) {
      const inFlight = db.prepare(`SELECT COUNT(*) c FROM requests WHERE passenger_id=? AND COALESCE(is_free_trip,0)=1 AND status IN ('buscando','aceptado')`).get(p.id).c;
      if ((p.free_trips || 0) - inFlight > 0) useFree = 1;
    }
    let r;
    try {
      if (promoCredit) db.exec('BEGIN IMMEDIATE');
      r = db.prepare(`INSERT INTO requests (kind, passenger_id, passenger_name, passenger_phone, passenger_photo,
      origin_zone, origin_detail, origin_lat, origin_lng, dest_zone, dest_detail, dest_lat, dest_lng,
      distance_km, eta_minutes, price, payment_method, passenger_count, description, recipient_phone, recipient_name, order_payment, order_amount, items_json, stops_json, extra_stops,
      vehicle, is_free_trip, promo_credit_id, promo_discount, client_pays, status, trip_stage)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'buscando', 'confirmado')`).run(
      old.kind, old.passenger_id, p.name || old.passenger_name, p.phone || old.passenger_phone, p.face_photo,
      old.origin_zone, old.origin_detail, old.origin_lat, old.origin_lng, old.dest_zone, old.dest_detail, old.dest_lat, old.dest_lng,
      old.distance_km, old.eta_minutes, old.price, old.payment_method, old.passenger_count || 1, old.description || '',
      old.recipient_phone, old.recipient_name, old.order_payment, old.order_amount || 0,
      old.items_json, old.stops_json, old.extra_stops || 0, old.vehicle, useFree,
      promoCredit ? promoCredit.id : null, promoDiscount, clientPays);
      if (promoCredit) {
        const upd = db.prepare(`UPDATE promo_credits SET status='reserved', request_id=? WHERE id=? AND status='available'`).run(r.lastInsertRowid, promoCredit.id);
        if (!upd.changes) { db.exec('ROLLBACK'); return send(res, 400, { ok: false, error: 'Ese crédito de promoción ya no está disponible.' }); }
        db.exec('COMMIT');
      }
    } catch (e) { if (promoCredit) { try { db.exec('ROLLBACK'); } catch (_) {} } throw e; }
    const newReq = db.prepare('SELECT * FROM requests WHERE id=?').get(r.lastInsertRowid);
    notifyDriversNewRequest(newReq, old.kind === 'viaje' ? '🛺 Nuevo viaje' : '📦 Nuevo mandado');
    return send(res, 200, { ok: true, request: decorateRequest(newReq), re_requested_from: old.id });
  }
  if (pathname === '/api/requests') {
    expireStaleRequests(); // v1.10.8: barrido en lecturas relevantes
    let rows;
    // Los filtros por id son opcionales, pero si vienen con un valor que
    // no es un id válido (vacío, texto, objeto) es 400, no una lista
    // entera ni un crash de SQLite.
    for (const k of ['id', 'passenger_id', 'driver_id', 'dismissed_for']) { const v = q.get(k); if (v !== null && !validId(v)) return badId(res); }
    if (q.get('id')) { const one = db.prepare('SELECT * FROM requests WHERE id=?').get(q.get('id')); rows = one ? [one] : []; }
    else if (q.get('passenger_id')) rows = db.prepare('SELECT * FROM requests WHERE passenger_id=? ORDER BY id DESC LIMIT 50').all(q.get('passenger_id'));
    else if (q.get('driver_id')) rows = db.prepare('SELECT * FROM requests WHERE driver_id=? ORDER BY id DESC LIMIT 50').all(q.get('driver_id'));
    else if (q.get('open')) {
      // v1.4.54: ?dismissed_for=<driver_id> quita de la lista las
      // solicitudes que ese chofer descartó con la X (deslizar a la
      // izquierda en Recibir Viajes). Es solo de su bandeja: la
      // solicitud sigue abierta para los demás choferes.
      const df = q.get('dismissed_for');
      rows = df
        ? db.prepare(`SELECT * FROM requests WHERE status='buscando' AND id NOT IN (SELECT request_id FROM driver_dismissed WHERE driver_id=?) ORDER BY COALESCE(republished_at, created_at) DESC, id DESC LIMIT 50`).all(df)
        : db.prepare(`SELECT * FROM requests WHERE status='buscando' ORDER BY COALESCE(republished_at, created_at) DESC, id DESC LIMIT 50`).all();
      // v1.4.67: un viaje gratis solo lo ve el chofer del dueño en su
      // bandeja (dismissed_for es su id); para los demás choferes no
      // existe — ni siquiera aparece en la lista abierta.
      const dfNum = df ? parseInt(df, 10) : null;
      const oid = ownerDriverId();
      rows = rows.filter(r => !r.is_free_trip || (oid && dfNum === oid));
    }
    else rows = db.prepare('SELECT * FROM requests ORDER BY id DESC LIMIT 50').all();
    // v1.4.42: ?light=1 quita las fotos base64 de las filas y de las ofertas:
    // las listas solo necesitan zonas, precio y estado, y con las fotos cada
    // lista pesa 1.4-2.5 MB; en el móvil eso atascaba el sondeo y dejaba la
    // bandeja del chofer en "Cargando..." para siempre. ?id= devuelve UNA
    // solicitud (para abrir el mapa en vivo o el detalle con su foto).
    let out = requestsWithOffers(rows);
    if (q.get('light')) out = out.map(r => {
      const c = { ...r, passenger_photo: null, driver_photo: null, vehicle_photo: null };
      if (c.offers) c.offers = c.offers.map(o => ({ ...o, driver_photo: null, vehicle_photo: null }));
      return c;
    });
    return send(res, 200, { ok: true, requests: out });
  }
  // v1.4.78: chat del servicio aceptado (pasajero ⇄ chofer). Solo los dos
  // del servicio pueden leer y escribir; un tercero (o sin sesión) recibe
  // error. La foto la mandan AMBOS lados (v1.4.88: antes solo el chofer; el
  // cliente la baja a 800 px JPEG 0.75; aquí se rechaza si pasa de ~1.5 MB).
  // Acuses de lectura por rol (v1.4.92): POST /api/chat/read marca leído y
  // GET /api/chat devuelve `unread` (tabla chat_read).
  if (pathname === '/api/chat/send') {
    const a = accountFromToken(body.token);
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    const rid = body.request_id;
    if (!validId(rid)) return badId(res);
    const r = db.prepare('SELECT * FROM requests WHERE id=?').get(rid);
    if (!r) return send(res, 404, { ok: false, error: 'No encontrado.' });
    if (r.status !== 'aceptado') return send(res, 400, { ok: false, error: 'El chat abre cuando el servicio está aceptado.' });
    const isDriver = a.driver_id && r.driver_id && Number(a.driver_id) === Number(r.driver_id);
    const isPax = a.passenger_id && r.passenger_id && Number(a.passenger_id) === Number(r.passenger_id);
    if (!isDriver && !isPax) return send(res, 403, { ok: false, error: 'Este chat no es tuyo.' });
    // v1.4.88: el rol viene de la VISTA que manda (el cliente manda role
    // según liveAsDriver). Con la misma cuenta en los dos lados el rol de
    // la cuenta salía al revés en la vista del pasajero. Solo se acepta si
    // es válido para esa cuenta; si no, se queda el rol de la cuenta.
    const role = (body.role === 'chofer' && isDriver) ? 'chofer' : (body.role === 'pasajero' && isPax) ? 'pasajero' : (isDriver ? 'chofer' : 'pasajero');
    const text = String(body.text || '').trim().slice(0, 500);
    const photo = body.photo ? String(body.photo) : null;
    if (!text && !photo) return send(res, 400, { ok: false, error: 'Escribe un mensaje o manda una foto.' });
    if (photo && !/^data:image\/jpeg;base64,/.test(photo)) return send(res, 400, { ok: false, error: 'La foto no es válida.' });
    if (photo && photo.length > 2000000) return send(res, 400, { ok: false, error: 'La foto es muy pesada.' });
    const now = Date.now();
    if (CHAT_LAST_SEND.get(a.id) && now - CHAT_LAST_SEND.get(a.id) < 1000) return send(res, 429, { ok: false, error: 'Espera un segundo antes de mandar otro mensaje.' });
    CHAT_LAST_SEND.set(a.id, now);
    const kind = photo ? 'foto' : 'texto';
    const ins = db.prepare(`INSERT INTO chat_messages (request_id, sender_account_id, sender_role, kind, text, photo) VALUES (?,?,?,?,?,?)`).run(rid, a.id, role, kind, text || null, photo);
    const msg = db.prepare('SELECT * FROM chat_messages WHERE id=?').get(ins.lastInsertRowid);
    sendChatPush(r, a, role, text, photo); // v1.4.91 (detalle 2): push al otro lado (no se espera: no retrasa la respuesta)
    return send(res, 200, { ok: true, message: { ...msg, sender_name: a.name } });
  }
  // v1.4.92: marcar el chat como leído POR ROL. El cliente lo llama al
  // abrir la hoja de chat y al cerrarla. El rol viene de la vista (como
  // en /api/chat/send): solo se acepta si vale para esa cuenta; si no,
  // se usa el rol de la cuenta. last_read_id queda en el último mensaje
  // que existe para esa solicitud.
  if (pathname === '/api/chat/read') {
    const a = accountFromToken(body.token);
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    const rid = body.request_id;
    if (!validId(rid)) return badId(res);
    const r = db.prepare('SELECT * FROM requests WHERE id=?').get(rid);
    if (!r) return send(res, 404, { ok: false, error: 'No encontrado.' });
    const isDriver = a.driver_id && r.driver_id && Number(a.driver_id) === Number(r.driver_id);
    const isPax = a.passenger_id && r.passenger_id && Number(a.passenger_id) === Number(r.passenger_id);
    if (!isDriver && !isPax) return send(res, 403, { ok: false, error: 'Este chat no es tuyo.' });
    const role = (body.role === 'chofer' && isDriver) ? 'chofer' : (body.role === 'pasajero' && isPax) ? 'pasajero' : (isDriver ? 'chofer' : 'pasajero');
    const maxId = db.prepare('SELECT COALESCE(MAX(id),0) m FROM chat_messages WHERE request_id=?').get(rid).m;
    db.prepare(`INSERT INTO chat_read (request_id, role, last_read_id) VALUES (?,?,?)
      ON CONFLICT(request_id, role) DO UPDATE SET last_read_id=excluded.last_read_id`).run(rid, role, maxId);
    return send(res, 200, { ok: true, last_read_id: maxId });
  }
  if (pathname === '/api/chat') {
    const a = accountFromToken(q.get('token') || body.token);
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    const rid = q.get('request_id');
    if (!validId(rid)) return badId(res);
    const r = db.prepare('SELECT * FROM requests WHERE id=?').get(rid);
    if (!r) return send(res, 404, { ok: false, error: 'No encontrado.' });
    const isDriver = a.driver_id && r.driver_id && Number(a.driver_id) === Number(r.driver_id);
    const isPax = a.passenger_id && r.passenger_id && Number(a.passenger_id) === Number(r.passenger_id);
    if (!isDriver && !isPax) return send(res, 403, { ok: false, error: 'Este chat no es tuyo.' });
    const after = Number(q.get('after_id') || 0);
    const rows = db.prepare(`SELECT * FROM chat_messages WHERE request_id=? AND id>? ORDER BY id ASC LIMIT 100`).all(rid, Number.isFinite(after) ? after : 0);
    const names = {};
    for (const m of rows) {
      if (!names[m.sender_account_id]) { const ac = db.prepare('SELECT name FROM accounts WHERE id=?').get(m.sender_account_id); names[m.sender_account_id] = ac ? ac.name : ''; }
    }
    // v1.4.92: `unread` — mensajes del OTRO lado con id mayor que el último
    // leído de este rol (tabla chat_read). El cliente pasa role como en
    // /api/chat/send; si no vale para esa cuenta, se usa el rol de la cuenta.
    // No depende de after_id: así cuenta también el mensaje que llegó antes
    // de entrar a esta vista (el seed del cliente lo marcaba como leído).
    const wantRole = q.get('role');
    const myRole = (wantRole === 'chofer' && isDriver) ? 'chofer' : (wantRole === 'pasajero' && isPax) ? 'pasajero' : (isDriver ? 'chofer' : 'pasajero');
    const otherRole = myRole === 'chofer' ? 'pasajero' : 'chofer';
    const readRow = db.prepare('SELECT last_read_id FROM chat_read WHERE request_id=? AND role=?').get(rid, myRole);
    const unread = db.prepare(`SELECT COUNT(*) c FROM chat_messages WHERE request_id=? AND sender_role=? AND id>?`).get(rid, otherRole, readRow ? Number(readRow.last_read_id) : 0).c;
    return send(res, 200, { ok: true, unread, messages: rows.map(m => ({ ...m, sender_name: names[m.sender_account_id] || '' })) });
  }
  // v1.4.91 (detalle 2): Web Push del chat. POST /api/push/subscribe
  // guarda la suscripción del navegador (endpoint + llaves) por cuenta;
  // el envío sale solo desde /api/chat/send hacia el otro lado. Si el
  // servidor no tiene llaves VAPID, suscribirse devuelve error (el chat
  // sigue igual, sin push).
  if (pathname === '/api/push/subscribe') {
    const a = accountFromToken(body.token);
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    const sub = body.subscription || {};
    if (!sub.endpoint || !sub.keys || !sub.keys.p256dh || !sub.keys.auth) return send(res, 400, { ok: false, error: 'Suscripción no válida.' });
    if (!pushEnabled) return send(res, 400, { ok: false, error: 'Las notificaciones push no están activadas en el servidor.' });
    db.prepare(`INSERT INTO push_subscriptions (account_id, endpoint, p256dh, auth) VALUES (?,?,?,?)
      ON CONFLICT(endpoint) DO UPDATE SET account_id=excluded.account_id, p256dh=excluded.p256dh, auth=excluded.auth`).run(a.id, String(sub.endpoint), String(sub.keys.p256dh), String(sub.keys.auth));
    const n = db.prepare('SELECT COUNT(*) c FROM push_subscriptions WHERE account_id=?').get(a.id).c;
    return send(res, 200, { ok: true, subscriptions: n });
  }
  // v1.4.91 (detalle 2): la app NATIVA registra aquí su token FCM para
  // que el servidor sepa a quién avisarle. SOLO se guarda: el envío por
  // Firebase NO está implementado (no existe llave de cuenta de servicio
  // de Firebase) — ver DEPLOY.md.
  if (pathname === '/api/push/fcm-token') {
    const a = accountFromToken(body.token);
    if (!a) return send(res, 401, { ok: false, error: 'Inicia sesión primero.' });
    const tok = body.fcm_token || body.fcmToken;
    if (!tok || typeof tok !== 'string') return send(res, 400, { ok: false, error: 'Falta el token FCM.' });
    db.prepare(`INSERT OR REPLACE INTO fcm_tokens (account_id, token) VALUES (?,?)`).run(a.id, tok);
    return send(res, 200, { ok: true, stored: true });
  }
  // v1.4.91: registro de intentos de push, SOLO para la suite de
  // pruebas (SANFERGO_PUSH_LOG=1). Sin esa variable, 404 como si no
  // existiera. Nunca se expone en producción.
  if (pathname === '/api/push/log') {
    if (process.env.SANFERGO_PUSH_LOG !== '1') return send(res, 404, { ok: false, error: 'No encontrado.' });
    return send(res, 200, { ok: true, attempts: PUSH_LOG });
  }
  if (pathname === '/api/driver-respond') {
    expireStaleRequests(); // v1.10.8: vencida a los 15 min ya no se responde
    const { driver_id, request_id, price, eta_minutes } = body;
    if (!validId(driver_id) || !validId(request_id)) return badId(res);
    // kind (o action): 'aceptar_precio' y 'acepta' confirman AL INSTANTE
    // (la aceptación del chofer confirma directo, sin segundo paso del
    // pasajero); 'contraoferta' deja la oferta pendiente del pasajero;
    // 'aceptar_contraoferta_pasajero' y 'rechazar_contraoferta_pasajero'
    // responden a la contraoferta del pasajero.
    const kind = body.kind || body.action;
    const d = db.prepare('SELECT * FROM drivers WHERE id=?').get(driver_id);
    const r = db.prepare('SELECT * FROM requests WHERE id=?').get(request_id);
    if (!d || !r) return send(res, 404, { ok: false, error: 'No encontrado.' });
    if (d.is_blocked) return send(res, 403, { ok: false, error: blockedMsg(d) });
    if (d.status !== 'aprobado') return send(res, 403, { ok: false, error: 'Tu registro de chofer está pendiente de aprobación por el administrador de SanFerGo.' });
    if (r.status !== 'buscando') return send(res, 400, { ok: false, error: 'Esta solicitud ya no está buscando conductor.' });
    expireStaleDriverPresence(); // v1.10.10: vencido >1 h ya no responde
    if (!driverEffectiveOnline(d)) return send(res, 400, { ok: false, error: 'Ponte en línea para responder solicitudes.' });
    db.prepare(`UPDATE drivers SET last_seen_at=datetime('now') WHERE id=?`).run(d.id); // responder es estar presente
    if (!driverComplete(d)) return send(res, 400, { ok: false, error: 'Completa tu registro con tus fotos para responder.' });
    if (r.kind === 'viaje' && d.vehicle !== 'mototaxi') return send(res, 400, { ok: false, error: 'Los viajes son solo en mototaxi.' });
    if (r.vehicle && d.vehicle !== r.vehicle) return send(res, 400, { ok: false, error: r.vehicle === 'moto' ? 'Este mandado es para moto.' : 'Este servicio es para mototaxi.' });
    // v1.4.67: un viaje gratis solo lo toma el chofer del dueño (Josué):
    // los demás choferes no lo ven en su bandeja y tampoco lo pueden
    // tomar por la API. Y el viaje gratis NO cuenta para su límite de 5
    // servicios gratis al día (tampoco el tope de $80+: el viaje gratis
    // lo hace el dueño como promoción, no como servicio de paga).
    const isFreeTrip = !!r.is_free_trip;
    if (isFreeTrip && d.id !== ownerDriverId()) return send(res, 403, { ok: false, error: 'Este viaje gratis es solo para el chofer de SanFerGo.' });
    const hasSub = driverHasSub(d);
    const offeredPrice = price ?? r.price;
    if (!hasSub && !isFreeTrip) {
      if (driverServicesToday(driver_id) >= FREE_DAILY_LIMIT) return send(res, 400, { ok: false, error: `Ya hiciste tus ${FREE_DAILY_LIMIT} servicios gratis de hoy. Activa una suscripción para seguir.` });
      if (offeredPrice >= PREMIUM_MIN_PRICE) return send(res, 400, { ok: false, error: `Los servicios de $${PREMIUM_MIN_PRICE} o más son solo para suscripción. Activa una suscripción.` });
    }
    let existing = db.prepare('SELECT * FROM offers WHERE request_id=? AND driver_id=?').get(request_id, driver_id);
    // (v1.4.56) Una oferta rechazada está MUERTA: no bloquea una respuesta
    // nueva del chofer. Antes, tras un rechazo el chofer no podía aceptar
    // el precio del pasajero ni contraofertar de nuevo: el servidor
    // rebotaba con 'Ya respondiste esta solicitud.' y el cliente solo
    // mostraba el aviso naranja. Se borra la fila rechazada y se sigue
    // como si no hubiera respondido (igual que ya hacía /api/raise-price
    // al republicar). También cierra un hueco: aceptar la contraoferta
    // del pasajero sobre una oferta ya rechazada ya no la resucita.
    if (existing && existing.status === 'rechazada') {
      db.prepare(`DELETE FROM offers WHERE id=?`).run(existing.id);
      existing = null;
    }
    const isPremium = hasSub ? 1 : 0;
    const insertOffer = (offerKind, offerPrice) => {
      const o = db.prepare(`INSERT INTO offers (request_id, driver_id, driver_name, driver_phone, driver_photo, driver_plan,
        driver_unit, driver_vehicle, vehicle_photo, eta_minutes, kind, price, is_premium)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(request_id, driver_id, d.name, d.phone, d.selfie, d.plan,
        d.unit, d.vehicle, d.vehicle_photo, eta_minutes ?? 5, offerKind, offerPrice, isPremium);
      return db.prepare('SELECT * FROM offers WHERE id=?').get(o.lastInsertRowid);
    };
    // Respuesta a la contraoferta del pasajero (sobre la oferta que ya existe).
    if (kind === 'rechazar_contraoferta_pasajero') {
      if (!existing || existing.passenger_counter_price == null) return send(res, 400, { ok: false, error: 'No hay contraoferta del pasajero para rechazar.' });
      db.prepare(`UPDATE offers SET status='rechazada' WHERE id=?`).run(existing.id);
      return send(res, 200, { ok: true, offer: db.prepare('SELECT * FROM offers WHERE id=?').get(existing.id) });
    }
    if (kind === 'aceptar_contraoferta_pasajero') {
      if (!existing || existing.passenger_counter_price == null) return send(res, 400, { ok: false, error: 'No hay contraoferta del pasajero para aceptar.' });
      // La confirmación también pasa por el límite gratis, el tope de $80+
      // y la rejilla de $5 (igual que al aceptar el precio del pasajero).
      // v1.4.67: salvo en un viaje gratis, que no cuenta para el límite.
      if (!hasSub && !isFreeTrip) {
        if (driverServicesToday(driver_id) >= FREE_DAILY_LIMIT) return send(res, 400, { ok: false, error: `Ya hiciste tus ${FREE_DAILY_LIMIT} servicios gratis de hoy. Activa una suscripción para seguir.` });
        if (existing.passenger_counter_price >= PREMIUM_MIN_PRICE) return send(res, 400, { ok: false, error: `Los servicios de $${PREMIUM_MIN_PRICE} o más son solo para suscripción. Activa una suscripción.` });
      }
      const peC = negotiatedPriceError(existing.passenger_counter_price, r);
      if (peC) return send(res, 400, { ok: false, error: peC });
      const req2 = confirmRequest(request_id, d, existing.passenger_counter_price, existing.id);
      return send(res, 200, { ok: true, request: req2, offer: db.prepare('SELECT * FROM offers WHERE id=?').get(existing.id) });
    }
    // Aceptar el precio que ofreció el pasajero: confirmación INSTANTÁNEA
    // (v1.3.0). Ya no hay segunda aceptación del pasajero; la forma de
    // pago es la elegida al publicar y queda guardada en la solicitud.
    if (kind === 'aceptar_precio') {
      if (existing) return send(res, 400, { ok: false, error: 'Ya respondiste esta solicitud.' });
      const peA = negotiatedPriceError(offeredPrice, r);
      if (peA) return send(res, 400, { ok: false, error: peA });
      const offer = insertOffer('acepta', offeredPrice);
      const req2 = confirmRequest(request_id, d, offeredPrice, offer.id);
      return send(res, 200, { ok: true, request: req2, offer });
    }
    // 'acepta': igual que 'aceptar_precio' — el chofer acepta el precio del
    // pasajero y el servicio se confirma EN ESE INSTANTE, sin segundo paso.
    if (kind === 'acepta') {
      if (existing) return send(res, 400, { ok: false, error: 'Ya respondiste esta solicitud.' });
      const peB = negotiatedPriceError(offeredPrice, r);
      if (peB) return send(res, 400, { ok: false, error: peB });
      const offer = insertOffer('acepta', offeredPrice);
      const req2 = confirmRequest(request_id, d, offeredPrice, offer.id);
      return send(res, 200, { ok: true, request: req2, offer });
    }
    // 'contraoferta': la oferta queda pendiente de la decisión del pasajero
    // en /api/respond-offer. La contraoferta también va de cinco en cinco (v1.3.1).
    if (existing) return send(res, 400, { ok: false, error: 'Ya respondiste esta solicitud.' });
    if (kind === 'contraoferta') {
      const peD = negotiatedPriceError(offeredPrice, r);
      if (peD) return send(res, 400, { ok: false, error: peD });
    }
    if (kind === 'contraoferta' && r.business_order_id) { const boF = db.prepare('SELECT free_delivery FROM business_orders WHERE id=?').get(r.business_order_id); if (boF && boF.free_delivery) return send(res, 400, { ok: false, error: 'Este pedido tiene envío gratis pagado por el negocio: acepta el envío ofrecido, no se contraoferta al cliente.' }); }
    const offer = insertOffer(kind === 'contraoferta' ? 'contraoferta' : 'acepta', offeredPrice);
    if (kind === 'contraoferta' && r.business_order_id) {
      const bo = db.prepare('SELECT * FROM business_orders WHERE id=?').get(r.business_order_id);
      if (bo && bo.account_id) notifyAccount(bo.account_id, bo.business_id, 'pedido', '🛺 Contraoferta de envío: $' + offeredPrice,
        d.name + ' te ofrece llevar tu pedido por $' + offeredPrice + ' de envío (era $' + bo.delivery_fee + '). Acéptala o recházala en Mis pedidos.', 'pedido-counter-' + offer.id, 'mi_pedido', bo.id);
    }
    return send(res, 200, { ok: true, offer });
  }
  if (pathname === '/api/respond-offer') {
    expireStaleRequests(); // v1.10.8: vencida a los 15 min ya no se responde
    const { passenger_id, request_id, offer_id, price } = body;
    if (!validId(request_id) || !validId(offer_id)) return badId(res);
    // La acción puede venir como `action` ('acepta'/'rechaza'/'contraoferta',
    // compatibilidad v1.2.0) o como `response` ('aceptar'/'rechazar',
    // contrato de la app real v1.3.0); 'aceptar_contraoferta_pasajero' y
    // 'rechazar_contraoferta_pasajero' son alias de aceptar/rechazar.
    let action = body.action || body.response;
    if (action === 'aceptar' || action === 'aceptar_contraoferta_pasajero') action = 'acepta';
    if (action === 'rechazar' || action === 'rechazar_contraoferta_pasajero') action = 'rechaza';
    const r = db.prepare('SELECT * FROM requests WHERE id=?').get(request_id);
    const o = db.prepare('SELECT * FROM offers WHERE id=?').get(offer_id);
    if (!r || !o || o.request_id !== request_id) return send(res, 404, { ok: false, error: 'No encontrado.' });
    if (r.status !== 'buscando') return send(res, 400, { ok: false, error: 'Esta solicitud ya no está buscando conductor.' });
    if (action === 'acepta') {
      const d = db.prepare('SELECT * FROM drivers WHERE id=?').get(o.driver_id);
      if (!d) return send(res, 404, { ok: false, error: 'Conductor no encontrado.' });
      // v1.4.67: un viaje gratis solo lo confirma el chofer del dueño.
      if (r.is_free_trip && d.id !== ownerDriverId()) return send(res, 403, { ok: false, error: 'Este viaje gratis es solo para el chofer de SanFerGo.' });
      if (d.is_blocked) return send(res, 403, { ok: false, error: 'Este conductor está bloqueado y no puede tomar el servicio.' });
      const finalPrice = o.passenger_counter_price || o.price; // si el pasajero contraofertó, se confirma a ese precio
      // Esta vía también la usa el chofer al aceptar la contraoferta del
      // pasajero: los chequeos son sobre el chofer de la oferta. Límite
      // gratis, tope de $80+ y rejilla de $5, igual que en driver-respond.
      // v1.4.67: salvo en un viaje gratis, que no cuenta para el límite.
      if (!driverHasSub(d) && !r.is_free_trip) {
        if (driverServicesToday(d.id) >= FREE_DAILY_LIMIT) return send(res, 400, { ok: false, error: `Ya hiciste tus ${FREE_DAILY_LIMIT} servicios gratis de hoy. Activa una suscripción para seguir.` });
        if (finalPrice >= PREMIUM_MIN_PRICE) return send(res, 400, { ok: false, error: `Los servicios de $${PREMIUM_MIN_PRICE} o más son solo para suscripción. Activa una suscripción.` });
      }
      const peF = negotiatedPriceError(finalPrice, r);
      if (peF) return send(res, 400, { ok: false, error: peF });
      // Al aceptar una contraoferta el viaje se confirma DE UNA VEZ con la
      // forma de pago elegida al publicar (sin paso de pago, v1.3.0).
      const req2 = confirmRequest(request_id, d, finalPrice, offer_id);
      if (r.business_order_id) {
        const bo = db.prepare('SELECT * FROM business_orders WHERE id=?').get(r.business_order_id);
        if (bo) {
          let disc = bo.promo_discount || 0;
          if (bo.promo_credit_id) { const pc = db.prepare('SELECT amount FROM promo_credits WHERE id=?').get(bo.promo_credit_id); disc = promoDiscountFor(finalPrice, pc ? pc.amount : disc); }
          const total = bo.free_delivery ? bo.products_total : bo.products_total + finalPrice - disc;
          db.prepare(`UPDATE business_orders SET delivery_fee=?, total=?, promo_discount=?, business_pays_delivery=? WHERE id=?`).run(finalPrice, total, disc, bo.free_delivery ? finalPrice : 0, bo.id);
          db.prepare(`UPDATE requests SET promo_discount=?, client_pays=? WHERE id=?`).run(bo.promo_credit_id ? disc : r.promo_discount, bo.free_delivery ? (bo.payment_method==='transferencia' ? 0 : total) : (bo.payment_method==='transferencia' ? Math.max(0, finalPrice - disc) : total), request_id);
        }
      }
      return send(res, 200, { ok: true, request: req2 });
    }
    if (action === 'rechaza') {
      db.prepare(`UPDATE offers SET status='rechazada' WHERE id=?`).run(offer_id);
      return send(res, 200, { ok: true });
    }
    if (action === 'contraoferta') {
      const peP = negotiatedPriceError(price, r);
      if (peP) return send(res, 400, { ok: false, error: peP });
      db.prepare(`UPDATE offers SET passenger_counter_price=? WHERE id=?`).run(price, offer_id);
      return send(res, 200, { ok: true });
    }
    return send(res, 400, { ok: false, error: 'Acción no válida.' });
  }
  if (pathname === '/api/raise-price') {
    expireStaleRequests(); // v1.10.8: vencida a los 15 min ya no se responde
    const { passenger_id, request_id, price } = body;
    if (!validId(request_id)) return badId(res);
    const r = db.prepare('SELECT * FROM requests WHERE id=?').get(request_id);
    if (!r) return send(res, 404, { ok: false, error: 'No encontrado.' });
    if (r.status !== 'buscando') return send(res, 400, { ok: false, error: 'Ya no está buscando conductor.' });
    const peR = negotiatedPriceError(price, r);
    if (peR) return send(res, 400, { ok: false, error: peR });
    // v1.4.55: subir el precio vuelve a publicar el VIAJE como NUEVO
    // (la solicitud anterior se borra y se publica de nuevo con la
    // leyenda 'Precio mejorado'): la misma solicitud, con precio
    // mejorado, precio anterior guardado (previous_price, para mostrar
    // 'antes $X, ahora $Y') y fecha de republicación nueva, así sube
    // arriba en Recibir Viajes y suena como llegada nueva. El viaje del
    // pasajero y sus contraofertas pendientes NO se tocan; las ofertas
    // ya rechazadas se borran (estaban muertas: el pasajero ya las
    // rechazó) para que el aviso naranja desaparezca y el chofer pueda
    // contraofertar de nuevo al precio mejorado; y se borran los
    // descartes con la X, porque eran de la publicación anterior.
    // Solo VIAJES (el usuario dijo 'viaje'): en un mandado solo se
    // actualiza el precio, sin leyenda ni republicación, igual que en
    // la app real.
    if (r.kind === 'viaje') {
      db.prepare(`UPDATE requests SET price=?, price_improved=1, previous_price=?, republished_at=datetime('now') WHERE id=?`).run(price, r.price, request_id);
      db.prepare(`DELETE FROM offers WHERE request_id=? AND status='rechazada'`).run(request_id);
      db.prepare(`DELETE FROM driver_dismissed WHERE request_id=?`).run(request_id);
    } else {
      db.prepare('UPDATE requests SET price=? WHERE id=?').run(price, request_id);
    }
    syncPromoForRequestPrice(request_id, price); // v1.10.4: desglose al precio nuevo
    return send(res, 200, { ok: true, request: decorateRequest(db.prepare('SELECT * FROM requests WHERE id=?').get(request_id)) });
  }
  if (pathname === '/api/dismiss-request') {
    // v1.4.54: el chofer descarta una solicitud de SU bandeja (deslizar a
    // la izquierda → X en Recibir Viajes). No cancela nada: la solicitud
    // sigue 'buscando' para los demás choferes; solo se oculta para este
    // chofer y el descarte sobrevive al refresco (tabla driver_dismissed).
    const { driver_id, request_id } = body;
    if (!validId(driver_id) || !validId(request_id)) return badId(res);
    const d = db.prepare('SELECT * FROM drivers WHERE id=?').get(driver_id);
    if (!d) return send(res, 404, { ok: false, error: 'Conductor no encontrado.' });
    const r = db.prepare('SELECT * FROM requests WHERE id=?').get(request_id);
    if (!r) return send(res, 404, { ok: false, error: 'No encontrado.' });
    db.prepare(`INSERT OR IGNORE INTO driver_dismissed (driver_id, request_id) VALUES (?,?)`).run(driver_id, request_id);
    return send(res, 200, { ok: true });
  }
  if (pathname === '/api/cancel-request') {
    const { request_id } = body;
    if (!validId(request_id)) return badId(res);
    const r = db.prepare('SELECT * FROM requests WHERE id=?').get(request_id);
    if (!r) return send(res, 404, { ok: false, error: 'No encontrado.' });
    if (r.status === 'finalizado' || r.status === 'cancelado') return send(res, 400, { ok: false, error: 'Este servicio ya terminó.' });
    // Cancelar solo existe antes de que empiece el servicio: una vez que el
    // chofer tocó "Iniciar viaje" (en_viaje) o ya recogió el mandado
    // (recogido en adelante) ya no se puede cancelar.
    const started = (r.kind === 'viaje' && r.trip_stage === 'en_viaje') ||
      (r.kind === 'mandado' && ['recogido', 'comprado', 'en_viaje', 'entregado'].includes(r.trip_stage || ''));
    if (r.status === 'aceptado' && started) {
      return send(res, 400, { ok: false, error: 'El servicio ya empezó y no se puede cancelar.' });
    }
    // v1.4.91 (detalle 5): regla de 30 minutos — SOLO mandados. Una vez
    // aceptado, el pasajero no puede cancelar hasta 30 min después de la
    // aceptación Y solo si el chofer aún no marcó "Ya tengo el pedido"
    // ('comprado' o más ya lo bloquea el chequeo de arriba). Sin sello de
    // aceptación (fila vieja) se trata como vencido: no se bloquea para
    // siempre. Antes de aceptar (buscando) sigue libre. Los viajes no
    // cambian. El endpoint no distingue quién cancela (no lleva token):
    // en la app solo el pasajero ve el botón de cancelar en vivo; el
    // chofer no cancela por aquí.
    if (r.status === 'aceptado' && r.kind === 'mandado' && !['comprado', 'recogido', 'en_viaje', 'entregado'].includes(r.trip_stage || '')) {
      if (r.accepted_at) {
        const accMs = Date.parse(String(r.accepted_at).replace(' ', 'T') + 'Z');
        if (Number.isFinite(accMs) && Date.now() - accMs < 30 * 60 * 1000) {
          return send(res, 400, { ok: false, error: 'Aún no puedes cancelar este mandado: espera 30 minutos desde que el chofer lo aceptó.' });
        }
      }
    }
    db.prepare(`UPDATE requests SET status='cancelado' WHERE id=?`).run(request_id);
    releasePromoForRequest(request_id); // v1.10.4: el crédito apartado vuelve a estar disponible
    return send(res, 200, { ok: true, request: decorateRequest(db.prepare('SELECT * FROM requests WHERE id=?').get(request_id)) });
  }
  if (pathname === '/api/advance-stage') {
    const { driver_id, request_id, stage } = body;
    if (!validId(request_id)) return badId(res);
    const r = db.prepare('SELECT * FROM requests WHERE id=?').get(request_id);
    if (!r) return send(res, 404, { ok: false, error: 'No encontrado.' });
    if (r.driver_id !== driver_id) return send(res, 403, { ok: false, error: 'Solo el conductor asignado puede avanzar el viaje.' });
    // Un chofer bloqueado SÍ puede avanzar y finalizar un viaje ya en curso:
    // el bloqueo lo saca de línea y le impide responder, pero los viajes en
    // curso no se tocan.
    const allowed = r.kind === 'viaje' ? TRIP_STAGES : MANDADO_STAGES;
    if (!allowed.includes(stage)) return send(res, 400, { ok: false, error: 'Etapa no válida.' });
    // v1.4.78 (ADD 3): 'comprado' es solo para "Quiero un mandado" (el
    // chofer compra). Un "Enviar" siempre trae recipient_phone (es
    // obligatorio ahí) y nunca se compra nada: no puede marcar comprado.
    if (stage === 'comprado' && r.kind === 'mandado' && r.recipient_phone) return send(res, 400, { ok: false, error: 'Este mandado no es de compras.' });
    // v1.4.43: avanzar a la etapa en la que ya está es éxito (doble toque
    // no es error) y las transiciones se leen del mapa STAGE_NEXT: el flujo
    // nuevo salta 'llego' en viajes y 'recogido' en mandados, pero las
    // etapas viejas siguen siendo válidas para los servicios en curso.
    if (stage === r.trip_stage) return send(res, 200, { ok: true, request: decorateRequest(r) });
    const nexts = (STAGE_NEXT[r.kind] || {})[r.trip_stage] || [];
    if (!nexts.includes(stage)) {
      return send(res, 400, { ok: false, error: 'No se puede saltar etapas.' });
    }
    const isFinal = stage === 'finalizado' || stage === 'entregado';
    const status = isFinal ? 'finalizado' : r.status;
    // Marcar inicio real del recorrido (para el recibo: duración real).
    const startStage = 'en_viaje'; // el recorrido real empieza al salir hacia el destino
    // v1.4.89 (FIX 5): en Quiero el chofer salta 'en_viaje' ("Finalizar mandado" va de 'comprado' a 'entregado') — el inicio se marca al comprar, para que el recibo tenga duración real; 'comprado' solo existe en Quiero.
    const stampStart = (stage === startStage || stage === 'comprado') && !r.trip_started_at;
    db.prepare(`UPDATE requests SET trip_stage=?, trip_stage_at=datetime('now'), status=?
      ${stampStart ? ', trip_started_at=datetime(\'now\')' : ''}
      ${isFinal ? ', finished_at=datetime(\'now\')' : ''}
      WHERE id=?`).run(stage, status, request_id);
    if (isFinal) consumePromoForRequest(request_id); // v1.10.4: viaje finalizado / mandado entregado gasta el crédito
    if (isFinal && r.kind === 'viaje') {
      const done = db.prepare('SELECT * FROM requests WHERE id=?').get(request_id);
      if (done.is_free_trip) {
        // v1.4.67: el viaje gratis se gasta SOLO al terminarlo — si se
        // canceló antes, el pasajero lo conserva (por eso no se descuenta
        // al publicarlo).
        if (done.passenger_id) db.prepare(`UPDATE passengers SET free_trips = MAX(0, COALESCE(free_trips,0)-1) WHERE id=?`).run(done.passenger_id);
      } else {
        // v1.4.67: si este era el PRIMER viaje pagado de un pasajero
        // referido, su referidor gana 1 viaje gratis.
        maybeEarnReferral(done);
      }
    }
    return send(res, 200, { ok: true, request: decorateRequest(db.prepare('SELECT * FROM requests WHERE id=?').get(request_id)) });
  }
  if (pathname === '/api/update-driver-location') {
    const { driver_id, request_id, lat, lng } = body;
    if (!validId(request_id)) return badId(res);
    const r = db.prepare('SELECT * FROM requests WHERE id=?').get(request_id);
    if (!r) return send(res, 404, { ok: false, error: 'No encontrado.' });
    if (r.driver_id !== driver_id) return send(res, 403, { ok: false, error: 'Solo el conductor asignado.' });
    if (r.status !== 'aceptado') return send(res, 400, { ok: false, error: 'El servicio no está activo.' });
    db.prepare(`UPDATE requests SET driver_lat=?, driver_lng=?, driver_loc_at=datetime('now') WHERE id=?`).run(lat, lng, request_id);
    return send(res, 200, { ok: true });
  }
  if (pathname === '/api/update-delivery-point') {
    // El chofer pega una ubicación de WhatsApp en un mandado en curso.
    const { driver_id, request_id, lat, lng, detail } = body;
    if (!validId(request_id)) return badId(res);
    const r = db.prepare('SELECT * FROM requests WHERE id=?').get(request_id);
    if (!r) return send(res, 404, { ok: false, error: 'No encontrado.' });
    if (r.driver_id !== driver_id) return send(res, 403, { ok: false, error: 'Solo el conductor asignado.' });
    if (r.status !== 'aceptado') return send(res, 400, { ok: false, error: 'El servicio no está activo.' });
    if (lat == null || lng == null) return send(res, 400, { ok: false, error: 'Faltan las coordenadas.' });
    const ref = detail ? String(detail).trim() : '';
    const destDetail = `Ubicación de WhatsApp (${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)})` + (ref ? ' · ' + ref : '');
    db.prepare(`UPDATE requests SET dest_lat=?, dest_lng=?, dest_detail=? WHERE id=?`).run(lat, lng, destDetail, request_id);
    return send(res, 200, { ok: true, request: decorateRequest(db.prepare('SELECT * FROM requests WHERE id=?').get(request_id)) });
  }
  if (pathname === '/api/set-payment-method') {
    const { request_id, method } = body;
    if (!validId(request_id)) return badId(res);
    if (method !== 'efectivo' && method !== 'transferencia') return send(res, 400, { ok: false, error: 'Método no válido.' });
    // El pago se elige ANTES de publicar y es el final del servicio: se
    // puede cambiar mientras sigue buscando o mientras el viaje está
    // confirmado (antes de que el chofer salga: en_camino en adelante ya
    // quedó fijada, v1.4.0: la tarjeta del chofer en el viaje en vivo
    // ofrece "Cambiar" mientras no haya salido).
    const r = db.prepare('SELECT * FROM requests WHERE id=?').get(request_id);
    if (!r) return send(res, 404, { ok: false, error: 'No encontrado.' });
    if (r.status === 'aceptado' && r.trip_stage !== 'confirmado') return send(res, 400, { ok: false, error: 'La forma de pago ya quedó fijada al publicar el servicio.' });
    if (r.status !== 'buscando' && r.status !== 'aceptado') return send(res, 400, { ok: false, error: 'La forma de pago ya quedó fijada al publicar el servicio.' });
    db.prepare('UPDATE requests SET payment_method=? WHERE id=?').run(method, request_id);
    return send(res, 200, { ok: true });
  }
  if (pathname === '/api/report-lost-item') {
    const { reporter_type, reporter_name, reporter_phone, item, service, date_text, contact } = body;
    if (!item) return send(res, 400, { ok: false, error: 'Describe el objeto.' });
    const r = db.prepare(`INSERT INTO lost_items (reporter_type, reporter_name, reporter_phone, item, service, date_text, contact, status)
      VALUES (?,?,?,?,?,?,?,?)`).run(reporter_type || 'pasajero', reporter_name || '', reporter_phone || '',
      item, service || '', date_text || '', contact || reporter_phone || '', 'perdido');
    return send(res, 200, { ok: true, item: db.prepare('SELECT * FROM lost_items WHERE id=?').get(r.lastInsertRowid) });
  }
  if (pathname === '/api/lost-items') {
    return send(res, 200, { ok: true, items: db.prepare('SELECT * FROM lost_items ORDER BY id DESC').all() });
  }
  if (pathname === '/api/set-lost-item-status') {
    const { id, status } = body;
    if (!validId(id)) return badId(res);
    if (!['perdido', 'encontrado', 'devuelto'].includes(status)) return send(res, 400, { ok: false, error: 'Estado no válido.' });
    db.prepare('UPDATE lost_items SET status=? WHERE id=?').run(status, id);
    return send(res, 200, { ok: true });
  }
  return send(res, 404, { ok: false, error: 'Ruta no encontrada.' });
}


// ---- Enlace directo a producto/servicio (v1.9.6) ----
// El botón "Comprar por WhatsApp" manda este enlace en el mensaje:
// /producto/:id o /servicio/:id abre ESA ficha (foto, nombre, precio
// y negocio) y trae og:image con la foto del producto/servicio, para
// que WhatsApp muestre la vista previa con la foto. El enlace de
// inicio no muestra el producto (usuario, 2026-12-11). La foto vive
// como data URL en la BD; /producto/:id/foto la sirve como imagen.
function escHtmlSrv(v){ return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c])); }
function waPhoneSrv(raw){
  const d = String(raw || '').replace(/\D/g, '');
  const ten = d.length > 10 ? d.slice(-10) : d;
  return ten.length === 10 ? '52' + ten : ten;
}
function bizItemForLink(kind, id){
  const table = kind === 'producto' ? 'business_products' : 'business_services';
  const it = db.prepare(`SELECT * FROM ${table} WHERE id=?`).get(id);
  if (!it) return null;
  const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(it.business_id);
  if (!b || b.status !== 'activo') return null;
  return { it, b };
}
function sendBizItemPhoto(res, kind, id){
  const found = bizItemForLink(kind, id);
  const img = found && found.it.image ? String(found.it.image) : '';
  const m = img.match(/^data:([^;,]+);base64,(.+)$/s);
  if (!m) {
    // Sin foto propia: la imagen general de SanFerGo.
    const file = path.join(PUBLIC_DIR, 'og-image.jpg');
    if (fs.existsSync(file)) {
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=3600' });
      return fs.createReadStream(file).pipe(res);
    }
    res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('No encontrado');
  }
  const buf = Buffer.from(m[2], 'base64');
  res.writeHead(200, { 'Content-Type': m[1], 'Content-Length': buf.length, 'Cache-Control': 'public, max-age=3600' });
  return res.end(buf);
}
function sendBizItemPage(res, kind, id){
  const found = bizItemForLink(kind, id);
  if (!found) { res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end('<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><title>SanFerGo</title></head><body><p>Este producto ya no está disponible en SanFerGo.</p><p><a href="https://sanfernandogo.com">Ir a SanFerGo</a></p></body></html>'); }
  const { it, b } = found;
  const isProd = kind === 'producto';
  const price = '$' + Math.round(Number(it.price) || 0);
  const pageUrl = 'https://sanfernandogo.com/' + kind + '/' + it.id;
  const imgUrl = pageUrl + '/foto';
  const title = it.name + ' · ' + price + ' en ' + b.name;
  const desc = (isProd ? 'Compra ' : 'Agenda ') + it.name + ' por ' + price + ' en ' + b.name + ', en SanFerGo (San Fernando, Chiapas).';
  const msg = isProd
    ? 'Hola, quiero comprar este producto que vi en SanFerGo 👀\n\n📦 ' + it.name + '\n💲 ' + price + '\n\n¿Cómo le hacemos para la entrega?\n👉 ' + pageUrl
    : 'Hola, quiero agendar este servicio que vi en SanFerGo 👀\n\n📦 ' + it.name + '\n💲 ' + price + '\n\n¿Cómo le hacemos para la cita?\n👉 ' + pageUrl;
  const wa = 'https://wa.me/' + waPhoneSrv(b.whatsapp) + '?text=' + encodeURIComponent(msg);
  const html = '<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8">'
    + '<meta name="viewport" content="width=device-width, initial-scale=1">'
    + '<title>' + escHtmlSrv(title) + ' · SanFerGo</title>'
    + '<meta name="description" content="' + escHtmlSrv(desc) + '">'
    + '<meta property="og:title" content="' + escHtmlSrv(title) + '">'
    + '<meta property="og:description" content="' + escHtmlSrv(desc) + '">'
    + '<meta property="og:image" content="' + imgUrl + '">'
    + '<meta property="og:url" content="' + pageUrl + '">'
    + '<meta property="og:type" content="website">'
    + '<meta name="twitter:card" content="summary_large_image">'
    + '</head><body style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;margin:0;background:#fff;color:#111827">'
    + '<main style="max-width:560px;margin:0 auto;padding:16px">'
    + '<p style="font-weight:800;color:#0f7a3d;margin:4px 0 12px">SanFerGo · ' + escHtmlSrv(b.name) + '</p>'
    + '<img src="/' + kind + '/' + it.id + '/foto" alt="' + escHtmlSrv(it.name) + '" style="width:100%;max-height:420px;object-fit:cover;border-radius:16px;display:block;background:#f3f4f6">'
    + '<h1 style="font-size:26px;margin:16px 0 4px">' + escHtmlSrv(it.name) + '</h1>'
    + '<p style="font-size:24px;font-weight:800;color:#0f7a3d;margin:4px 0">' + price + '</p>'
    + (it.description ? '<p style="color:#6b7280;line-height:1.45">' + escHtmlSrv(it.description) + '</p>' : '')
    + '<p style="color:#6b7280">' + escHtmlSrv(b.name) + ' · San Fernando, Chiapas</p>'
    + '<a href="' + wa + '" style="display:block;text-align:center;background:#25D366;color:#fff;font-weight:800;text-decoration:none;border-radius:14px;padding:16px;margin-top:16px;font-size:17px">' + (isProd ? 'Comprar por WhatsApp' : 'Agendar por WhatsApp') + '</a>'
    // v1.10.6: «Ver en SanFerGo» entra al perfil del negocio
    // (/?negocio=:id), donde manda la vista según la sesión: cliente
    // y admin ven vista cliente; solo la dueña ve sus controles.
    + '<a href="https://sanfernandogo.com/?negocio=' + b.id + '" style="display:block;text-align:center;color:#0f7a3d;font-weight:700;text-decoration:none;padding:14px">Ver en SanFerGo</a>'
    + '</main></body></html>';
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
  return res.end(html);
}

// ---- Enlace directo a negocio (v1.9.7) ----
// El botón de contacto del perfil manda /negocio/:id en el mensaje:
// abre la ficha del negocio (foto, nombre, categoría) con og:image de
// su portada/logo para la vista previa de WhatsApp, y «Ver en
// SanFerGo» entra a la app abriendo su perfil (/?negocio=:id).
function bizForLink(id){
  const b = db.prepare('SELECT * FROM businesses WHERE id=?').get(id);
  if (!b || b.status !== 'activo') return null;
  return b;
}
function sendBizPhoto(res, id){
  const b = bizForLink(id);
  const img = b ? String(b.photo || b.logo || '') : '';
  const m = img.match(/^data:([^;,]+);base64,(.+)$/s);
  if (!m) {
    const file = path.join(PUBLIC_DIR, 'og-image.jpg');
    if (fs.existsSync(file)) {
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=3600' });
      return fs.createReadStream(file).pipe(res);
    }
    res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('No encontrado');
  }
  const buf = Buffer.from(m[2], 'base64');
  res.writeHead(200, { 'Content-Type': m[1], 'Content-Length': buf.length, 'Cache-Control': 'public, max-age=3600' });
  return res.end(buf);
}
function sendBizPage(res, id){
  const b = bizForLink(id);
  if (!b) { res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end('<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><title>SanFerGo</title></head><body><p>Este negocio ya no está disponible en SanFerGo.</p><p><a href="https://sanfernandogo.com">Ir a SanFerGo</a></p></body></html>'); }
  const pageUrl = 'https://sanfernandogo.com/negocio/' + b.id;
  const imgUrl = pageUrl + '/foto';
  const title = b.name + ' en SanFerGo';
  const desc = (b.category ? b.category + ' · ' : '') + b.name + ' en SanFerGo (San Fernando, Chiapas).';
  const msg = 'Hola, vi tu negocio en SanFerGo 👀\n🏪 ' + b.name + '\nQuiero más información, ¿me ayudas?\n👉 ' + pageUrl;
  const wa = 'https://wa.me/' + waPhoneSrv(b.whatsapp) + '?text=' + encodeURIComponent(msg);
  const html = '<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8">'
    + '<meta name="viewport" content="width=device-width, initial-scale=1">'
    + '<title>' + escHtmlSrv(title) + '</title>'
    + '<meta name="description" content="' + escHtmlSrv(desc) + '">'
    + '<meta property="og:title" content="' + escHtmlSrv(title) + '">'
    + '<meta property="og:description" content="' + escHtmlSrv(desc) + '">'
    + '<meta property="og:image" content="' + imgUrl + '">'
    + '<meta property="og:url" content="' + pageUrl + '">'
    + '<meta property="og:type" content="website">'
    + '<meta name="twitter:card" content="summary_large_image">'
    + '</head><body style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;margin:0;background:#fff;color:#111827">'
    + '<main style="max-width:560px;margin:0 auto;padding:16px">'
    + '<p style="font-weight:800;color:#0f7a3d;margin:4px 0 12px">SanFerGo · ' + escHtmlSrv(b.name) + '</p>'
    + '<img src="/negocio/' + b.id + '/foto" alt="' + escHtmlSrv(b.name) + '" style="width:100%;max-height:420px;object-fit:cover;border-radius:16px;display:block;background:#f3f4f6">'
    + '<h1 style="font-size:26px;margin:16px 0 4px">' + escHtmlSrv(b.name) + '</h1>'
    + (b.category ? '<p style="color:#6b7280;margin:4px 0">' + escHtmlSrv(b.category) + ' · San Fernando, Chiapas</p>' : '<p style="color:#6b7280">San Fernando, Chiapas</p>')
    + (b.description ? '<p style="color:#6b7280;line-height:1.45">' + escHtmlSrv(b.description) + '</p>' : '')
    + '<a href="' + wa + '" style="display:block;text-align:center;background:#25D366;color:#fff;font-weight:800;text-decoration:none;border-radius:14px;padding:16px;margin-top:16px;font-size:17px">Contactar por WhatsApp</a>'
    + '<a href="https://sanfernandogo.com/?negocio=' + b.id + '" style="display:block;text-align:center;color:#0f7a3d;font-weight:700;text-decoration:none;padding:14px">Ver en SanFerGo</a>'
    + '</main></body></html>';
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
  return res.end(html);
}

// ---- Archivos estáticos ----
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    let pathname = decodeURIComponent(url.pathname);
    if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' }); return res.end(); }
    if (pathname.startsWith('/api/')) return await api(req, res, pathname);
    const itemLink = pathname.match(/^\/(producto|servicio)\/(\d+)(\/foto)?$/);
    if (itemLink && req.method === 'GET') {
      if (itemLink[3]) return sendBizItemPhoto(res, itemLink[1], parseInt(itemLink[2], 10));
      return sendBizItemPage(res, itemLink[1], parseInt(itemLink[2], 10));
    }
    const bizLink = pathname.match(/^\/negocio\/(\d+)(\/foto)?$/);
    if (bizLink && req.method === 'GET') {
      if (bizLink[2]) return sendBizPhoto(res, parseInt(bizLink[1], 10));
      return sendBizPage(res, parseInt(bizLink[1], 10));
    }
    if (pathname === '/') pathname = '/index.html';
    if (pathname === '/privacidad') pathname = '/privacidad.html';
    const file = path.join(PUBLIC_DIR, pathname);
    if (!file.startsWith(PUBLIC_DIR) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('No encontrado');
    }
    const headers = { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' };
    // index.html y el manifest se sirven sin caché: así los teléfonos siempre
    // bajan la versión nueva tras cada despliegue (antes el taxímetro viejo
    // seguía apareciendo aunque /api/health ya devolvía la versión nueva).
    if (pathname === '/index.html' || pathname === '/manifest.webmanifest') headers['Cache-Control'] = 'no-cache';
    res.writeHead(200, headers);
    fs.createReadStream(file).pipe(res);
  } catch (e) {
    console.error(e);
    // Red de seguridad (v1.4.76): ningún error inesperado dentro de api()
    // puede matar el proceso — llega aquí como 500 JSON. Sin el `await`
    // de arriba este catch no veía los rechazos de api() y el proceso
    // moría (crash de Railway 2026-11-25). Si la respuesta ya salió, no
    // se vuelve a escribir (eso también tiraba).
    if (!res.headersSent) { try { send(res, 500, { ok: false, error: String(e && e.message || e) }); } catch (e2) { console.error(e2); } }
    else { try { res.end(); } catch (e2) {} }
  }
});
server.listen(PORT, () => console.log(`SanFerGo público en http://localhost:${PORT}`));
