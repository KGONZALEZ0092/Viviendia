// Viviendia · English version
// Translates the interface text on the fly (Spanish → English) with a dictionary and a few
// patterns for texts with numbers. Listing titles and descriptions written by advertisers are
// kept as written. Language: Ajustes → Idioma, or ?lang=en / ?lang=es in the address.
(function () {
  "use strict";
  const KEY = "viviendia_lang";
  try {
    const q = new URLSearchParams(location.search).get("lang");
    if (q === "en" || q === "es") localStorage.setItem(KEY, q);
  } catch (_) {}
  const lang = (() => { try { return localStorage.getItem(KEY) || "es"; } catch (_) { return "es"; } })();
  window.VVLang = {
    lang,
    set(l) { try { localStorage.setItem(KEY, l); } catch (_) {} const u = new URL(location.href); u.searchParams.delete("lang"); location.replace(u.toString()); },
    t: (s) => s
  };
  document.documentElement.lang = lang;
  if (lang !== "en") return;

  // ---------- Exact texts ----------
  const D = {
    // General
    "Portal Inmobiliario · Catastro · Entorno y Riesgos": "Property Portal · Land Registry · Surroundings & Risks",
    "Portal inmobiliario y datos catastrales": "Property portal and land-registry data",
    "Satélite": "Satellite", "Mapa": "Map", "Callejero": "Street map", "Inicio": "Home", "Publicar": "Sell", "Favoritos": "Favourites", "Oficina": "Office", "Data": "Data",
    "Medir distancia": "Measure distance", "Distancia": "Distance", "Área": "Area", "Haz clic en el mapa para marcar puntos.": "Click on the map to add points.",
    "Deshacer": "Undo", "Limpiar": "Clear", "Comprar": "Buy", "Alquilar": "Rent", "Viviendas": "Homes", "Casas o chalets": "Houses", "Áticos": "Penthouses", "Pisos": "Flats",
    "Locales y oficinas": "Shops and offices", "Terrenos": "Land", "Buscar": "Search", "Publica tu anuncio": "List your property", "Ocultar lista": "Hide list",
    "Filtros": "Filters", "Dibujar zona": "Draw area", "Guardar búsqueda": "Save search", "Lo que busco": "What I'm looking for", "Tipo": "Type", "Todos": "All", "Todas": "All",
    "Ordenar": "Sort", "Más recientes": "Newest", "Precio: más bajo": "Price: lowest", "Precio: más alto": "Price: highest", "€/m²: más bajo": "€/m²: lowest", "Más grandes": "Largest",
    "Encaja conmigo": "Best match for me", "Precio mínimo": "Min. price", "Precio máximo": "Max. price", "Superficie mínima (m²)": "Min. floor area (m²)", "Habitaciones": "Bedrooms",
    "Baños": "Bathrooms", "Que tenga": "Must have", "Terraza": "Terrace", "Garaje": "Garage", "Ascensor": "Lift", "Piscina": "Pool", "Trastero": "Storage room",
    "Aire acondicionado": "Air conditioning", "Quitar filtros": "Clear filters", "Ver resultados": "Show results", "Todos los tipos": "All types",
    "Precios por municipio": "Prices by town", "Para agentes": "For agents", "Privacidad": "Privacy", "Aviso legal": "Legal notice", "Ajustes": "Settings",
    "Tema": "Theme", "Automático": "Automatic", "Claro": "Light", "Oscuro": "Dark", "Automático: claro de 8:00 a 20:00 y oscuro por la noche.": "Automatic: light from 8:00 to 20:00 and dark at night.",
    "Mapa al abrir la web": "Map when the site opens", "Nombres de calles y lugares sobre el satélite": "Street and place names on the satellite view",
    "Mostrar la pantalla de bienvenida al entrar": "Show the welcome screen on start", "Instalar Viviendia como app": "Install Viviendia as an app",
    "Ábrela desde la pantalla de inicio, a pantalla completa, como una app más.": "Open it from your home screen, full screen, like any other app.", "Cómo instalarla": "How to install it",
    "Capas de Viviendia Data": "Viviendia Data layers", "La web recuerda las capas que dejas activadas.": "The site remembers the layers you leave on.", "Desactivar todas las capas": "Turn off all layers",
    "Verificar mi cuenta": "Verify my account", "Solicitar verificación": "Request verification", "Usar sin conexión": "Use offline",
    "Guarda precios, anuncios, tu cartera y las fotos de tus favoritos para consultarlos en visitas sin cobertura.": "Saves prices, listings, your portfolio and your favourites' photos so you can check them on viewings without signal.",
    "Guardar para usar sin conexión": "Save for offline use", "Moderación": "Moderation", "Solo para el equipo de Viviendia.": "Viviendia team only.", "Abrir panel": "Open panel",
    "Viviendia · datos públicos del Catastro, IGN, MITECO, INE y Ministerio de Vivienda. Las valoraciones son estimaciones orientativas.": "Viviendia · public data from the Land Registry (Catastro), IGN, MITECO, INE and the Housing Ministry. Valuations are approximate estimates.",
    "Planes para agentes": "Plans for agents", "Política de privacidad": "Privacy policy", "Idioma": "Language",
    "Ir": "Go", "Catastro": "Land Registry", "Capas": "Layers", "Prospección": "Prospecting", "Informe de zona": "Area report", "Vista 3D": "3D view", "Medir": "Measure",
    "Mostrar ficha": "Show details", "Comparador": "Comparison", "Valoración": "Valuation", "Capas del mapa": "Map layers", "Fotografía aérea": "Aerial imagery", "Ortofoto": "Orthophoto",
    "Actual (PNOA)": "Current (PNOA)", "Vuelo americano (1956-1957)": "American flight (1956-1957)", "Vuelo Nacional (1981-1986)": "National flight (1981-1986)",
    "Vuelo Interministerial (1973-1986)": "Interministerial flight (1973-1986)",
    "Vuelos históricos del IGN: del vuelo americano de 1956 a hoy. Cambia a vista Satélite si no ves la diferencia.": "Historic IGN flights, from the 1956 American flight to today. Switch to Satellite view if you can't see the difference.",
    "Riesgos": "Risks", "Inundable fluvial · 10 años": "River flooding · 10 years", "Alta probabilidad": "High probability", "Inundable fluvial · 100 años": "River flooding · 100 years",
    "Probabilidad media": "Medium probability", "Inundable fluvial · 500 años": "River flooding · 500 years", "Baja probabilidad": "Low probability",
    "Inundación costera · 100 años": "Coastal flooding · 100 years", "Marina": "Coastal", "Potencial de radón": "Radon potential", "CSN · percentil 90 en edificios": "CSN · 90th percentile in buildings",
    "Ruido (mapa europeo, cobertura parcial)": "Noise (European map, partial coverage)", "Ruido del tráfico (Lden)": "Road traffic noise (Lden)",
    "Carreteras y calles · Agencia Europea de Medio Ambiente": "Roads and streets · European Environment Agency", "Ruido del ferrocarril (Lden)": "Railway noise (Lden)",
    "Agencia Europea de Medio Ambiente": "European Environment Agency", "Ruido de aeropuertos (Lden)": "Airport noise (Lden)", "Mercado": "Market",
    "Precio del alquiler (€/m²/mes)": "Rent price (€/m²/month)", "Índice del Ministerio por sección censal · visible al acercarte": "Ministry index by census tract · visible when zoomed in",
    "Precio de la vivienda (€/m²)": "Home price (€/m²)", "Valor tasado oficial (> 25.000 hab.) y estimación para el resto": "Official appraised value (> 25,000 inhab.) and an estimate elsewhere",
    "Medio natural (toda España)": "Natural areas (all of Spain)", "ZEC y ZEPA · Agencia Europea de Medio Ambiente": "SAC and SPA · European Environment Agency",
    "Medio natural (Cataluña)": "Natural areas (Catalonia)", "Red Natura 2000 (detalle)": "Natura 2000 network (detail)", "ZEC y ZEPA": "SAC and SPA", "Red Natura 2000": "Natura 2000 network",
    "Espacios PEIN": "PEIN areas", "Plan de espacios de interés natural": "Plan of areas of natural interest", "Parques naturales (Diputació)": "Natural parks (Diputació)",
    "Provincia de Barcelona": "Province of Barcelona", "Urbanismo (toda España)": "Zoning (all of Spain)", "Clasificación del suelo": "Land classification",
    "Sistema de Información Urbana": "Urban Information System", "Urbanismo (provincia de Barcelona)": "Zoning (province of Barcelona)", "Mapa Urbanístico de Catalunya": "Catalonia Zoning Map",
    "Calificación del suelo": "Land-use zoning", "Zonas y sistemas": "Zones and systems", "Edificios": "Buildings", "Antigüedad de los edificios": "Building age",
    "Campo y relieve": "Countryside and terrain", "SIGPAC · recintos": "SIGPAC · farm plots", "Visible al acercarte": "Visible when zoomed in", "Curvas de nivel": "Contour lines",
    "Radón (P90, Bq/m³)": "Radon (P90, Bq/m³)", "Valor de la vivienda (€/m²). Borde continuo: dato oficial · discontinuo: estimación · muy tenue: media provincial": "Home value (€/m²). Solid border: official figure · dashed: estimate · faint: provincial average",
    "Alquiler, mediana (€/m² al mes)": "Rent, median (€/m² per month)", "Acércate al mapa para ver las secciones censales.": "Zoom in to see the census tracts.",
    "Ruido Lden (día-tarde-noche). En España solo hay datos de algunas ciudades y grandes ejes.": "Noise Lden (day-evening-night). In Spain there is only data for some cities and major roads.",
    "Opacidad de las capas": "Layer opacity",
    // Data ficha
    "Datos públicos del inmueble (Catastro)": "Public property data (Land Registry)", "Datos públicos del inmueble": "Public property data",
    "Pincha sobre una parcela del mapa o busca una dirección, referencia catastral o coordenadas.": "Tap a plot on the map or search for an address, cadastral reference or coordinates.",
    "Referencia catastral de la parcela": "Cadastral reference of the plot", "Pincha una parcela en el mapa": "Tap a plot on the map", "Pasaporte": "Passport",
    "Dirección catastral": "Cadastral address", "Municipio / Provincia": "Town / Province", "Clase": "Class", "Superficie de la parcela": "Plot area", "Superficie construida": "Built area",
    "Año de construcción": "Year built", "Uso principal": "Main use", "Inmuebles / viviendas": "Units / dwellings", "Plantas": "Floors", "Coordenadas": "Coordinates",
    "Certificado energético": "Energy certificate", "Registro oficial": "Official register", "Documentos y trámites": "Documents and paperwork", "Consultar registro": "Check register",
    "Informe PDF": "PDF report", "Descargar ficha": "Download sheet", "Nota simple": "Land Registry extract", "Registro Propiedad": "Property Registry", "Comparar": "Compare",
    "Fotos antiguas": "Old photos", "Fotos aéreas antiguas": "Old aerial photos", "Comparar con hoy": "Compare with today", "Pantalla completa": "Full screen",
    "Hoy": "Today", "Vuelo anterior": "Previous flight", "Vuelo siguiente": "Next flight", "Arrastra para comparar": "Drag to compare", "Año del vuelo": "Flight year",
    "Comprobando qué vuelos hay en esta zona…": "Checking which flights cover this area…",
    "Ortofotos históricas del IGN. No todos los años tienen vuelo en todas las zonas; los que no tienen imagen aquí se saltan.": "Historical orthophotos from the IGN (Spain's national mapping agency). Not every year has a flight over every area; years without imagery here are skipped.",
    "Vuelo americano (1956-1957)": "American flight (1956-1957)", "Vuelo interministerial (1973-1986)": "Interministerial flight (1973-1986)", "Vuelo nacional (1981-1986)": "National flight (1981-1986)",
    "Ver las fotos a pantalla completa": "View photos full screen", "Idioma de la traducción": "Translation language", "Compartir": "Share", "Compartir el anuncio": "Share listing", "Más opciones para compartir": "More sharing options", "Más opciones": "More options", "Copiar enlace": "Copy link", "Más": "More", "Enlace del anuncio copiado": "Listing link copied",
    "Enlace al mapa": "Map link", "Vista 3D y sol": "3D view and sun", "Calculadoras": "Calculators", "Guardar en cartera": "Save to portfolio", "Compartir ficha": "Share sheet",
    "Fachada": "Façade", "Foto del Catastro": "Land Registry photo", "Inmuebles de la parcela": "Units on the plot", "Pulsa un inmueble para ver sus construcciones.": "Tap a unit to see its buildings.",
    "Construcciones": "Buildings", "Haz clic sobre una parcela en el mapa para ver sus construcciones.": "Click a plot on the map to see its buildings.", "Cultivos (subparcelas)": "Crops (sub-plots)",
    "Afecciones y terreno": "Constraints and terrain", "Pincha en el mapa para comprobar inundabilidad, espacios protegidos, SIGPAC y altitud.": "Tap the map to check flooding, protected areas, SIGPAC and altitude.",
    "Urbanismo": "Zoning", "Clasificación del suelo y planeamiento vigente (toda España; calificación detallada en la provincia de Barcelona).": "Land classification and current planning (all of Spain; detailed zoning in the province of Barcelona).",
    "Precio de la zona y datos del INE": "Area prices and INE statistics", "Pincha en el mapa para ver el precio medio de la zona.": "Tap the map to see the average price of the area.",
    "IBI e inspección técnica (ITE)": "Property tax (IBI) and building inspection (ITE)", "Pincha en el mapa para calcular el IBI y ver si el edificio necesita la ITE.": "Tap the map to estimate the property tax and check whether the building needs an inspection.",
    "Rentabilidad y estimación rápida": "Yield and quick estimate", "Selecciona una parcela": "Select a plot", "Precio €/m² de la zona": "Area price €/m²", "Alquiler mensual est.": "Est. monthly rent",
    "Normativa urbanística y planeamiento: contrastar PGOU / POUM municipal y coeficientes de edificabilidad en la Sede Electrónica del Catastro.": "Zoning rules and planning: check the town plan (PGOU / POUM) and building ratios at the Land Registry e-office.",
    "Entorno y servicios a pie": "Surroundings and services on foot", "Selecciona una parcela para ver los servicios cercanos.": "Select a plot to see nearby services.",
    "Distancias clave y conectividad": "Key distances and connections", "En línea recta": "As the crow flies", "Viviendia Data · Valoración y Comparador": "Viviendia Data · Valuation and comparison",
    "Superficie const. (m²)": "Built area (m²)", "Precio medio zona (€/m²)": "Area average price (€/m²)", "Estado conservación": "Condition", "Nuevo o reformado (+12 %)": "New or renovated (+12 %)",
    "Buen estado": "Good condition", "A reformar (−14 %)": "Needs renovation (−14 %)", "Extras (garaje/terraza)": "Extras (garage/terrace)", "Sin extras": "No extras",
    "Terraza o garaje (+6 %)": "Terrace or garage (+6 %)", "Ambos y ascensor (+12 %)": "Both and lift (+12 %)", "Valor de mercado estimado": "Estimated market value",
    "Introduce la superficie": "Enter the floor area", "+ Guardar en comparador": "+ Save to comparison", "Restablecer": "Reset", "Inmuebles guardados": "Saved properties",
    "Foto 1": "Photo 1", "Salir de pantalla completa": "Exit full screen", "Entrar a Viviendia": "Enter Viviendia", "Alternar entre Viviendia y Viviendia Data": "Switch between Viviendia and Viviendia Data",
    "Mensajes con anunciantes y compradores": "Messages with advertisers and buyers", "Mensajes": "Messages", "Ajustes: tema, mapa y preferencias": "Settings: theme, map and preferences",
    "Mi ubicación": "My location", "Centrar en mi ubicación": "Centre on my location", "Acercar": "Zoom in", "Alejar": "Zoom out", "Cambiar entre Satélite y Mapa": "Switch between Satellite and Map",
    "Vista del mapa: satélite o callejero": "Map view: satellite or street map", "Tipo de medición": "Measurement type", "Tipo de inmueble": "Property type",
    "Calle, municipio o zona (ej. Alella)": "Street, town or area (e.g. Alella)", "Obtener ubicación y centrar en el mapa": "Get my location and centre the map",
    "Resultados de la búsqueda": "Search results", "Operación": "Operation", "Buscar otra zona (ej. Córdoba)": "Search another area (e.g. Córdoba)", "Buscar zona": "Search area",
    "Dibuja en el mapa la zona exacta donde buscas": "Draw on the map the exact area you're looking in", "Guarda esta búsqueda y te avisamos de los anuncios nuevos": "Save this search and we'll alert you to new listings",
    "Dinos qué buscas y te marcamos cuánto encaja cada anuncio": "Tell us what you want and we'll score how well each listing fits", "Sin mínimo": "No minimum", "Sin máximo": "No maximum",
    "Cualquiera": "Any", "Cerrar": "Close", "Navegación inferior": "Bottom navigation", "Buscar en mapa": "Search on map", "Publicar anuncio": "List a property",
    "Oficina: cartera, compradores, prospección y calculadoras": "Office: portfolio, buyers, prospecting and calculators", "Oficina del agente": "Agent's office", "Buscar y capas": "Search and layers",
    "Dirección, referencia catastral o coordenadas...": "Address, cadastral reference or coordinates...", "Cerrar capas": "Close layers", "Ocultar la ficha": "Hide the sheet",
    "Copiar referencia catastral": "Copy cadastral reference", "Pasaporte del inmueble: documentación, riesgos, IBI e historial": "Property passport: documents, risks, property tax and history",
    "Pasaporte del inmueble": "Property passport", "Copia el enlace a este punto del visor": "Copy the link to this point", "Distancias en línea recta desde el punto": "Straight-line distances from the point",
    "Calculadora de valoración Viviendia Data": "Viviendia Data valuation calculator", "Ej. 95": "e.g. 95", "Ej. 2.850": "e.g. 2,850", "Vuelve a los datos de la parcela seleccionada": "Back to the selected plot",
    "Iniciar sesión": "Sign in", "Vista a pantalla completa de la fotografía": "Full-screen photo", "Foto anterior": "Previous photo", "Foto siguiente": "Next photo",
    // Search results
    "En la zona visible del mapa": "In the visible map area", "Ejemplo": "Example", "En mercado": "Market price", "Sobre mercado": "Above market", "Bajo mercado": "Below market",
    // Listing
    "Pantalla completa": "Full screen", "Favorito": "Favourite", "Guardado": "Saved", "Avisar si baja": "Price-drop alert", "Siguiendo": "Following", "Añadido": "Added",
    "Análisis Viviendia": "Viviendia analysis", "Precio": "Price", "En precio de mercado": "At market price", "Por debajo del mercado": "Below market", "Por encima del mercado": "Above market",
    "Comprobación con el Catastro": "Land Registry check", "Riesgos del entorno": "Surrounding risks", "Inundabilidad": "Flooding", "No disponible ahora mismo": "Not available right now",
    "Radón": "Radon", "Ruido": "Noise", "Espacios protegidos": "Protected areas", "Sin avisos": "No warnings",
    "El anuncio declara menos metros que el Catastro: puede ser superficie útil frente a construida. Pregunta cuál es.": "The listing states fewer m² than the Land Registry: it may be usable vs. built area. Ask which it is.",
    "ITE (informe IITE) · Decreto 67/2015 de Cataluña": "ITE (IITE report) · Catalan Decree 67/2015", "Generalitat: ITE e IITE": "Generalitat: ITE and IITE",
    "Coste real de vivir aquí": "Real cost of living here", "IBI (estimado)": "Property tax (estimate)", "Seguro de hogar (aprox.)": "Home insurance (approx.)", "Comunidad (€/mes)": "Community fees (€/month)",
    "¿Cuánto tardarías al trabajo?": "How long would your commute be?", "Calcular": "Calculate", "Se guarda solo en este navegador.": "Saved only in this browser.",
    "Características": "Features", "Casa o chalet": "House", "Parcela": "Plot", "Planta": "Floor", "No": "No", "Sí": "Yes", "Estado": "Condition", "Orientación": "Orientation",
    "Norte": "North", "Noreste": "North-east", "Este": "East", "Sur-este": "South-east", "Sureste": "South-east", "Sur": "South", "Sur-oeste": "South-west", "Suroeste": "South-west", "Oeste": "West", "Noroeste": "North-west",
    "Calefacción": "Heating", "Gastos de comunidad": "Community fees", "Sin comunidad": "No community fees", "Amueblado": "Furnished", "Admite mascotas": "Pets allowed", "Equipamiento": "Amenities",
    "Jardín": "Garden", "Armarios empotrados": "Built-in wardrobes", "Chimenea": "Fireplace", "Vistas al mar": "Sea views", "Exterior": "Exterior", "Balcón": "Balcony", "Accesible": "Accessible",
    "Obra nueva": "New build", "Reformado": "Renovated", "A reformar": "Needs renovation", "Para reformar": "Needs renovation", "Vistas a la montaña": "Mountain views", "Calefacción central": "Central heating",
    "Hipoteca:": "Mortgage:", "al mes": "per month", "· impuestos y gastos:": "· taxes and costs:", "(calcula la tuya)": "(work out yours)", "Cuota mensual": "Monthly payment",
    "Entrada": "Deposit", "Plazo": "Term", "Interés anual": "Annual interest", "Segunda mano · ITP": "Resale · ITP", "Obra nueva · IVA": "New build · VAT", "Hipoteca": "Mortgage",
    "Préstamo": "Loan", "Intereses totales": "Total interest", "Ingresos recomendados (cuota ≤ 35 %)": "Recommended income (payment ≤ 35 %)", "Impuestos y gastos de compra": "Purchase taxes and costs",
    "Notaría (aprox.)": "Notary (approx.)", "Registro de la Propiedad (aprox.)": "Land Registry (approx.)", "Gestoría (aprox.)": "Agency fees (approx.)", "Tasación (aprox.)": "Appraisal (approx.)",
    "Total impuestos y gastos": "Total taxes and costs", "Ahorro necesario": "Savings needed", "entrada + impuestos + gastos": "deposit + taxes + costs", "Coste total": "Total cost",
    "precio + gastos + intereses": "price + costs + interest", "Abrir en grande (hipoteca, gastos y rentabilidad)": "Open full size (mortgage, costs and yield)",
    "Analizar en Viviendia Data": "Analyse in Viviendia Data", "Contactar": "Contact", "Contactar anunciante": "Contact advertiser", "Calcular hipoteca y gastos": "Mortgage and costs calculator",
    "Modo presentación (para enseñar en una visita)": "Presentation mode (to show on a viewing)", "Anuncio de ejemplo: los datos no son reales.": "Example listing: the data is not real.",
    "Historial": "History", "Fecha de publicación: —": "Listing date: —", "Anterior": "Previous", "Siguiente": "Next",
    "Anuncio de ejemplo: visitas de este navegador; en los anuncios reales se cuentan todas.": "Example listing: visits from this browser; real listings count all of them.",
    "Dirección de tu trabajo o estudios": "Your work or school address", "Entrada en porcentaje": "Deposit as a percentage", "Años": "Years", "Tipo de vivienda": "Home type", "Comunidad autónoma": "Region",
    "Cataluña": "Catalonia", "Comunidad de Madrid": "Community of Madrid", "Comunitat Valenciana": "Valencian Community", "Región de Murcia": "Region of Murcia", "País Vasco": "Basque Country",
    "Andalucía": "Andalusia", "Aragón": "Aragon", "Illes Balears": "Balearic Islands", "Canarias": "Canary Islands", "Castilla y León": "Castile and León", "Castilla-La Mancha": "Castile-La Mancha",
    // Presentation
    "La vivienda": "The home", "Superficie": "Floor area", "Año": "Year", "Precio frente a la zona": "Price vs. the area", "Esta vivienda": "This home", "Referencia": "Reference",
    "Diferencia": "Difference", "Más barato": "Cheaper", "En la media": "Average", "Más caro": "More expensive", "En línea con la zona": "In line with the area",
    "Por debajo de lo habitual en la zona": "Below what is usual in the area", "Algo por encima de la zona": "Somewhat above the area", "Claramente por encima de la zona": "Clearly above the area",
    "Estimación orientativa con datos oficiales y anuncios de Viviendia; no es una tasación.": "Approximate estimate from official data and Viviendia listings; not an appraisal.",
    "Coste al mes": "Monthly cost", "IBI estimado": "Estimated property tax", "IBI": "Property tax (IBI)", "Comunidad": "Community fees", "No indicada": "Not stated", "Total aproximado al mes": "Approximate monthly total",
    "Entorno y riesgos": "Surroundings and risks", "Datos oficiales (MITECO, CSN, Agencia Europea de Medio Ambiente, Catastro y urbanismo). Orientativo.": "Official data (MITECO, CSN, European Environment Agency, Land Registry and zoning). Approximate.",
    "¿Te interesa?": "Interested?", "Escanea el código para guardar este anuncio en tu móvil, con todas las fotos y el análisis de la zona.": "Scan the code to save this listing on your phone, with all the photos and the area analysis.",
    "Modo presentación": "Presentation mode", "Salir de la presentación": "Exit presentation", "Comparando con los datos de la zona…": "Comparing with area data…", "Calculando…": "Calculating…",
    "Consultando datos oficiales…": "Checking official data…", "No hay datos de riesgos disponibles ahora mismo.": "No risk data available right now.",
    // Fit
    "Te marcamos en cada anuncio cuánto encaja contigo": "We score how well each listing fits you", "Presupuesto máximo (€)": "Maximum budget (€)", "Alquiler máximo (€/mes)": "Maximum rent (€/month)",
    "Habitaciones mínimas": "Min. bedrooms", "Baños mínimos": "Min. bathrooms", "Piso": "Flat", "Ático": "Penthouse", "Imprescindible": "Must-have", "Visita virtual": "Virtual tour",
    "El entorno (se comprueba al abrir cada anuncio)": "The surroundings (checked when each listing opens)", "Que no sea zona inundable": "Not in a flood zone", "Que no sea ruidoso": "Not noisy",
    "Bajo riesgo de radón": "Low radon risk", "Que no esté caro para su zona": "Not expensive for its area", "Guardar y ordenar los anuncios": "Save and sort listings",
    "¿Dónde me llega el presupuesto?": "Where can I afford?",
    // Data values
    "Urbana": "Urban", "Rústica": "Rural", "Residencial": "Residential", "Vivienda": "Dwelling", "Industrial": "Industrial", "Oficinas": "Offices", "Comercial": "Commercial",
    "Almacén-Estacionamiento": "Storage/parking", "Deportivo": "Sports", "Ocio y Hostelería": "Leisure and hospitality", "Suelo sin edificar": "Undeveloped land",
    "El registro de certificados no responde ahora mismo.": "The certificate register is not responding right now.", "Reintentar": "Retry",
    "A cuántos minutos": "How many minutes away", "Isócronas · OpenStreetMap": "Isochrones · OpenStreetMap", "A pie": "Walking", "En bici": "Cycling", "En coche": "Driving",
    "El servicio de isócronas no responde ahora mismo.": "The isochrone service is not responding right now.", "Ver en el mapa": "Show on map", "Quitar del mapa": "Remove from map",
    "Comparables en el mapa": "Comparables on the map", "Anuncios a menos de 2 km": "Listings within 2 km", "Venta": "Sale", "Alquiler": "Rent",
    "Verde: más barato que el valor de la zona; rojo: más caro. Estimación orientativa, no es una tasación.": "Green: cheaper than the area value; red: more expensive. Approximate estimate, not an appraisal.",
    "Mostrar en el mapa": "Show on the map", "Ficha en la Sede": "Sheet at the e-office", "Cartografía": "Mapping", "Consulta descriptiva": "Descriptive record",
    "Inundable (ríos)": "Flooding (rivers)", "Inundable (costa)": "Flooding (coast)", "Radón · zona CTE": "Radon · CTE zone", "Potencial de radón (CSN)": "Radon potential (CSN)", "Ruido (Lden)": "Noise (Lden)",
    "No aplica (suelo urbano)": "Not applicable (urban land)", "Altitud": "Altitude", "Planeamiento": "Planning", "Valor estimado": "Estimated value", "Media provincial": "Provincial average",
    "Valor aproximado": "Approximate value", "Alquiler pisos": "Rent (flats)", "Alquiler casas": "Rent (houses)", "Renta mensual típica": "Typical monthly rent", "Variación del alquiler": "Rent change",
    "Media del municipio": "Town average", "Alquiler estimado": "Estimated rent", "Rentabilidad bruta": "Gross yield", "Renta media del barrio (INE)": "Average income in the neighbourhood (INE)",
    "Renta media por hogar (INE)": "Average household income (INE)", "Renta media por persona (INE)": "Average income per person (INE)", "Evolución del valor tasado (€/m²)": "Appraised value trend (€/m²)",
    "5 años": "5 years", "10 años": "10 years", "Todo": "All", "Ver los datos en tabla": "View data as a table", "España": "Spain", "Valor del último trimestre disponible de cada año.": "Value for the last available quarter of each year.",
    "Tipo del IBI urbano": "Urban property tax rate", "Última revisión catastral": "Last cadastral revaluation", "Valor catastral estimado": "Estimated cadastral value",
    "¿Sabes el valor catastral? (viene en el recibo del IBI)": "Do you know the cadastral value? (it's on the property tax bill)", "Inspección técnica": "Building inspection",
    "No disponible": "Not available", "El servicio de lugares (ArcGIS) no responde ahora mismo: no se puede calcular el entorno.": "The places service (ArcGIS) is not responding: the surroundings can't be calculated.",
    "Transporte": "Transport", "Educación": "Education", "Salud / Farmacia": "Health / Pharmacy", "Supermercados": "Supermarkets", "Restauración": "Food and drink", "Parques": "Parks",
    "No encontrado a menos de 5 km": "Not found within 5 km", "Estación de tren / Cercanías": "Train station", "bandera azul": "blue flag", "Acceso a vía principal": "Main road access",
    "Sin enlace a menos de 5 km": "No junction within 5 km", "Hospital": "Hospital", "Farmacia": "Pharmacy", "Aeropuerto": "Airport", "Gasolinera": "Petrol station", "Banco / cajero": "Bank / ATM",
    "Comisaría / policía": "Police station", "Playa más cercana": "Nearest beach", "Descargar el contorno de la parcela": "Download the plot outline", "Periodo": "Period",
    "Evolución del valor tasado en €/m²": "Appraised value trend in €/m²", "p. ej. 145.000": "e.g. 145,000",
    // 3D
    "Vista 3D · sol y sombras": "3D view · sun and shadows", "Cargando el visor 3D…": "Loading the 3D viewer…", "Sol y sombras": "Sun and shadows", "Más": "More", "Minimizar": "Minimise",
    "Hoy": "Today", "Verano (21 jun)": "Summer (21 Jun)", "Equinoccio": "Equinox", "Invierno (21 dic)": "Winter (21 Dec)", "Sol": "Sun", "Parcela al sol ahora": "Plot in the sun now",
    "Horas de sol en la cubierta": "Hours of sun on the roof", "Horas de sol en la parcela (suelo)": "Hours of sun on the plot (ground)", "Parcela seleccionada": "Selected plot",
    "Otros edificios": "Other buildings", "Árboles": "Trees", "Sombra": "Shadow", "Sombras": "Shadows", "Relieve": "Terrain", "Cerrar la vista 3D": "Close the 3D view", "Fecha": "Date",
    "Reproducir el día": "Play the day", "Hora del día": "Time of day",
    "Alturas aproximadas: 3 m por planta según el Catastro. Las sombras se calculan sobre terreno plano: son orientativas.": "Approximate heights: 3 m per floor according to the Land Registry. Shadows are calculated on flat ground: they are approximate.",
    // Publish
    "Publica tu anuncio en Viviendia": "List your property on Viviendia", "Modo demo: el anuncio se guardará solo en este navegador.": "Demo mode: the listing will only be saved in this browser.",
    "1. Operación y tipo de inmueble": "1. Operation and property type", "Vender": "Sell", "Local o nave": "Shop or warehouse", "Terreno": "Land", "2. Ubicación y privacidad": "2. Location and privacy",
    "Calle, número y municipio": "Street, number and town", "Mostrar solo zona aproximada": "Show approximate area only", "Mostrar dirección exacta": "Show exact address",
    "3. Precio, superficie y distribución": "3. Price, size and layout", "Precio (€ o €/mes)": "Price (€ or €/month)", "Superficie construida (m²)": "Built area (m²)", "En trámite": "In progress",
    "Parcela (m², casas y terrenos)": "Plot (m², houses and land)", "4. Fotografías y descripción": "4. Photos and description", "Añade fotos desde tu dispositivo": "Add photos from your device",
    "Subir fotos": "Upload photos", "Visita virtual (opcional)": "Virtual tour (optional)", "Vídeo del inmueble o recorrido 360°. Se verá dentro del anuncio.": "Property video or 360° tour. It will show inside the listing.",
    "Título del anuncio": "Listing title", "Descripción": "Description", "Redactar con los datos": "Write from the data", "Publicar anuncio ahora": "Publish listing now",
    "El borrador usa solo datos que tienes aquí: revísalo y añade lo que no se ve en los datos (reformas, orientación, vistas…).": "The draft only uses data you have here: review it and add what the data doesn't show (renovations, orientation, views…).",
    "Ej. Avinguda Gaietana, 50, Alella": "e.g. Avinguda Gaietana, 50, Alella", "Ej. 3.ª, bajo, ático, casa": "e.g. 3rd, ground, penthouse, house", "Ej. 1998": "e.g. 1998",
    "Ej. Gas natural, radiadores": "e.g. Natural gas, radiators", "Ej. 60": "e.g. 60", "Enlace de YouTube, Vimeo, Matterport, Kuula o Momento360": "YouTube, Vimeo, Matterport, Kuula or Momento360 link",
    "Ej. Piso luminoso con terraza y vistas en Alella": "e.g. Bright flat with terrace and views in Alella", "Describe orientación, reforma, entorno, transporte...": "Describe orientation, renovation, surroundings, transport...",
    "Redacta un borrador con los datos del formulario y, si coinciden, los del Catastro y el entorno": "Writes a draft from the form data and, if they match, the Land Registry and surroundings",
    "Aún no has guardado ningún inmueble en favoritos. Pulsa en cualquier pin del mapa y guárdalo con": "You haven't saved any favourites yet. Tap any pin on the map and save it with",
    // Login
    "Accede a Viviendia": "Sign in to Viviendia", "Correo electrónico": "Email", "Enviarme el enlace": "Send me the link", "Enviando...": "Sending...", "Escribe un correo válido.": "Enter a valid email.",
    "Te enviaremos un enlace de acceso a tu correo. Sin contraseñas.": "We'll email you a sign-in link. No passwords.", "tu@correo.com": "you@email.com", "Cerrar sesión": "Sign out",
    // Zone report and prospecting
    "Dibuja la zona con el dedo o el ratón": "Draw the area with your finger or the mouse", "Descargar informe PDF": "Download PDF report", "Dibujar otra zona": "Draw another area",
    "Quitar la zona del mapa": "Remove the area from the map", "Cancelar": "Cancel", "Guardar": "Save", "Aceptar": "OK", "Eliminar": "Delete", "Editar": "Edit", "Volver": "Back",
    "Guardar en comparador": "Save to comparison", "impuestos y gastos": "taxes and costs", "sección censal": "census tract", "bandera azul": "blue flag",
    "Insignia «": "«", "verificado» en tus anuncios para agentes y propietarios.": "verified» badge on your listings, for agents and owners.",
    "Aún no has guardado inmuebles. Pincha una parcela y pulsa «": "You haven't saved any properties yet. Tap a plot and press «", "Comparar» en la ficha.": "Compare» on the sheet.",
    "Año de construcción del Catastro · visible al acercarte · Antes de 1900, 1900–1939, 1940–1959, 1960–1979, 1980–1999, 2000–2009, Desde 2010": "Year built from the Land Registry · visible when zoomed in · Before 1900, 1900–1939, 1940–1959, 1960–1979, 1980–1999, 2000–2009, Since 2010",
    "Vivienda Unifamiliar": "Detached dwelling", "Vivienda Colectiva": "Apartment building", "Anejos De Vivienda Y Locales En Estructura": "Dwelling annexes and premises in the structure",
    "Deportes Aire Libre": "Outdoor sports", "Aparcamiento": "Parking", "Almacén": "Storage", "Comercio": "Retail", "Piscina Descubierta": "Outdoor pool", "Porches 100%": "Porches 100%",
    "Elementos Comunes": "Common areas", "Oficina": "Office", "Gas natural": "Natural gas", "Suelo radiante": "Underfloor heating",
    "Sin zona: el municipio no está en el Apéndice B, el CTE no exige medidas específicas": "No zone: the town is not in Appendix B, the CTE requires no specific measures",
    "Zona I: en obra nueva y algunas reformas el CTE exige una barrera de protección frente al radón": "Zone I: in new builds and some renovations the CTE requires a radon barrier",
    "Zona II: el CTE exige barrera de protección y además un espacio de contención ventilado o un sistema de despresurización del terreno": "Zone II: the CTE requires a radon barrier plus a ventilated containment space or a soil depressurisation system",
    "Traducir el anuncio a": "Translate the listing into", "Idioma de la traducción": "Translation language", "Traducir": "Translate", "Ver original": "Show original",
    "Traducción automática": "Automatic translation", "Traduciendo…": "Translating…", "traductor del navegador": "browser translator",
    "Se ha agotado la traducción gratuita de hoy.": "Today's free translations have run out.", "El servicio de traducción no responde ahora mismo.": "The translation service is not responding right now.",
    "Abrir en Google Traductor": "Open in Google Translate",
    "Cargando…": "Loading…", "Cargando...": "Loading...", "Enlace copiado": "Link copied", "Referencia copiada": "Reference copied", "Copiar": "Copy", "Compartir": "Share"
  };
  const NORM = new Map();
  for (const [k, v] of Object.entries(D)) NORM.set(k.replace(/\s+/g, " ").trim(), v);

  // ---------- Texts with numbers or names ----------
  const pl = (n, one, many) => (String(n).replace(/\D/g, "") === "1" ? one : many);
  const RULES = [
    [/^(\d+) vuelos con imagen en esta zona$/, "$1 flights with imagery in this area"],
    [/^(\d+) anuncios? en venta$/, (m, n) => `${n} ${pl(n, "listing", "listings")} for sale`],
    [/^(\d+) anuncios? en alquiler$/, (m, n) => `${n} ${pl(n, "listing", "listings")} for rent`],
    [/^(\d+) anuncios?$/, (m, n) => `${n} ${pl(n, "listing", "listings")}`],
    [/^(\d+) anuncios? · mediana$/, (m, n) => `${n} ${pl(n, "listing", "listings")} · median`],
    [/^([+\-−]?[\d.,]+ %) frente a la referencia: (.+)$/, (m, a, b) => `${a} vs. reference: ${tr(b)}`],
    [/^valor estimado de (.+)$/, "estimated value of $1"],
    [/^(Venta|En venta) · (.+)$/, (m, a, b) => `For sale · ${tr(b)}`],
    [/^(Alquiler|En alquiler) · (.+)$/, (m, a, b) => `For rent · ${tr(b)}`],
    [/^Zona (?!(?:I|II) del CTE)(.+)$/, "Area $1"],
    [/^Foto (\d+)$/, "Photo $1"], [/^Diapositiva (\d+)$/, "Slide $1"], [/^Inmueble (\d+)$/, "Unit $1"],
    [/^(\d+) inmuebles? · (\d+) viviendas?$/, (m, a, b) => `${a} ${pl(a, "unit", "units")} · ${b} ${pl(b, "dwelling", "dwellings")}`],
    [/^(\d+) sobre rasante · (\d+) bajo rasante$/, "$1 above ground · $2 below ground"],
    [/^(\d+) \(construcción\) · (\d+) \(antigüedad catastral\)$/, "$1 (built) · $2 (cadastral age)"],
    [/^Tus inmuebles favoritos \((\d+)\)$/, "Your favourite properties ($1)"],
    [/^(\d+) visitas?$/, (m, n) => `${n} ${pl(n, "visit", "visits")}`],
    [/^(\d+|—) contactos?$/, (m, n) => `${n} ${pl(n, "contact", "contacts")}`],
    [/^(\d+) puntos? de atención$/, (m, n) => `${n} ${pl(n, "point", "points")} of concern`],
    [/^(\d+) cosas? a revisar$/, (m, n) => `${n} ${pl(n, "thing", "things")} to check`],
    [/^(\d+) avisos?$/, (m, n) => `${n} ${pl(n, "warning", "warnings")}`],
    [/^(\d+) registros?$/, (m, n) => `${n} ${pl(n, "record", "records")}`],
    [/^Hipoteca \(([\d,]+) % de entrada, ([\d,]+) %, (\d+) años\)$/, "Mortgage ($1 % deposit, $2 %, $3 years)"],
    [/^Hipoteca \(([\d,]+) % de entrada, (\d+) años al ([\d,]+) %\)$/, "Mortgage ($1 % deposit, $2 years at $3 %)"],
    [/^(\d+) años al ([\d,]+) % · (\d+) cuotas$/, "$1 years at $2 % · $3 payments"],
    [/^\(anunciado: (.+)\)$/, "(listed: $1)"],
    [/^Entrada necesaria: ([^,]+), más impuestos y gastos de compra.*$/, "Deposit needed: $1, plus purchase taxes and costs (use the listing's mortgage calculator)."],
    [/^Inspección técnica del edificio: (.+)$/, (m, a) => `Building inspection: ${tr(a)}`],
    [/^No obligatoria todavía: el edificio tiene (\d+) años y le tocará en (\d+)$/, "Not required yet: the building is $1 years old and is due in $2"],
    [/^IBI ≈ (.+?) al año \((.+?)\), unos (.+?) al mes$/, "Property tax ≈ $1 per year ($2), about $3 per month"],
    [/^Superficie: el anuncio dice (.+?) y el Catastro (.+?) construidos \((.+)\)$/, "Floor area: the listing says $1 and the Land Registry $2 built ($3)"],
    [/^Uso en el Catastro: (.+)$/, (m, a) => `Use in the Land Registry: ${tr(a)}`],
    [/^Año de construcción: (.+)$/, "Year built: $1"],
    [/^Parcela: (.+) de suelo$/, "Plot: $1 of land"],
    [/^Referencia catastral (\S+)\. Datos públicos del Catastro.*$/, "Cadastral reference $1. Public Land Registry data: it doesn't include owners or charges (for that, get a Land Registry extract)."],
    [/^(.+?) frente a (.+?) \(([+\-−]?[\d.,]+ %)\)$/, "$1 vs. $2 ($3)"],
    [/^Frente al valor de la zona \((.+)\)$/, "Compared with the area value ($1)"],
    [/^Valor con comparables \((.+)\)$/, "Value from comparables ($1)"],
    [/^Referencia: (.+?)\. Los precios de oferta.*$/, (m, a) => `Reference: ${tr(a)}. Asking prices are usually somewhat above the average appraised value, so the margin is wide.`],
    [/^Zona (I|II) del CTE · potencial (.+)$/, (m, z, p) => `CTE zone ${z} · ${tr("potencial " + p)}`],
    [/^potencial (bajo|medio|medio-alto|alto|muy alto) \((.+)\)$/, (m, l, r) => `${{ bajo: "low", medio: "medium", "medio-alto": "medium-high", alto: "high", "muy alto": "very high" }[l]} potential (${r})`],
    [/^(Bajo|Medio|Medio-alto|Alto|Muy alto) · (.+?) \(percentil 90 de las medidas en edificios\)$/, (m, l, r) => `${{ Bajo: "Low", Medio: "Medium", "Medio-alto": "Medium-high", Alto: "High", "Muy alto": "Very high" }[l]} · ${r} (90th percentile of building measurements)`],
    [/^Centro de (.+)$/, "$1 town centre"],
    [/^Referencia (\S+)$/, "Reference $1"],
    [/^Horquilla: (.+)$/, "Range: $1"],
    [/^Prov\. (.+?): ([+\-−][\d.,]+ %) desde (\d)\.º trim\. (\d+)$/, "Prov. $1: $2 since Q$3 $4"],
    [/^≈ (.+?) €\/mes$/, "≈ $1 €/month"], [/^≈ (.+?) €\/año$/, "≈ $1 €/year"],
    [/^(.+?) €\/año por hogar$/, "$1 €/year per household"],
    [/^(.+?) €\/mes$/, "$1 €/month"], [/^(.+?) €\/año$/, "$1 €/year"], [/^(.+?) €\/m²\/mes$/, "$1 €/m²/month"],
    [/^(\d+) años$/, "$1 years"],
    [/^(\d+) hab\.$/, "$1 bed."], [/^(\d+) baños?$/, (m, n) => `${n} ${pl(n, "bath", "baths")}`],
    [/^Casa \((\d+) plantas?\)$/, (m, n) => `House (${n} ${pl(n, "floor", "floors")})`],
    [/^Energía \(letra (\w) supuesta, aprox\.\)$/, "Energy (assumed rating $1, approx.)"],
    [/^Energía \(letra (\w), aprox\.\)$/, "Energy (rating $1, approx.)"],
    [/^ITP \(([\d,]+) %\)$/, "Transfer tax ITP ($1 %)"], [/^IVA \(([\d,]+) %\)$/, "VAT ($1 %)"], [/^AJD \(([\d,]+) %\)$/, "Stamp duty AJD ($1 %)"]
  ];
  // Long explanatory notes (identified by how they start)
  RULES.push(
    [/^Análisis automático con datos públicos.*$/, "Automatic analysis with public data (Land Registry, MITECO, CSN, European Environment Agency, Housing Ministry, Generalitat). It is approximate: it doesn't replace the Land Registry extract, an appraisal or a technical inspection."],
    [/^Hipoteca con tu entrada, plazo e interés.*$/, "Mortgage with the deposit, term and interest from the calculator, estimated property tax, community fees, home insurance and energy estimated from the energy rating (or the building's age). Approximate."],
    [/^Alquiler, energía estimada según la letra.*$/, "Rent, energy estimated from the energy rating (or the building's age) and insurance. Approximate."],
    [/^Cálculo orientativo: cuota fija.*$/, "Approximate calculation: fixed payment (French amortisation), general ITP, VAT and AJD rates for each region (there are reduced rates for young buyers, large families, social housing…) and notary and registry fees. Since 2019 the bank pays the notary, registry and agency costs of the mortgage; the buyer pays the appraisal. Banks usually lend up to 80 % of the appraised value."],
    [/^Tipo de (.+?): ([\d,]+ %) \((.+?), (\d+)\)\. Última revisión catastral: (\d+)\. Valor catastral estimado ≈ (.+?):.*$/, "$1 rate: $2 ($3, $4). Last cadastral revaluation: $5. Estimated cadastral value ≈ $6: the exact figure is on the property tax bill. Approximate, before any rebates."],
    [/^Tipo oficial: Ministerio de Hacienda.*$/, "Official rate: Ministry of Finance · municipal tax information. The cadastral value is estimated as 50 % of the market value in the year of the town's last revaluation: it is approximate. It doesn't include rebates (large families, solar panels…) or the surcharge on empty homes."],
    [/^El Ministerio solo publica el valor tasado.*$/, "The Ministry only publishes the appraised value for towns with more than 25,000 inhabitants. Elsewhere it is estimated from the town's official rent and the rent-to-price ratio of comparable towns."],
    [/^Alquiler: índice de referencia del Ministerio de Vivienda.*$/, "Rent: Housing Ministry reference index (SERPAVI), median of main-residence contracts declared to the tax office."],
    [/^Valor tasado: Ministerio de Vivienda y Agenda Urbana, (\d)\.º trimestre de (\d+)\..*$/, "Appraised value: Ministry of Housing and Urban Agenda, Q$1 $2. It is an average of appraisals, not the price of a specific property."],
    [/^Fuentes: (.+)$/, (m, a) => `Sources: ${a.replace(/radón/g, "radon").replace(/Ministerio de Vivienda \(valor tasado y alquiler\)/, "Housing Ministry (appraised value and rent)").replace(/Agencia Europea de Medio Ambiente \(ruido\)/, "European Environment Agency (noise)")}`],
    [/^\(([^)]+)\) · el CTE exige barrera de protección y además.*$/, "($1) · the CTE requires a radon barrier plus a ventilated containment space or a soil depressurisation system"],
    [/^\(([^)]+)\) · en obra nueva y algunas reformas.*$/, "($1) · in new builds and some renovations the CTE requires a radon barrier"],
    [/^(.+) \(estimación\)$/, "$1 (estimate)"]
  );
  // Fragments inside short texts with figures (e.g. "245 m² · 4 hab. · 3 baños · 3.224 €/m²")
  const FRAG = [
    [/(\d+) hab\./g, "$1 bed."], [/(\d+) baños\b/g, "$1 baths"], [/(\d+) baño\b/g, "$1 bath"], [/€\/m²\/mes/g, "€/m²/month"], [/€\/m²·mes/g, "€/m²/month"],
    [/ €\/mes/g, " €/month"], [/\/mes\b/g, "/month"], [/ al mes\b/g, " per month"], [/\/año\b/g, "/year"], [/ al año\b/g, " per year"], [/\bunos /g, "about "],
    [/ · sección censal/g, " · census tract"], [/\bsección censal\b/g, "census tract"], [/valor estimado de /g, "estimated value of "], [/valor tasado/g, "appraised value"],
    [/provincia de /g, "province of "], [/\(estimación\)/g, "(estimate)"], [/respecto a /g, "vs. "], [/ por hogar/g, " per household"], [/ por persona/g, " per person"],
    [/vs\. el municipio/g, "vs. town"], [/vs\. España/g, "vs. Spain"], [/\bmunicipio\b/g, "town"], [/ anual\b/g, " per year"], [/\bpisos\b/g, "flats"], [/\bcasas\b/g, "houses"],
    [/\(la mitad central entre (.+?) y (.+?)\)/g, "(middle half between $1 and $2)"], [/\(pisos\)/g, "(flats)"], [/alquiler estimado \/ valor aproximado/g, "estimated rent / approximate value"],
    [/índice oficial/g, "official index"], [/Bruta /g, "Gross "], [/del valor catastral/g, "of cadastral value"], [/valores catastrales antiguos, suelen ser bajos frente al mercado/g, "old cadastral values, usually low compared with the market"],
    [/en coche\b/g, "by car"], [/ min a pie/g, " min walk"], [/Zona Port/g, "Port area"], [/\bConstrucciones?\b/g, "Buildings"]
  ];
  const tr = (s) => {
    const core = s.replace(/\s+/g, " ").trim();
    if (!core) return s;
    if (NORM.has(core)) return NORM.get(core);
    for (const [re, rep] of RULES) if (re.test(core)) return core.replace(re, rep);
    if (core.includes(" · ") && core.length < 170) {
      const parts = core.split(" · ");
      const out = parts.map((x) => NORM.get(x.trim()) ?? x);
      if (out.some((x, i) => x !== parts[i])) return out.join(" · ");
    }
    if (core.length < 170 && /\d/.test(core)) {
      let out = core;
      for (const [re, rep] of FRAG) out = out.replace(re, rep);
      if (out !== core) return out;
    }
    return null;
  };
  // Keeps emoji, symbols and spaces around the text
  const PRE = /^[\s\p{Extended_Pictographic}\uFE0F\u200D✓✕✏＋+·•▾▸◂›‹→←↗⚠️☀🌙]*/u;
  const SUF = /[\s\p{Extended_Pictographic}\uFE0F\u200D▾›→:]*$/u;
  function translateString(s) {
    if (!s || !/\p{L}/u.test(s)) return null;
    const pre = s.match(PRE)[0];
    const rest = s.slice(pre.length);
    const suf = rest.match(SUF)[0];
    const mid = rest.slice(0, rest.length - suf.length);
    if (!mid) return null;
    const t = tr(mid);
    if (t != null) return pre + t + suf;
    // Labels ending in a colon ("Hipoteca:")
    const t2 = tr(mid + suf.trim());
    return t2 != null && suf.trim() ? pre + t2 + (suf.match(/\s*$/)[0]) : null;
  }
  window.VVLang.t = (s) => translateString(s) ?? s;

  // ---------- DOM ----------
  const SKIP = "script,style,textarea,[contenteditable],[data-no-i18n],.leaflet-tile-pane,.listing-desc,.lg-desc,.pr-desc,code,pre";
  const done = new WeakMap();
  function doText(n) {
    const v = n.data;
    if (done.get(n) === v) return;
    const p = n.parentElement;
    if (!p || p.closest(SKIP)) return;
    const t = translateString(v);
    if (t != null && t !== v) { n.data = t; done.set(n, t); } else done.set(n, v);
  }
  const ATTRS = ["placeholder", "title", "aria-label"];
  function doAttrs(el) {
    for (const a of ATTRS) {
      const v = el.getAttribute(a);
      if (!v || el.getAttribute(`data-i18n-${a}`) === v) continue;
      const t = translateString(v);
      if (t != null && t !== v) el.setAttribute(a, t);
      el.setAttribute(`data-i18n-${a}`, t ?? v);
    }
    if (el.tagName === "INPUT" && (el.type === "button" || el.type === "submit") && el.value) { const t = translateString(el.value); if (t) el.value = t; }
  }
  function walk(root) {
    if (root.nodeType === 3) { doText(root); return; }
    if (root.nodeType !== 1 || root.closest?.(SKIP)) return;
    doAttrs(root);
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let n;
    while ((n = w.nextNode())) {
      if (n.nodeType === 3) doText(n);
      else if (n.matches(SKIP)) { /* the walker still enters, doText checks closest() */ }
      else if (n.hasAttribute("placeholder") || n.hasAttribute("title") || n.hasAttribute("aria-label") || n.tagName === "INPUT") doAttrs(n);
    }
  }
  let queue = new Set(), scheduled = false;
  const flush = () => { scheduled = false; const q = queue; queue = new Set(); q.forEach((n) => { if (n.isConnected) walk(n); }); };
  const obs = new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === "childList") m.addedNodes.forEach((n) => queue.add(n));
      else if (m.type === "characterData") queue.add(m.target);
      else if (m.type === "attributes") queue.add(m.target);
    }
    if (!scheduled && queue.size) { scheduled = true; queueMicrotask(flush); }
  });
  const st = document.createElement("style");
  st.textContent = `.settings-btn::after { content: "Settings" !important; } .msg-btn::after { content: "Messages" !important; }`;
  document.head.appendChild(st);
  const start = () => {
    walk(document.body);
    obs.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    document.title = document.title.replace("Portal inmobiliario y datos catastrales", "Property portal and land-registry data");
  };
  if (document.body) start(); else document.addEventListener("DOMContentLoaded", start, { once: true });

  // Dialogs and printed reports
  for (const f of ["alert", "confirm", "prompt"]) {
    const orig = window[f];
    if (typeof orig === "function") window[f] = function (msg, ...r) { return orig.call(window, window.VVLang.t(String(msg ?? "")), ...r); };
  }
  const origOpen = window.open;
  window.open = function (...args) {
    const w = origOpen.apply(window, args);
    try {
      if (w && (!args[0] || args[0] === "" || args[0] === "about:blank")) {
        const fix = () => { try { if (w.document?.body) { const tw = w.document.createTreeWalker(w.document.body, NodeFilter.SHOW_TEXT); let n; while ((n = tw.nextNode())) { const t = translateString(n.data); if (t && t !== n.data) n.data = t; } } } catch (_) {} };
        setTimeout(fix, 50); setTimeout(fix, 600);
      }
    } catch (_) {}
    return w;
  };
})();
