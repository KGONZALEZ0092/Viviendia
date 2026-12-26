// =====================================================================
// Configuración pública de Viviendia
// ---------------------------------------------------------------------
// Rellena supabaseUrl y supabaseAnonKey con los datos de tu proyecto:
//   Supabase → Project Settings → API (o "Connect")
//     · Project URL              → supabaseUrl
//     · anon / publishable key   → supabaseAnonKey
//
// La clave "anon" (o "publishable") está pensada para ir en el navegador:
// la seguridad la ponen las políticas de supabase/schema.sql.
// ⚠️ NUNCA pongas aquí la clave "service_role" (o "secret").
//
// Si se dejan vacíos, la web funciona en modo demo: los anuncios se
// guardan solo en este navegador.
// =====================================================================
window.VIVIENDIA_CONFIG = {
  supabaseUrl: "https://fcgxrvohfaofrzvqtsbc.supabase.co",
  supabaseAnonKey: "sb_publishable_X2LO-71W24K62CPkrElY3g_snuC14IY",

  // Mostrar los anuncios de ejemplo de Alella (marcados como "Ejemplo")
  showDemoListings: true,

  // ---- Datos del titular de la web (aviso legal y privacidad) ----
  // Obligatorios por la LSSI y el RGPD antes de abrir la web al público o cobrar.
  // ---- Avisos por email a compradores (ver AVISOS.md) ----
  // Ponlo a true cuando hayas publicado la función buyer-alerts y su programación.
  alertsEnabled: false,

  legal: {
    titular: "",      // Nombre y apellidos, o razón social
    nif: "",          // NIF / CIF
    domicilio: "",    // Dirección completa
    email: "",        // Email de contacto y para ejercer los derechos de privacidad
    registro: ""      // Solo empresas: datos del Registro Mercantil (opcional)
  },

  // ---- Planes de pago (ver PAGOS.md) ----
  // false: todas las funciones Pro están desbloqueadas para todos.
  // true: las funciones Pro piden una suscripción activa (tabla subscriptions).
  requirePlan: false,
  // Precios que se muestran en precios.html y en la Oficina (cámbialos por los tuyos)
  prices: { pro: "29 €/mes", agencia: "79 €/mes" },
  trialDays: 14,
  // Enlaces de pago de Stripe (Payment Links) y del portal de cliente
  stripe: {
    pro: "",
    agencia: "",
    portal: ""
  }
};
