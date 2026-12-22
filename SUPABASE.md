# Configurar Supabase para Viviendia

Viviendia usa **GitHub Pages** para servir la web y **Supabase** para los usuarios, los anuncios y las fotos.
Sin configurar Supabase, la web funciona en **modo demo**: los anuncios se guardan solo en el navegador.

## 1. Crear el proyecto

1. Entra en <https://supabase.com> → **New project**.
2. Elige un nombre (por ejemplo `viviendia`), una contraseña para la base de datos y la región **West EU** (la más cercana a España).

## 2. Crear las tablas, la seguridad y el espacio de fotos

1. En el proyecto: **SQL Editor** → **New query**.
2. Copia todo el contenido de [`supabase/schema.sql`](supabase/schema.sql), pégalo y pulsa **Run**.

Esto crea:

| Elemento | Para qué sirve | Quién puede verlo |
| --- | --- | --- |
| Tabla `listings` | Anuncios publicados | Cualquiera. Solo el dueño puede editarlo o borrarlo |
| Tabla `listing_private` | Dirección exacta y coordenadas reales | Solo el dueño del anuncio |
| Bucket `listing-photos` | Fotos de los anuncios (máx. 5 MB, JPEG/PNG/WebP) | Lectura pública. Cada usuario sube solo a su carpeta |

> Si el anunciante elige **"Mostrar solo zona aproximada"**, ni la dirección exacta ni la referencia catastral se publican, y la chincheta se desplaza unos metros.

El script se puede volver a ejecutar sin problema si cambia algo.

## 3. Inicio de sesión por enlace al correo

1. **Authentication** → **Sign In / Providers** → comprueba que **Email** está activado.
2. **Authentication** → **URL Configuration**:
   - **Site URL**: `https://kgonzalez0092.github.io/Viviendia/`
   - **Redirect URLs**: añade también `https://kgonzalez0092.github.io/Viviendia/**`
     (y `http://localhost:8000/**` si pruebas en local).

> El servidor de correo gratuito de Supabase envía pocos correos por hora. Para producción conviene
> configurar un SMTP propio en **Authentication → Emails → SMTP Settings**.

## 4. Conectar la web

1. **Project Settings** → **API** (o el botón **Connect**) y copia:
   - **Project URL**
   - **anon / publishable key**
2. Pégalos en [`config.js`](config.js):

```js
window.VIVIENDIA_CONFIG = {
  supabaseUrl: "https://xxxxxxxx.supabase.co",
  supabaseAnonKey: "eyJ... o sb_publishable_...",
  showDemoListings: true
};
```

La clave **anon / publishable** está pensada para ir en el navegador: la seguridad la ponen las
políticas del paso 2. **Nunca** pongas en `config.js` la clave **service_role / secret**.

## 5. Probar

1. Abre la web → botón **+** (Publicar) → te pedirá el correo → abre el enlace que llega.
2. Publica un anuncio con fotos: debe aparecer en **Table Editor → listings** y en **Storage → listing-photos**.
3. Abre tu anuncio: verás **"Eliminar mi anuncio"**. En anuncios de otras personas no aparece.

## Pasaporte del inmueble: revisores de documentos

Los documentos que aportan propietarios y agentes (nota simple, certificado energético, ITE, cédula) se guardan en el bucket privado `property-docs` y nunca se publican. Para que una cuenta pueda revisarlos (Oficina → Herramientas → Revisar documentos), ejecuta en el SQL Editor:

```sql
insert into public.vv_admins (user_id)
select id from auth.users where email = 'TU_EMAIL';
```

Cuando la nota simple de un inmueble está revisada, su pasaporte y sus anuncios muestran el sello «✔ Documentación revisada».

## Publicación automática en otros portales (feed XML)

En **Oficina → Herramientas → Exportar**, cada agente crea su enlace fijo con sus anuncios publicados en formato **Kyero v3**. Los portales y programas que aceptan feeds lo leen solos cada día (altas, bajas y cambios de precio).

1. Ejecuta `supabase/schema_pro.sql` (sección 18).
2. Publica la función sin verificación de JWT, porque los portales no envían cabeceras:
   `supabase functions deploy feed --no-verify-jwt`
3. Opcional: `supabase secrets set SITE_URL=https://tu-dominio/` para que los enlaces de cada anuncio apunten a tu web.

El enlace lleva un código secreto por agente; se puede pausar o cambiar desde la misma ventana.

## Moderación y verificación de anunciantes

La base de datos (sección 19) **rechaza** al publicar los precios por m² imposibles, el mismo inmueble publicado dos veces por la misma cuenta y más de 20 anuncios en 24 horas. **Marca para revisión** los anuncios del mismo inmueble publicados por otra cuenta y los que reutilizan fotos de otro anuncio.

Los anunciantes piden la insignia «✓ verificado» en **Ajustes → Verificar mi cuenta** (agentes con su número de colegiado o registro, propietarios con la nota simple). Las cuentas de `vv_admins` ven en **Ajustes → Moderación** las solicitudes pendientes y los anuncios marcados, y pueden verificarlas, darlos por buenos u ocultarlos.
