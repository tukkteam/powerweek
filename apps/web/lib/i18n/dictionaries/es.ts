import type { ChangeKind, RejectionReason } from "@tukkteam/modules";
import type { DayKey } from "@tukkteam/modules/week";
import { plural } from "../plural";

export const es = {
  meta: {
    title: "PowerWeek — Dile a tu semana qué hacer",
    description:
      "Planificador semanal por voz para tu agenda, tus entrenos y tus comidas. Habla, mira cada cambio y deshaz con un toque.",
  },
  common: {
    appName: "PowerWeek",
    openApp: "Abrir la app",
    signIn: "Entrar",
    signOut: "Cerrar sesión",
    save: "Guardar",
    cancel: "Cancelar",
    delete: "Eliminar",
    edit: "Editar",
    add: "Añadir",
    close: "Cerrar",
    undo: "Deshacer",
    ok: "Vale",
    loading: "Cargando…",
    retry: "Reintentar",
    reload: "Recargar",
    language: "Idioma",
    skipToContent: "Saltar al contenido",
  },
  days: {
    long: {
      mon: "Lunes",
      tue: "Martes",
      wed: "Miércoles",
      thu: "Jueves",
      fri: "Viernes",
      sat: "Sábado",
      sun: "Domingo",
    } satisfies Record<DayKey, string>,
    short: {
      mon: "Lun",
      tue: "Mar",
      wed: "Mié",
      thu: "Jue",
      fri: "Vie",
      sat: "Sáb",
      sun: "Dom",
    } satisfies Record<DayKey, string>,
    initial: {
      mon: "L",
      tue: "M",
      wed: "X",
      thu: "J",
      fri: "V",
      sat: "S",
      sun: "D",
    } satisfies Record<DayKey, string>,
  },
  landing: {
    eyebrow: "Planificador semanal · por voz",
    headline: "Dile a tu semana qué hacer.",
    lead: "Habla o escribe como se lo dirías a un amigo. PowerWeek ordena tu agenda, tus entrenos y tus comidas, y te enseña cada cambio antes de que se te olvide.",
    ctaPrimary: "Empezar sin cuenta",
    ctaSecondary: "Ver el código",
    navHow: "Cómo funciona",
    navCode: "Código abierto",
    heroNote: "Gratis y de código abierto. Funciona en el navegador y se instala como app.",
    demoListening: "Te escucho",
    demo: [
      {
        command: "«Los martes y jueves, pádel a las 19:00»",
        title: "2 cambios en tu semana",
        changes: [
          { op: "+", day: "MAR", text: "Pádel 19:00" },
          { op: "+", day: "JUE", text: "Pádel 19:00" },
        ],
        bars: [0.55, 0.62, 0.8, 0.5, 0.74, 0.22, 0.4],
      },
      {
        command: "«El viernes empuje: press banca 4 × 8 y fondos 3 × 12»",
        title: "2 cambios en tu semana",
        changes: [
          { op: "+", day: "VIE", text: "Press banca 4 × 8" },
          { op: "+", day: "VIE", text: "Fondos 3 × 12" },
        ],
        bars: [0.55, 0.62, 0.8, 0.5, 1, 0.22, 0.4],
      },
      {
        command: "«Quita la cena del domingo y pasa el dentista al jueves»",
        title: "2 cambios en tu semana",
        changes: [
          { op: "−", day: "DOM", text: "Cena fuera" },
          { op: "→", day: "MIÉ", text: "Dentista → JUE" },
        ],
        bars: [0.55, 0.62, 0.68, 0.62, 1, 0.22, 0.28],
      },
    ] as {
      command: string;
      title: string;
      changes: { op: string; day: string; text: string }[];
      bars: number[];
    }[],
    howTitle: "Tres pasos. Ningún formulario.",
    steps: [
      {
        title: "Habla o escribe",
        body: "«Los lunes hago pierna», «quita la cena del viernes», «mueve el dentista al jueves». En español o en inglés, con tus palabras.",
      },
      {
        title: "Mira cada cambio",
        body: "Un recibo te enseña qué se ha añadido, cambiado o quitado. ¿No era eso? Deshaces con un toque.",
      },
      {
        title: "Cumple tu día",
        body: "Hoy abre con lo que toca. Marca lo hecho y mira cómo late tu semana en el pulso de siete barras.",
      },
    ],
    modulesTitle: "Tu semana, por módulos.",
    modulesLead:
      "Cada módulo organiza una parte de tu semana. Pon en pantalla solo los que uses, ordénalos a tu gusto y cámbialos cuando quieras, también con la voz: «quita las comidas», «pon el entreno lo primero».",
    modulesMoreTitle: "El siguiente puede ser tuyo",
    modulesMoreBody:
      "Un módulo es una carpeta: qué guarda, qué cambios admite y cómo se dibuja. Con eso ya se puede usar con la voz.",
    modulesMoreCta: "Leer la guía de módulos",
    platformsTitle: "Una app. Todas tus pantallas.",
    platformsBody:
      "La web es la app. Las versiones para móvil y escritorio cargan la misma web, así que se actualizan solas y tu semana se sincroniza al momento.",
    platformWeb: "Web y PWA",
    available: "Ya disponible",
    soon: "Próximamente",
    openSourceTitle: "Código abierto.",
    openSourceBody:
      "Next.js, Supabase y Vercel. Lee la arquitectura, abre un issue o manda tu primera pull request.",
    finalCta: "Tu semana empieza cuando hablas.",
    footer: "Hecho por TUKK Team",
    license: "Licencia MIT",
  },
  login: {
    title: "Entra en tu semana",
    lead: "Empieza al momento sin cuenta. Si quieres usarla en varios dispositivos, entra con tu email.",
    anonymous: "Empezar sin cuenta",
    anonymousHint: "Podrás añadir tu email más tarde sin perder nada.",
    or: "o",
    emailLabel: "Email",
    emailPlaceholder: "tu@email.com",
    sendLink: "Enviarme un enlace",
    sending: "Enviando…",
    linkSent: (email: string) =>
      `Te hemos enviado un enlace a ${email}. Ábrelo en este dispositivo para entrar.`,
    starting: "Preparando tu semana…",
    errorGeneric: "No hemos podido entrar. Inténtalo de nuevo.",
    errorEmail: "No hemos podido enviar el email. Revisa la dirección o prueba más tarde.",
    callbackError: "El enlace ha caducado o ya se usó. Pide uno nuevo.",
  },
  app: {
    navToday: "Hoy",
    navWeek: "Semana",
    navSettings: "Ajustes",
    todayEyebrow: (date: string) => `Hoy · ${date}`,
    dayEyebrow: (date: string) => date,
    weekEyebrow: (week: number, range: string) => `Semana ${week} · ${range}`,
    weekTitle: "Tu semana",
    weekSummary: (total: number) =>
      total === 0
        ? "Tu semana está en blanco"
        : `${plural(total, "1 cosa planificada", "# cosas planificadas")}`,
    pulseLabel: "Tu semana",
    pulseDay: (day: string, count: number, isToday: boolean) =>
      `${day}${isToday ? ", hoy" : ""}, ${count === 0 ? "sin elementos" : plural(count, "1 elemento", "# elementos")}`,
    backToToday: "Volver a hoy",
    weekEmptyDay: "Día libre.",
    markDone: (title: string) => `Marcar «${title}» como hecho`,
    markUndone: (title: string) => `Desmarcar «${title}»`,
    editItem: (title: string) => `Editar «${title}»`,
    addTo: (category: string) => `Añadir a ${category}`,
  },
  day: {
    title: "Tu día",
    ofDay: "del día",
    remaining: (duration: string) => `Quedan ${duration}`,
    finished: "Día completado",
    ahead: "Aún por llegar",
    now: "Ahora",
    nothingTimed: "Lo que tenga hora aparecerá aquí, en la línea del día.",
    spanLabel: (title: string, range: string) => `${title}, ${range}`,
  },
  week: {
    stackLabel: "Carga de tu semana por módulo",
    stackDay: (day: string, parts: string) => `${day}: ${parts || "sin elementos"}`,
    freeDay: "Día libre",
    more: (n: number) => `+${n}`,
    openDay: "Abrir el día",
    openCell: (category: string, day: string) => `${category} del ${day.toLowerCase()}`,
    peekHint: "Mantén pulsado una caja para ver el detalle",
  },
  modules: {
    open: (name: string) => `Abrir ${name} entero`,
    more: (n: number) => (n === 1 ? "1 más" : `${n} más`),
    whole: (name: string) => `${name}, entero`,
    ahead: "Próximos días",
    showDay: (day: string) => `Ver el ${day.toLowerCase()}`,
    title: "Tus módulos",
    arrange: "Organizar",
    done: "Listo",
    add: "Añadir módulo",
    onScreen: "En tu pantalla",
    available: "Más módulos",
    allOnScreen: "Ya tienes todos los módulos en pantalla.",
    noneOnScreen: "Aún no hay ninguno. Añade el primero aquí abajo.",
    addOne: (name: string) => `Añadir ${name}`,
    removeOne: (name: string) => `Quitar ${name}`,
    moveEarlier: (name: string) => `Mover ${name} antes`,
    moveLater: (name: string) => `Mover ${name} después`,
    moveUp: (name: string) => `Subir ${name} una fila`,
    moveDown: (name: string) => `Bajar ${name} una fila`,
    arranging: "Organizando tu pantalla",
    hint: "Arrastra una tarjeta por su asa, o mantenla pulsada, y suéltala en cualquier hueco: lo que estorbe baja para hacerle sitio y lo demás sube a ocupar los huecos. Tira de su esquina para cambiar su tamaño. Lo que quites no se borra: vuelve tal cual si lo añades otra vez.",
    keysHint:
      "En el asa: Espacio o Intro para coger la tarjeta, las flechas para moverla de celda en celda, Inicio para llevarla arriba del todo, Fin para llevarla al final, Espacio o Intro para dejarla, Escape para cancelar.",
    grab: (name: string) => `Mover ${name}`,
    cell: (column: number, row: number) => `columna ${column}, fila ${row}`,
    resize: (name: string) => `Cambiar el tamaño de ${name}`,
    resizeKeys:
      "Las flechas cambian el tamaño: derecha e izquierda a lo ancho, abajo y arriba a lo alto. En el asa, lo mismo con Mayúsculas.",
    size: (columns: number, rows: number) =>
      `${columns} ${columns === 1 ? "columna" : "columnas"} por ${rows} ${rows === 1 ? "fila" : "filas"}`,
    announce: {
      picked: (name: string, cell: string) => `Has cogido ${name}. Está en la ${cell}.`,
      moved: (name: string, cell: string, pushed: string) =>
        `${name}, ${cell}.${pushed ? ` Bajan para hacerle sitio: ${pushed}.` : ""}`,
      dropped: (name: string, cell: string) => `Has dejado ${name} en la ${cell}.`,
      cancelled: (name: string, cell: string) =>
        `Cancelado: todo vuelve a su sitio y ${name} a la ${cell}.`,
      added: (name: string, cell: string) => `${name} entra en la ${cell}.`,
      removed: (name: string) =>
        `${name} sale de tu pantalla. Lo de debajo sube a ocupar su sitio.`,
      resized: (name: string, size: string, pushed: string) =>
        `${name}, ${size}.${pushed ? ` Bajan para hacerle sitio: ${pushed}.` : ""}`,
      sizeLimit: (name: string, size: string) =>
        `${name} no tiene un tamaño más en esa dirección: sigue en ${size}.`,
    },
    by: (author: string) => `De ${author}`,
    say: (text: string) => `Di: «${text}»`,
    quote: (text: string) => `«${text}»`,
    welcomeTitle: "¿Qué quieres organizar?",
    welcomeLead:
      "Elige tus módulos, o dímelo: «quiero organizar mis comidas y mi agenda». Podrás cambiarlos cuando quieras.",
    start: "Empezar",
    unreadableTitle: (name: string) => `${name} necesita una versión más nueva`,
    unreadableBody: "Lo que guardaste sigue a salvo. Recarga PowerWeek para verlo.",
    failedTitle: (name: string) => `${name} ha fallado`,
    failedBody: "El resto de tu semana sigue funcionando. Recarga para volver a intentarlo.",
    receipt: {
      screen: "PANTALLA",
      added: (name: string) => `Módulo ${name} en pantalla`,
      removed: (name: string) => `Módulo ${name} fuera de pantalla`,
      moved: (name: string, position: number) => `${name}, al puesto ${position}`,
      order: (names: string) => `Nuevo orden: ${names}`,
      placed: (name: string, column: number, row: number) =>
        `${name}, a la columna ${column}, fila ${row}`,
      addedAt: (name: string, column: number, row: number) =>
        `Módulo ${name} en pantalla, en la columna ${column}, fila ${row}`,
      resized: (name: string, columns: number, rows: number) =>
        `${name}, a ${columns} × ${rows} celdas`,
    },
  },
  dock: {
    placeholder: "Dile algo a tu semana…",
    inputLabel: "Escribe un cambio para tu semana",
    speak: "Hablar",
    stop: "Dejar de escuchar y enviar",
    send: "Enviar",
    cancel: "Cancelar",
    listening: "Te escucho",
    thinking: "Ordenando tu semana…",
    hintStop: "Toca para terminar · Esc para cancelar",
    voiceUnsupported: "Tu navegador no admite dictado. Escribe tu cambio.",
    micDenied: "Sin permiso para el micrófono. Actívalo en el navegador o escribe tu cambio.",
    noSpeech: "No te he oído. Comprueba el micrófono en Ajustes → Voz.",
    noMicrophone: "No encuentro el micrófono. Conecta uno o elige otro en Ajustes → Voz.",
    micBusy: "El micrófono no responde. Puede que otra app lo esté usando.",
    micLost: "Se ha desconectado el micrófono. Revisa lo que oí y envíalo.",
    micFallback: (name: string) =>
      name
        ? `${name} no está conectado. Te escucho con el predeterminado del sistema.`
        : "Tu micrófono no está conectado. Te escucho con el predeterminado del sistema.",
    speechNetwork: "El dictado del navegador no responde. Revisa tu conexión o escribe tu cambio.",
    speechService: "Tu navegador no deja usar su dictado. En Safari, activa el Dictado de macOS.",
    speechFailed: "El dictado ha fallado. Inténtalo de nuevo o escribe tu cambio.",
    examples: [
      "los lunes hago pierna: sentadilla 5 × 5 y peso muerto rumano 3 × 10",
      "el miércoles pádel a las 18:30",
      "entre semana trabajo de 9 a 18",
      "quita la cena del viernes",
      "añade el módulo de notas",
      "pon el entreno lo primero",
    ],
  },
  receipt: {
    question: "Necesito un detalle",
    week: "SEM",
    title: (n: number) => plural(n, "1 cambio en tu semana", "# cambios en tu semana"),
    nothing: "No he encontrado nada que cambiar.",
    more: (n: number) => plural(n, "y 1 cambio más", "y # cambios más"),
    undone: "Cambio deshecho.",
    kind: {
      add: "Añadido",
      update: "Cambiado",
      remove: "Quitado",
      move: "Movido",
    } satisfies Record<ChangeKind, string>,
    movedTo: (day: string) => `→ ${day}`,
    skipped: (n: number) =>
      plural(n, "1 cambio no se ha podido aplicar.", "# cambios no se han podido aplicar."),
    failed: {
      not_found: "No encuentro eso en tu semana.",
      limit: "Ahí ya no cabe nada más.",
      noop: "Eso ya estaba así.",
      conflict: "Eso choca con algo que ya tienes.",
      invalid: "No he entendido bien ese cambio. Prueba a decirlo de otra forma.",
      unavailable: "Ese módulo necesita una versión más nueva. Recarga PowerWeek.",
    } satisfies Record<RejectionReason, string>,
  },
  editor: {
    title: "Qué",
    time: "Hora",
    endTime: "Hasta",
    note: "Nota",
    optional: "opcional",
  },
  settings: {
    title: "Ajustes",
    account: "Cuenta",
    anonymousTitle: "Estás usando PowerWeek sin cuenta",
    anonymousBody:
      "Tu semana vive solo en este dispositivo hasta que añadas un email. Así podrás abrirla en el móvil y en el ordenador.",
    addEmail: "Guardar mi semana con email",
    emailPending: (email: string) => `Revisa ${email} y abre el enlace para confirmar.`,
    signedInAs: (email: string) => `Entraste como ${email}`,
    appearance: "Apariencia",
    theme: { dark: "Noche", light: "Día", system: "Sistema" },
    haptics: "Vibración",
    hapticsLabel: "Vibrar al completar algo",
    hapticsHint:
      "Un toque breve al marcar un hábito, una tarea o un entrenamiento, y al mantener pulsado un día. Se guarda en este navegador.",
    languageHint: "Cambia el idioma de la interfaz y del asistente.",
    timeZone: "Zona horaria",
    timeZoneHint: "Define qué día es «hoy».",
    voice: "Voz",
    mic: {
      label: "Micrófono para dictar",
      systemDefault: "Predeterminado del sistema",
      systemDefaultIs: (name: string) => `Predeterminado del sistema (${name})`,
      unnamed: (n: number) => `Micrófono ${n}`,
      disconnected: (name: string) => `${name} · no conectado`,
      hint: "Se guarda en este navegador. El predeterminado sigue al micrófono que use tu equipo, también cuando conectas o desconectas un dock o unos auriculares.",
      missing:
        "Ese micrófono no está conectado ahora. Mientras tanto dicto con el predeterminado del sistema.",
      reveal: "Pulsa «Probar» y da permiso para ver tus micrófonos.",
      test: "Probar",
      stopTest: "Parar",
      testing: (name: string) => `Escuchando: ${name}. Habla y mira las barras.`,
      systemOnly:
        "En este navegador el dictado usa el micrófono del sistema. Cámbialo en los ajustes de sonido de tu equipo.",
    },
    data: "Tus datos",
    export: "Descargar mi semana (JSON)",
    deleteAccount: "Borrar mi cuenta",
    deleteConfirm: "Se borrarán tu semana, tu historial y tu cuenta. No se puede deshacer.",
    deleteConfirmButton: "Sí, borrar todo",
    signOutAnonymousWarning: "Sin email, al cerrar sesión perderás esta semana.",
    credits: "Créditos",
    creditsMoves:
      "Ejercicios (nombres, material, músculos): Workout Guide, de Bryl Lim (MIT). El maniquí que los ejecuta es de PowerWeek. Dibujos de reserva para ejercicios sin maniquí: Workout Guide, basados en Everkinetic (CC BY-SA 4.0).",
    creditsBody: "Mapa muscular: polígonos de react-body-highlighter (MIT).",
    creditsFonts: "Tipografías: Archivo y Geist Mono (SIL Open Font License).",
    creditsCode: "PowerWeek es código abierto con licencia MIT.",
    saved: "Guardado",
  },
  errors: {
    generic: "Algo ha fallado. Inténtalo de nuevo.",
    network: "Sin conexión. Revisa tu red e inténtalo otra vez.",
    rateLimited: "Has hecho muchos cambios seguidos. Espera un poco.",
    assistantUnavailable: "El asistente no está disponible ahora mismo. Puedes editar a mano.",
    assistantInvalid: "No he entendido bien. Prueba a decirlo de otra forma.",
    conflict: "Tu semana cambió en otro dispositivo. La he actualizado; repite el cambio.",
    outdated: "Hay una versión más nueva de PowerWeek. Recarga la página para seguir.",
    notFound: "Esta página no existe.",
    backHome: "Volver al inicio",
  },
};

export type Dictionary = typeof es;
