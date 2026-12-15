<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import {
  useAgendaReservas,
  type GrupoReserva,
  type GrupoZona,
  type Jornada,
  type ReservaDB,
} from '../composables/useAgendaReservas'
import { useAuthVoluntario, type RolVoluntario } from '../composables/useAuthVoluntario'
import { useVoluntariosAdmin } from '../composables/useVoluntariosAdmin'
import ModalVoluntariosAdmin from './ModalVoluntariosAdmin.vue'
import argosImg from '../assets/dogs/Argos.webp'
import celeste2Img from '../assets/dogs/Celeste_2.webp'
import coquetaImg from '../assets/dogs/Coqueta_3.webp'
import celesteImg from '../assets/dogs/Celeste.webp'
import murcyImg from '../assets/dogs/Murcy.webp'
import tobyImg from '../assets/dogs/Toby.webp'
import toby2Img from '../assets/dogs/Toby_2.webp'

const { voluntario, cerrarSesion } = useAuthVoluntario()
const esAdmin = computed(() => voluntario.value?.rol === 'admin')

const {
  voluntarios,
  voluntariosActivos,
  cargandoVoluntarios,
  guardandoVoluntario,
  errorVoluntarios,
  cargarVoluntarios,
  crearVoluntario,
  actualizarVoluntario,
} = useVoluntariosAdmin()

const ireSoloYo = ref(false)

interface DiaAgenda {
  fechaISO: string
  etiquetaCorto: string
  numeroDia: string
  esHoy: boolean
  esPasado: boolean
  perrito: {
    nombre: string
    imagen: string
  }
}

const PERRITOS_POR_DIA: { nombre: string; imagen: string }[] = [
  { nombre: 'Argos', imagen: argosImg },
  { nombre: 'Celeste', imagen: celeste2Img },
  { nombre: 'Coqueta', imagen: coquetaImg },
  { nombre: 'Murcy', imagen: murcyImg },
  { nombre: 'Toby', imagen: tobyImg },
  { nombre: 'Celeste', imagen: celesteImg },
  { nombre: 'Toby', imagen: toby2Img },
]

// Reglas configurables de la agenda
const CUPOS_MAXIMOS_POR_TURNO = 2
const MAX_SEMANAS_FUTURO = 1

const CONFIG_JORNADAS: Record<Jornada, { titulo: string; horario: string }> = {
  AM: { titulo: 'Jornada AM', horario: '08:00 – 10:30' },
  PM: { titulo: 'Jornada PM', horario: '18:30 – 21:00' },
}

const GRUPOS_ZONAS: { id: GrupoZona; nombre: string }[] = [
  { id: 'argos', nombre: 'Argos' },
  { id: 'mosqueteros', nombre: 'Mosqueteros' },
]

const OPCIONES_GRUPO: { id: GrupoReserva; etiqueta: string }[] = [
  { id: 'argos', etiqueta: 'Argos' },
  { id: 'mosqueteros', etiqueta: 'Mosqueteros' },
  { id: 'ambos', etiqueta: 'Ambos' },
]

const ETIQUETAS_GRUPO: Record<GrupoReserva, string> = {
  argos: 'Argos',
  mosqueteros: 'Mosqueteros',
  ambos: 'Argos y Mosqueteros',
}

// Composable conectado a Supabase
const {
  reservas,
  cargando,
  guardando,
  cancelandoId,
  errorMensaje,
  cargarSemana,
  reservarCupo,
  actualizarReservaAdmin,
  cancelarReserva,
  suscribirCambios,
} = useAgendaReservas()

// Estado de conexión para PWA/offline
const enLinea = ref(typeof navigator !== 'undefined' ? navigator.onLine : true)

function actualizarEstadoConexion() {
  const conectado = typeof navigator !== 'undefined' ? navigator.onLine : true
  const reconectado = !enLinea.value && conectado
  enLinea.value = conectado
  if (reconectado) {
    void refrescarSemanaActual()
    if (esAdmin.value) {
      void cargarVoluntarios()
    }
  }
}

// Estado de navegación: 0 = semana actual, -1 = anterior, +1 = siguiente
const desplazamientoSemanas = ref(0)

// Estado del modal de reserva
const seleccionActiva = ref<{ fechaISO: string; jornada: Jornada } | null>(null)
const grupoSeleccionado = ref<GrupoReserva>('ambos')
const notaVoluntario = ref('')
const voluntarioAsignadoId = ref('')
const errorModal = ref<string | null>(null)

// Estado del modal de reasignación/edición para admin
const reservaPorEditar = ref<ReservaDB | null>(null)
const voluntarioEditadoId = ref('')
const notaEditada = ref('')
const errorEdicionModal = ref<string | null>(null)

// Modal de gestión de voluntarios (solo admin)
const modalVoluntariosAbierto = ref(false)

// Estado del modal de confirmación para quitar reserva
const reservaPorCancelar = ref<ReservaDB | null>(null)
const errorCancelacionModal = ref<string | null>(null)

const opcionesVoluntariosActivos = computed(() => {
  if (voluntariosActivos.value.length > 0) {
    return voluntariosActivos.value
  }
  return voluntario.value ? [voluntario.value] : []
})

const asignandoAOtroVoluntario = computed(
  () =>
    esAdmin.value &&
    Boolean(voluntarioAsignadoId.value) &&
    voluntarioAsignadoId.value !== voluntario.value?.id
)

const puedeBloquearGrupoSeleccionado = computed(() => {
  if (!seleccionActiva.value) return false
  const { fechaISO, jornada } = seleccionActiva.value
  const argosLibre = obtenerCuposGrupo(fechaISO, jornada, 'argos') === 0
  const mosqueterosLibre = obtenerCuposGrupo(fechaISO, jornada, 'mosqueteros') === 0

  if (grupoSeleccionado.value === 'argos') return argosLibre
  if (grupoSeleccionado.value === 'mosqueteros') return mosqueterosLibre
  return argosLibre || mosqueterosLibre
})

const descripcionBloqueoSwitch = computed(() => {
  const nombreGrupo = ETIQUETAS_GRUPO[grupoSeleccionado.value]
  if (!puedeBloquearGrupoSeleccionado.value) {
    return `Ya hay un voluntario en ${nombreGrupo}; solo queda 1 cupo disponible.`
  }
  if (grupoSeleccionado.value === 'ambos') {
    return 'Ocupa los cupos restantes de Argos y Mosqueteros y los deja cerrados.'
  }
  return `Ocupa los 2 cupos de ${nombreGrupo} y deja ese grupo cerrado.`
})

watch(puedeBloquearGrupoSeleccionado, (puede) => {
  if (!puede && ireSoloYo.value) {
    ireSoloYo.value = false
  }
})

// Utilidad para formatear fecha local a YYYY-MM-DD
function formatearISO(fecha: Date): string {
  const yyyy = fecha.getFullYear()
  const mm = String(fecha.getMonth() + 1).padStart(2, '0')
  const dd = String(fecha.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

const hoyISO = computed(() => formatearISO(new Date()))

const fechaLimiteFuturoISO = computed(() => {
  const hoy = new Date()
  hoy.setHours(0, 0, 0, 0)
  const diaSemana = hoy.getDay()
  const diffLunes = diaSemana === 0 ? -6 : 1 - diaSemana
  const finProximaSemana = new Date(hoy)
  finProximaSemana.setDate(hoy.getDate() + diffLunes + (MAX_SEMANAS_FUTURO * 7) + 6)
  return formatearISO(finProximaSemana)
})

const puedeAvanzarSemana = computed(
  () => esAdmin.value || desplazamientoSemanas.value < MAX_SEMANAS_FUTURO
)

function puedeTomarFecha(fechaISO: string, esPasado: boolean): boolean {
  if (esPasado) return false
  if (esAdmin.value) return true
  return fechaISO <= fechaLimiteFuturoISO.value
}

function avanzarSemana() {
  if (!puedeAvanzarSemana.value) return
  desplazamientoSemanas.value++
}

// Calcula los 7 días (lunes a domingo) según el desplazamiento de semanas
const diasSemana = computed<DiaAgenda[]>(() => {
  const hoy = new Date()
  hoy.setHours(0, 0, 0, 0)

  const diaSemana = hoy.getDay() // 0 = domingo, 1 = lunes...
  const diffLunes = diaSemana === 0 ? -6 : 1 - diaSemana

  const lunes = new Date(hoy)
  lunes.setDate(hoy.getDate() + diffLunes + desplazamientoSemanas.value * 7)

  const nombresDias = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']

  return Array.from({ length: 7 }, (_, i) => {
    const fecha = new Date(lunes)
    fecha.setDate(lunes.getDate() + i)
    const iso = formatearISO(fecha)

    return {
      fechaISO: iso,
      etiquetaCorto: nombresDias[i],
      numeroDia: `${String(fecha.getDate()).padStart(2, '0')}/${String(fecha.getMonth() + 1).padStart(2, '0')}`,
      esHoy: iso === hoyISO.value,
      esPasado: fecha < hoy,
      perrito: PERRITOS_POR_DIA[i],
    }
  })
})

const rangoSemanaTexto = computed(() => {
  if (diasSemana.value.length === 0) return ''
  const primero = diasSemana.value[0].numeroDia
  const ultimo = diasSemana.value[diasSemana.value.length - 1].numeroDia
  return `${primero} al ${ultimo}`
})

function obtenerRangoActual() {
  const inicio = diasSemana.value[0]?.fechaISO
  const fin = diasSemana.value[diasSemana.value.length - 1]?.fechaISO
  return { inicio, fin }
}

async function refrescarSemanaActual() {
  const { inicio, fin } = obtenerRangoActual()
  if (inicio && fin) {
    await cargarSemana(inicio, fin)
  }
}

function obtenerReservasTurno(fechaISO: string, jornada: Jornada): ReservaDB[] {
  return reservas.value.filter((r) => r.fecha === fechaISO && r.jornada === jornada)
}

function obtenerReservasGrupo(
  fechaISO: string,
  jornada: Jornada,
  grupoZona: GrupoZona
): ReservaDB[] {
  return obtenerReservasTurno(fechaISO, jornada).filter(
    (r) => r.grupo === grupoZona || r.grupo === 'ambos'
  )
}

function obtenerCuposGrupo(
  fechaISO: string,
  jornada: Jornada,
  grupoZona: GrupoZona
): number {
  return obtenerReservasGrupo(fechaISO, jornada, grupoZona).reduce(
    (acc, reserva) => acc + (reserva.cupos ?? 1),
    0
  )
}

function grupoTieneCupo(fechaISO: string, jornada: Jornada, grupo: GrupoReserva): boolean {
  const cuposArgos = obtenerCuposGrupo(fechaISO, jornada, 'argos')
  const cuposMosqueteros = obtenerCuposGrupo(fechaISO, jornada, 'mosqueteros')

  if (grupo === 'argos') return cuposArgos < CUPOS_MAXIMOS_POR_TURNO
  if (grupo === 'mosqueteros') return cuposMosqueteros < CUPOS_MAXIMOS_POR_TURNO
  return cuposArgos < CUPOS_MAXIMOS_POR_TURNO && cuposMosqueteros < CUPOS_MAXIMOS_POR_TURNO
}

function jornadaTieneAlgunCupo(fechaISO: string, jornada: Jornada): boolean {
  return (
    grupoTieneCupo(fechaISO, jornada, 'argos') ||
    grupoTieneCupo(fechaISO, jornada, 'mosqueteros')
  )
}

function jornadaCompleta(fechaISO: string, jornada: Jornada): boolean {
  return !jornadaTieneAlgunCupo(fechaISO, jornada)
}

function abrirFormulario(fechaISO: string, jornada: Jornada) {
  const esFechaPasada = fechaISO < hoyISO.value
  if (!enLinea.value || !puedeTomarFecha(fechaISO, esFechaPasada) || jornadaCompleta(fechaISO, jornada)) {
    return
  }

  const argosDisponible = grupoTieneCupo(fechaISO, jornada, 'argos')
  const mosqueterosDisponible = grupoTieneCupo(fechaISO, jornada, 'mosqueteros')
  const argosCubierto = obtenerCuposGrupo(fechaISO, jornada, 'argos') > 0
  const mosqueterosCubierto = obtenerCuposGrupo(fechaISO, jornada, 'mosqueteros') > 0

  if (argosDisponible && !argosCubierto && (mosqueterosCubierto || !mosqueterosDisponible)) {
    grupoSeleccionado.value = 'argos'
  } else if (
    mosqueterosDisponible &&
    !mosqueterosCubierto &&
    (argosCubierto || !argosDisponible)
  ) {
    grupoSeleccionado.value = 'mosqueteros'
  } else if (argosDisponible && mosqueterosDisponible) {
    grupoSeleccionado.value = 'ambos'
  } else if (argosDisponible) {
    grupoSeleccionado.value = 'argos'
  } else {
    grupoSeleccionado.value = 'mosqueteros'
  }

  errorModal.value = null
  notaVoluntario.value = ''
  ireSoloYo.value = false
  voluntarioAsignadoId.value = voluntario.value?.id ?? ''
  if (esAdmin.value && voluntarios.value.length === 0) {
    void cargarVoluntarios()
  }
  seleccionActiva.value = { fechaISO, jornada }
}

function cerrarModal() {
  if (guardando.value) return
  seleccionActiva.value = null
  errorModal.value = null
}

function puedeCancelar(reserva: ReservaDB): boolean {
  if (!voluntario.value) return false
  return voluntario.value.rol === 'admin' || reserva.voluntario_id === voluntario.value.id
}

async function confirmarReserva() {
  if (!seleccionActiva.value || guardando.value) return

  if (!enLinea.value) {
    errorModal.value = 'Sin conexión a internet. Conéctate para registrar tu reserva.'
    return
  }

  errorModal.value = null
  const { fechaISO, jornada } = seleccionActiva.value

  if (!grupoTieneCupo(fechaISO, jornada, grupoSeleccionado.value)) {
    errorModal.value = 'El grupo seleccionado ya no tiene cupos disponibles.'
    return
  }

  const ok = await reservarCupo({
    fecha: fechaISO,
    jornada,
    grupo: grupoSeleccionado.value,
    nota: notaVoluntario.value.trim() || undefined,
    maxCupos: CUPOS_MAXIMOS_POR_TURNO,
    bloquearJornada: ireSoloYo.value,
    voluntarioId: esAdmin.value ? voluntarioAsignadoId.value || undefined : undefined,
  })

  if (!ok) {
    const mensajeErrorReserva = errorMensaje.value
    // Refrescamos por si otro voluntario llenó el cupo justo antes
    await refrescarSemanaActual()
    if (!grupoTieneCupo(fechaISO, jornada, grupoSeleccionado.value)) {
      if (grupoTieneCupo(fechaISO, jornada, 'argos')) {
        grupoSeleccionado.value = 'argos'
      } else if (grupoTieneCupo(fechaISO, jornada, 'mosqueteros')) {
        grupoSeleccionado.value = 'mosqueteros'
      }
    }
    errorModal.value =
      mensajeErrorReserva ?? 'No se pudo completar la reserva. Revisa los cupos disponibles.'
    return
  }

  seleccionActiva.value = null
  notaVoluntario.value = ''
}

function solicitarCancelacion(reserva: ReservaDB) {
  if (!enLinea.value || cancelandoId.value || !puedeCancelar(reserva)) return
  errorCancelacionModal.value = null
  reservaPorCancelar.value = reserva
}

function cerrarConfirmacionCancelacion() {
  if (cancelandoId.value) return
  reservaPorCancelar.value = null
  errorCancelacionModal.value = null
}

async function confirmarCancelacion() {
  if (!reservaPorCancelar.value || cancelandoId.value) return

  if (!enLinea.value) {
    errorCancelacionModal.value = 'Sin conexión a internet. Conéctate para quitar la reserva.'
    return
  }

  errorCancelacionModal.value = null
  const ok = await cancelarReserva(reservaPorCancelar.value.id)

  if (!ok) {
    errorCancelacionModal.value =
      errorMensaje.value ?? 'No se pudo quitar la reserva. Intenta nuevamente.'
    return
  }

  reservaPorCancelar.value = null
}

function abrirEdicionReserva(reserva: ReservaDB) {
  if (!esAdmin.value || !enLinea.value || guardando.value) return
  errorEdicionModal.value = null
  voluntarioEditadoId.value = reserva.voluntario_id ?? voluntario.value?.id ?? ''
  notaEditada.value = reserva.nota ?? ''
  if (voluntarios.value.length === 0) {
    void cargarVoluntarios()
  }
  reservaPorEditar.value = reserva
}

function cerrarEdicionReserva() {
  if (guardando.value) return
  reservaPorEditar.value = null
  errorEdicionModal.value = null
}

async function confirmarEdicionReserva() {
  if (!reservaPorEditar.value || guardando.value || !esAdmin.value) return

  if (!enLinea.value) {
    errorEdicionModal.value = 'Sin conexión a internet. Conéctate para guardar los cambios.'
    return
  }

  if (!voluntarioEditadoId.value) {
    errorEdicionModal.value = 'Selecciona un voluntario activo.'
    return
  }

  errorEdicionModal.value = null
  const ok = await actualizarReservaAdmin({
    id: reservaPorEditar.value.id,
    voluntarioId: voluntarioEditadoId.value,
    nota: notaEditada.value.trim() || null,
  })

  if (!ok) {
    errorEdicionModal.value =
      errorMensaje.value ?? 'No se pudo actualizar la reserva. Intenta nuevamente.'
    return
  }

  reservaPorEditar.value = null
}

function abrirModalVoluntarios() {
  if (!esAdmin.value) return
  modalVoluntariosAbierto.value = true
  if (enLinea.value) {
    void cargarVoluntarios()
  }
}

async function manejarCrearVoluntario(payload: {
  nombre: string
  email: string
  telefono?: string
  rol: RolVoluntario
}) {
  await crearVoluntario(payload)
}

async function manejarActualizarVoluntario(
  id: string,
  cambios: { nombre?: string; telefono?: string | null; rol?: RolVoluntario; activo?: boolean }
) {
  await actualizarVoluntario(id, cambios)
}

// Carga inicial, recarga al cambiar de semana y suscripción Realtime
let desuscribir: (() => void) | null = null

watch(
  esAdmin,
  (admin) => {
    if (admin && enLinea.value) {
      void cargarVoluntarios()
    }
  },
  { immediate: true }
)

watch(
  () => desplazamientoSemanas.value,
  async () => {
    await refrescarSemanaActual()
  },
  { immediate: true }
)

onMounted(() => {
  window.addEventListener('online', actualizarEstadoConexion)
  window.addEventListener('offline', actualizarEstadoConexion)
  desuscribir = suscribirCambios(() => {
    void refrescarSemanaActual()
  })
})

onUnmounted(() => {
  window.removeEventListener('online', actualizarEstadoConexion)
  window.removeEventListener('offline', actualizarEstadoConexion)
  desuscribir?.()
})
</script>

<template>
  <section class="mx-auto max-w-6xl p-3 sm:p-6">
    <!-- Encabezado, sesión de voluntario y controles de navegación semanal -->
    <header class="mb-4 space-y-2.5 sm:mb-6 sm:space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e6d8cc] bg-crema-calida px-3 py-1.5 shadow-2xs sm:px-3.5 sm:py-2">
        <div class="flex items-center gap-2 text-xs">
          <span aria-hidden="true">&#128062;</span>
          <span class="font-semibold text-espresso">{{ voluntario?.nombre }}</span>
          <span
            v-if="voluntario?.rol === 'admin'"
            class="rounded-full bg-arena px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-espresso"
          >
            Admin
          </span>
        </div>

        <div class="flex items-center gap-2">
          <button
            v-if="esAdmin"
            type="button"
            class="cursor-pointer rounded-lg border border-[#dccbbf] bg-arena-suave px-2.5 py-1 text-xs font-semibold text-espresso hover:bg-arena"
            @click="abrirModalVoluntarios"
          >
            Voluntarios
          </button>

          <button
            type="button"
            class="cursor-pointer rounded-lg border border-[#dccbbf] bg-crema px-2.5 py-1 text-xs font-medium text-cacao hover:bg-canela-suave hover:text-espresso"
            @click="cerrarSesion"
          >
            Cerrar sesión
          </button>
        </div>
      </div>

      <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <div class="flex items-start gap-2.5 sm:gap-3">
          <span
            aria-hidden="true"
            class="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-arena shadow-2xs ring-1 ring-espresso/10 sm:h-10 sm:w-10"
          >
            <svg viewBox="0 0 32 32" class="h-5 w-5 sm:h-6 sm:w-6">
              <circle cx="9.5" cy="11.5" r="2.6" fill="#5e464c" stroke="#4a2519" stroke-width="1.6" />
              <circle cx="14.2" cy="8.2" r="2.5" fill="#5e464c" stroke="#4a2519" stroke-width="1.6" />
              <circle cx="19.6" cy="8.6" r="2.5" fill="#5e464c" stroke="#4a2519" stroke-width="1.6" />
              <circle cx="23.5" cy="12.5" r="2.6" fill="#5e464c" stroke="#4a2519" stroke-width="1.6" />
              <path
                d="M16 14.2c-3.8 0-6.5 3-6.5 6.1 0 2.1 1.4 3.5 3.4 3.5 1.1 0 2-.4 3.1-.4s2 .4 3.1.4c2 0 3.4-1.4 3.4-3.5 0-3.1-2.7-6.1-6.5-6.1Z"
                fill="#a86b56"
                stroke="#4a2519"
                stroke-width="1.8"
              />
            </svg>
          </span>
          <div>
            <h1 class="text-xl font-bold text-espresso sm:text-2xl">
              Agenda Semanal
            </h1>
            <p class="text-xs text-cacao sm:text-sm">
              Semana del <span class="font-semibold text-espresso">{{ rangoSemanaTexto }}</span>
              <span class="sm:hidden"> · Máx. {{ CUPOS_MAXIMOS_POR_TURNO }}/grupo</span>
              <span class="hidden sm:inline"> · Máximo {{ CUPOS_MAXIMOS_POR_TURNO }} cupos por grupo (Argos y Mosqueteros) en cada jornada.</span>
              <span v-if="cargando" class="ml-1.5 font-medium text-canela">Actualizando...</span>
            </p>
          </div>
        </div>

        <div class="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            class="cursor-pointer rounded-lg border border-[#dccbbf] bg-crema-calida px-3 py-1.5 text-sm font-medium text-espresso shadow-2xs hover:bg-canela-suave"
            @click="desplazamientoSemanas--"
          >
            ← Anterior
          </button>

          <button
            type="button"
            class="cursor-pointer rounded-lg border border-[#dccbbf] bg-crema-calida px-3 py-1.5 text-sm font-medium text-espresso shadow-2xs hover:bg-canela-suave disabled:cursor-not-allowed disabled:opacity-40"
            :disabled="desplazamientoSemanas === 0"
            @click="desplazamientoSemanas = 0"
          >
            Hoy
          </button>

          <button
            type="button"
            class="cursor-pointer rounded-lg border border-[#dccbbf] bg-crema-calida px-3 py-1.5 text-sm font-medium text-espresso shadow-2xs hover:bg-canela-suave disabled:cursor-not-allowed disabled:opacity-40"
            :disabled="!puedeAvanzarSemana"
            :title="!puedeAvanzarSemana ? 'Solo puedes tomar turnos hasta la próxima semana' : undefined"
            @click="avanzarSemana"
          >
            Siguiente →
          </button>
        </div>
      </div>
    </header>

    <!-- Aviso de modo sin conexión -->
    <div
      v-if="!enLinea"
      class="mb-4 rounded-lg border border-[#e3be7c] bg-arena-suave px-4 py-3 text-sm text-espresso"
    >
      Sin conexión a internet. Puedes consultar la agenda cargada, pero no registrar ni liberar cupos hasta recuperar la conexión.
    </div>

    <!-- Aviso de error general si falla la lectura o cancelación -->
    <div
      v-if="errorMensaje && !seleccionActiva && !reservaPorCancelar && !reservaPorEditar"
      class="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
    >
      {{ errorMensaje }}
    </div>

    <!-- Agenda semanal en filas por día (2 columnas AM / PM) -->
    <div class="space-y-2.5 sm:space-y-3">
      <article
        v-for="dia in diasSemana"
        :key="dia.fechaISO"
        class="group flex flex-col gap-2.5 rounded-xl border p-3 transition sm:gap-3 sm:p-4 lg:flex-row lg:items-stretch lg:gap-4"
        :class="[
          dia.esHoy
            ? 'border-canela bg-crema-calida ring-2 ring-canela/20 shadow-sm'
            : 'border-[#e6d8cc] bg-crema-calida shadow-2xs',
          dia.esPasado && !dia.esHoy ? 'opacity-80' : '',
        ]"
      >
        <!-- Cabecera del día con perrito protagonista tipo sticker -->
        <div
          class="relative flex items-center justify-between border-b border-[#efe4da] pb-2 lg:w-36 lg:shrink-0 lg:flex-col lg:items-start lg:justify-between lg:border-r lg:border-b-0 lg:pr-4 lg:pb-0"
        >
          <div class="relative z-10 flex items-center gap-2 lg:flex-col lg:items-start lg:gap-1">
            <span
              class="text-xs font-bold uppercase tracking-wide"
              :class="dia.esHoy ? 'text-canela' : 'text-cacao'"
            >
              {{ dia.etiquetaCorto }}
            </span>
            <div class="text-base font-bold leading-tight text-espresso sm:text-lg">
              {{ dia.numeroDia }}
            </div>
            <span
              v-if="dia.esHoy"
              class="rounded-full bg-canela px-2 py-0.5 text-[10px] font-bold tracking-wide text-white lg:mt-1"
            >
              HOY
            </span>
          </div>

          <!-- Perrito móvil (compacto a la derecha) -->
          <div
            class="flex items-center gap-1.5 lg:hidden"
            :title="`Perrito del día: ${dia.perrito.nombre} (la jornada cubre Argos y Mosqueteros)`"
          >
            <div class="text-right leading-tight">
              <span class="block text-[9px] font-medium uppercase tracking-wider text-cacao">
                Perrito del día
              </span>
              <span class="inline-flex items-center gap-1 text-[10px] font-semibold text-espresso">
                <svg viewBox="0 0 24 24" aria-hidden="true" class="h-2.5 w-2.5 shrink-0 fill-canela">
                  <circle cx="6.5" cy="9.5" r="2" />
                  <circle cx="10.2" cy="6.5" r="1.9" />
                  <circle cx="14.2" cy="6.8" r="1.9" />
                  <circle cx="17.5" cy="10" r="2" />
                  <path
                    d="M12 11.4c-2.8 0-4.9 2.2-4.9 4.5 0 1.6 1.1 2.6 2.6 2.6.8 0 1.5-.3 2.3-.3s1.5.3 2.3.3c1.5 0 2.6-1 2.6-2.6 0-2.3-2.1-4.5-4.9-4.5Z"
                  />
                </svg>
                <span>{{ dia.perrito.nombre }}</span>
              </span>
            </div>
            <img
              :src="dia.perrito.imagen"
              :alt="`${dia.perrito.nombre}, perrito del día`"
              loading="lazy"
              class="h-10 w-10 object-contain object-bottom opacity-85"
            />
          </div>

          <!-- Perrito escritorio (asomándose abajo en el espacio libre) -->
          <div
            class="relative mt-2 hidden w-full select-none flex-col items-end lg:flex"
            :title="`Perrito del día: ${dia.perrito.nombre} (la jornada cubre Argos y Mosqueteros)`"
          >
            <img
              :src="dia.perrito.imagen"
              :alt="`${dia.perrito.nombre}, perrito del día`"
              loading="lazy"
              class="pointer-events-none h-24 w-full object-contain object-bottom opacity-60 transition-opacity duration-200 group-hover:opacity-85"
            />
            <span class="mt-0.5 text-[9px] font-medium uppercase tracking-wider text-cacao">
              Perrito del día
            </span>
            <span class="inline-flex items-center gap-1 text-[10px] font-semibold tracking-wide text-espresso">
              <svg viewBox="0 0 24 24" aria-hidden="true" class="h-2.5 w-2.5 shrink-0 fill-canela">
                <circle cx="6.5" cy="9.5" r="2" />
                <circle cx="10.2" cy="6.5" r="1.9" />
                <circle cx="14.2" cy="6.8" r="1.9" />
                <circle cx="17.5" cy="10" r="2" />
                <path
                  d="M12 11.4c-2.8 0-4.9 2.2-4.9 4.5 0 1.6 1.1 2.6 2.6 2.6.8 0 1.5-.3 2.3-.3s1.5.3 2.3.3c1.5 0 2.6-1 2.6-2.6 0-2.3-2.1-4.5-4.9-4.5Z"
                />
              </svg>
              <span>{{ dia.perrito.nombre }}</span>
            </span>
          </div>
        </div>

        <!-- Bloques AM / PM lado a lado -->
        <div class="grid flex-1 grid-cols-1 gap-2.5 sm:gap-3 md:grid-cols-2">
          <div
            v-for="jornada in (['AM', 'PM'] as Jornada[])"
            :key="jornada"
            class="flex flex-col justify-between rounded-lg border p-2.5 transition sm:p-3"
            :class="
              jornadaCompleta(dia.fechaISO, jornada)
                ? 'border-[#cbb7a6] bg-[#f2e8df]'
                : 'border-[#e0c2b2] bg-canela-suave/65'
            "
          >
            <div>
              <div class="flex items-center justify-between gap-2">
                <div class="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span class="text-sm font-bold text-espresso">
                    {{ CONFIG_JORNADAS[jornada].titulo }}
                  </span>
                  <span class="text-xs font-medium text-cacao">
                    {{ CONFIG_JORNADAS[jornada].horario }}
                  </span>
                </div>
                <span
                  class="shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                  :class="
                    jornadaCompleta(dia.fechaISO, jornada)
                      ? 'bg-almohadilla text-white'
                      : 'bg-arena text-espresso ring-1 ring-[#d8b778]'
                  "
                >
                  {{ jornadaCompleta(dia.fechaISO, jornada) ? 'Completo' : 'Disponible' }}
                </span>
              </div>

              <!-- Sub-bloques por grupo: Argos y Mosqueteros lado a lado -->
              <div
                v-if="!dia.esPasado || obtenerReservasTurno(dia.fechaISO, jornada).length > 0"
                class="mt-2 grid grid-cols-1 gap-2 sm:mt-2.5 sm:grid-cols-2"
              >
                <div
                  v-for="zona in GRUPOS_ZONAS"
                  :key="zona.id"
                  class="rounded-md border p-2"
                  :class="
                    obtenerCuposGrupo(dia.fechaISO, jornada, zona.id) >= CUPOS_MAXIMOS_POR_TURNO
                      ? 'border-[#cbb7a6] bg-[#ece0d5]'
                      : 'border-[#e3d2c5] bg-crema-calida'
                  "
                >
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-xs font-bold text-espresso">
                      {{ zona.nombre }}
                    </span>
                    <span
                      class="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                      :class="
                        obtenerCuposGrupo(dia.fechaISO, jornada, zona.id) >= CUPOS_MAXIMOS_POR_TURNO
                          ? 'bg-almohadilla text-white'
                          : 'bg-[#ebd5c8] text-espresso'
                      "
                    >
                      {{ obtenerCuposGrupo(dia.fechaISO, jornada, zona.id) }}/{{ CUPOS_MAXIMOS_POR_TURNO }}
                    </span>
                  </div>

                  <p
                    v-if="obtenerReservasGrupo(dia.fechaISO, jornada, zona.id).length === 0"
                    class="mt-1.5 text-[11px] font-medium text-cacao"
                  >
                    Sin asignar
                  </p>

                  <ul
                    v-else
                    class="mt-1.5 space-y-1.5"
                  >
                    <li
                      v-for="reserva in obtenerReservasGrupo(dia.fechaISO, jornada, zona.id)"
                      :key="`${zona.id}-${reserva.id}`"
                      class="rounded bg-crema-calida px-2 py-1.5 text-xs shadow-2xs ring-1 ring-[#dfd0c2]"
                    >
                      <div class="flex items-center justify-between gap-1.5">
                        <div class="flex min-w-0 items-center gap-1.5">
                          <span aria-hidden="true" class="shrink-0">&#128062;</span>
                          <span class="truncate font-semibold text-espresso">
                            {{ reserva.nombre_voluntario }}
                          </span>
                          <span
                            v-if="reserva.grupo === 'ambos'"
                            class="shrink-0 rounded bg-arena px-1.5 py-0.5 text-[10px] font-semibold text-espresso"
                            title="Visita ambos grupos (Argos y Mosqueteros)"
                          >
                            Ambos
                          </span>
                          <span
                            v-if="reserva.cupos === 2"
                            class="shrink-0 rounded bg-almohadilla/12 px-1.5 py-0.5 text-[10px] font-semibold text-almohadilla ring-1 ring-almohadilla/25"
                            title="El voluntario reservó los 2 cupos de este grupo"
                          >
                            Solo (2/2)
                          </span>
                          <span
                            v-if="reserva.asignado_por_id && reserva.asignado_por_id !== reserva.voluntario_id"
                            class="shrink-0 rounded bg-[#efe4da] px-1 py-0.5 text-[9px] font-medium text-cacao"
                            title="Turno asignado por administrador"
                          >
                            Asignado
                          </span>
                        </div>
                        <div class="flex shrink-0 items-center gap-1.5">
                          <button
                            v-if="!dia.esPasado && esAdmin"
                            type="button"
                            :title="enLinea ? 'Reasignar voluntario o editar nota' : 'Sin conexión a internet'"
                            :disabled="!enLinea || guardando || cancelandoId !== null"
                            class="cursor-pointer text-xs font-semibold text-cacao hover:text-espresso disabled:cursor-not-allowed disabled:opacity-40"
                            @click="abrirEdicionReserva(reserva)"
                          >
                            ✎
                          </button>
                          <button
                            v-if="!dia.esPasado && puedeCancelar(reserva)"
                            type="button"
                            :title="enLinea ? 'Quitar reserva' : 'Sin conexión a internet'"
                            :disabled="!enLinea || cancelandoId !== null"
                            class="cursor-pointer text-xs font-semibold text-rose-700 hover:text-rose-800 disabled:cursor-not-allowed disabled:opacity-40"
                            @click="solicitarCancelacion(reserva)"
                          >
                            {{ cancelandoId === reserva.id ? '…' : '✕' }}
                          </button>
                        </div>
                      </div>
                      <p v-if="reserva.nota" class="mt-0.5 break-words text-[11px] text-cacao">
                        {{ reserva.nota }}
                      </p>
                    </li>
                  </ul>
                </div>
              </div>
            </div>

            <!-- Botón para tomar cupo si aún hay espacio y no es un día pasado -->
            <div class="mt-2.5 sm:mt-3">
              <button
                v-if="
                  puedeTomarFecha(dia.fechaISO, dia.esPasado) &&
                  jornadaTieneAlgunCupo(dia.fechaISO, jornada)
                "
                type="button"
                class="w-full cursor-pointer whitespace-nowrap rounded-md bg-canela px-3 py-1.5 text-xs font-semibold text-white hover:bg-canela-oscuro disabled:cursor-not-allowed disabled:opacity-50"
                :disabled="cargando || !enLinea"
                :title="!enLinea ? 'Sin conexión a internet' : undefined"
                @click="abrirFormulario(dia.fechaISO, jornada)"
              >
                {{ enLinea ? (esAdmin ? '+ Tomar / asignar' : '+ Tomar cupo') : 'Sin conexión' }}
              </button>

              <p
                v-else-if="!dia.esPasado && !puedeTomarFecha(dia.fechaISO, dia.esPasado) && jornadaTieneAlgunCupo(dia.fechaISO, jornada)"
                class="rounded-md border border-[#e3be7c]/60 bg-arena-suave/80 px-2 py-1 text-center text-[11px] font-medium text-espresso"
              >
                Disponible desde la próxima semana
              </p>

              <p
                v-else-if="dia.esPasado && obtenerReservasTurno(dia.fechaISO, jornada).length === 0"
                class="text-center text-xs font-medium text-cacao"
              >
                Sin registros
              </p>
            </div>
          </div>
        </div>
      </article>
    </div>

    <!-- Modal de reserva -->
    <div
      v-if="seleccionActiva"
      class="fixed inset-0 z-50 flex items-center justify-center bg-espresso/45 p-4"
    >
      <div class="w-full max-w-sm rounded-xl border border-[#e6d8cc] bg-crema-calida p-5 shadow-lg">
        <h2 class="text-lg font-bold text-espresso">
          Reservar {{ CONFIG_JORNADAS[seleccionActiva.jornada].titulo }}
        </h2>
        <p class="mt-0.5 text-xs text-cacao">
          Fecha: {{ seleccionActiva.fechaISO }} · Horario ref. {{ CONFIG_JORNADAS[seleccionActiva.jornada].horario }}
        </p>

        <div
          v-if="!enLinea"
          class="mt-3 rounded-lg border border-[#e3be7c] bg-arena-suave px-3 py-2 text-xs text-espresso"
        >
          Sin conexión a internet. Conéctate para confirmar la reserva.
        </div>

        <div
          v-if="errorModal"
          class="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
        >
          {{ errorModal }}
        </div>

        <div class="mt-3 space-y-3">
          <div>
            <label class="block text-xs font-medium text-espresso">Grupo a visitar *</label>
            <div class="mt-1.5 grid grid-cols-3 gap-1.5">
              <button
                v-for="opcion in OPCIONES_GRUPO"
                :key="opcion.id"
                type="button"
                :disabled="guardando || !grupoTieneCupo(seleccionActiva.fechaISO, seleccionActiva.jornada, opcion.id)"
                class="cursor-pointer rounded-lg border px-2 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-45"
                :class="
                  grupoSeleccionado === opcion.id
                    ? 'border-canela bg-canela text-white shadow-2xs'
                    : 'border-[#d6c5b8] bg-crema-calida text-espresso hover:bg-canela-suave'
                "
                @click="grupoSeleccionado = opcion.id"
              >
                <span class="inline-flex items-center justify-center gap-1">
                  <svg
                    v-if="grupoSeleccionado === opcion.id"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                    class="h-3.5 w-3.5 shrink-0 fill-current"
                  >
                    <circle cx="6.5" cy="9.5" r="2" />
                    <circle cx="10.2" cy="6.5" r="1.9" />
                    <circle cx="14.2" cy="6.8" r="1.9" />
                    <circle cx="17.5" cy="10" r="2" />
                    <path
                      d="M12 11.4c-2.8 0-4.9 2.2-4.9 4.5 0 1.6 1.1 2.6 2.6 2.6.8 0 1.5-.3 2.3-.3s1.5.3 2.3.3c1.5 0 2.6-1 2.6-2.6 0-2.3-2.1-4.5-4.9-4.5Z"
                    />
                  </svg>
                  <span>{{ opcion.etiqueta }}</span>
                </span>
                <span
                  v-if="!grupoTieneCupo(seleccionActiva.fechaISO, seleccionActiva.jornada, opcion.id)"
                  class="block text-[10px] font-normal"
                >
                  Completo
                </span>
              </button>
            </div>
          </div>

          <div v-if="esAdmin">
            <label for="select-voluntario-asignar" class="block text-xs font-medium text-espresso">
              Asignar a voluntario *
            </label>
            <select
              id="select-voluntario-asignar"
              v-model="voluntarioAsignadoId"
              :disabled="guardando || cargandoVoluntarios"
              class="mt-1 w-full rounded-lg border border-[#d6c5b8] bg-crema-calida px-3 py-2 text-sm text-espresso focus:border-canela focus:outline-none disabled:bg-[#f2eae3]"
            >
              <option
                v-for="op in opcionesVoluntariosActivos"
                :key="op.id"
                :value="op.id"
              >
                {{ op.nombre }}{{ op.id === voluntario?.id ? ' (Tú)' : '' }}
              </option>
            </select>
            <p v-if="cargandoVoluntarios" class="mt-1 text-[11px] text-cacao">
              Cargando voluntarios registrados...
            </p>
          </div>

          <div v-else class="rounded-lg border border-[#e6d8cc] bg-crema px-3 py-2 text-xs">
            <span class="text-cacao">Voluntario:</span>
            <span class="ml-1 font-semibold text-espresso">&#128062; {{ voluntario?.nombre }}</span>
          </div>

          <div>
            <label class="block text-xs font-medium text-espresso">
              Nota opcional (alimento, agua, etc.)
            </label>
            <input
              v-model="notaVoluntario"
              type="text"
              placeholder="Ej. Llevo 2 kg de pellet y agua limpia"
              :disabled="guardando"
              class="mt-1 w-full rounded-lg border border-[#d6c5b8] bg-crema-calida px-3 py-2 text-sm text-espresso placeholder:text-cacao/65 focus:border-canela focus:outline-none disabled:bg-[#f2eae3]"
              @keyup.enter="confirmarReserva"
            />
          </div>
        </div>

        <!-- Switch: Iré solo yo / bloquear grupo -->
        <div
          class="mt-3 flex items-center justify-between rounded-lg border border-[#e6d8cc] bg-crema px-3 py-2.5"
          :class="!puedeBloquearGrupoSeleccionado ? 'opacity-75' : ''"
        >
          <div class="pr-3">
            <p class="text-xs font-semibold text-espresso">
              {{ asignandoAOtroVoluntario ? 'Va solo este voluntario' : 'Iré solo yo' }}
            </p>
            <p class="text-[11px] text-cacao">
              {{ descripcionBloqueoSwitch }}
            </p>
          </div>

          <button
            type="button"
            role="switch"
            :aria-checked="ireSoloYo"
            :disabled="guardando || !puedeBloquearGrupoSeleccionado"
            class="relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
            :class="ireSoloYo ? 'bg-canela' : 'bg-[#d6c5b8]'"
            @click="ireSoloYo = !ireSoloYo"
          >
            <span
              class="pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition duration-200 ease-in-out"
              :class="ireSoloYo ? 'translate-x-5' : 'translate-x-0'"
            />
          </button>
        </div>

        <div class="mt-4 flex justify-end gap-2">
          <button
            type="button"
            class="cursor-pointer rounded-lg px-3 py-1.5 text-sm font-medium text-cacao hover:bg-canela-suave disabled:cursor-not-allowed disabled:opacity-40"
            :disabled="guardando"
            @click="cerrarModal"
          >
            Cancelar
          </button>
          <button
            type="button"
            class="cursor-pointer rounded-lg bg-canela px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-canela-oscuro disabled:cursor-not-allowed disabled:opacity-50"
            :disabled="
              guardando ||
              !enLinea ||
              !grupoTieneCupo(seleccionActiva.fechaISO, seleccionActiva.jornada, grupoSeleccionado)
            "
            @click="confirmarReserva"
          >
            {{
              guardando
                ? 'Guardando...'
                : asignandoAOtroVoluntario
                  ? 'Confirmar asignación'
                  : 'Confirmar cupo'
            }}
          </button>
        </div>
      </div>
    </div>

    <!-- Modal de confirmación para quitar reserva -->
    <div
      v-if="reservaPorCancelar"
      class="fixed inset-0 z-50 flex items-center justify-center bg-espresso/45 p-4"
      @click.self="cerrarConfirmacionCancelacion"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-confirmar-cancelacion"
        class="w-full max-w-sm rounded-xl border border-[#e6d8cc] bg-crema-calida p-5 shadow-lg"
      >
        <h2 id="titulo-confirmar-cancelacion" class="text-lg font-bold text-espresso">
          Quitar reserva
        </h2>
        <p class="mt-2 text-sm text-cacao">
          Está a punto de quitar la reserva de
          <span class="font-semibold text-espresso">{{ reservaPorCancelar.nombre_voluntario }}</span>
          ({{ ETIQUETAS_GRUPO[reservaPorCancelar.grupo] }} · {{ CONFIG_JORNADAS[reservaPorCancelar.jornada].titulo }} · {{ reservaPorCancelar.fecha }}).
          ¿Desea continuar?
        </p>

        <div
          v-if="!enLinea"
          class="mt-3 rounded-lg border border-[#e3be7c] bg-arena-suave px-3 py-2 text-xs text-espresso"
        >
          Sin conexión a internet. Conéctate para quitar la reserva.
        </div>

        <div
          v-if="errorCancelacionModal"
          class="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
        >
          {{ errorCancelacionModal }}
        </div>

        <div class="mt-5 flex justify-end gap-2">
          <button
            type="button"
            class="cursor-pointer rounded-lg px-3 py-1.5 text-sm font-medium text-cacao hover:bg-canela-suave disabled:cursor-not-allowed disabled:opacity-40"
            :disabled="cancelandoId !== null"
            @click="cerrarConfirmacionCancelacion"
          >
            Volver
          </button>
          <button
            type="button"
            class="cursor-pointer rounded-lg bg-rose-700 px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-rose-800 disabled:cursor-not-allowed disabled:opacity-50"
            :disabled="cancelandoId !== null || !enLinea"
            @click="confirmarCancelacion"
          >
            {{ cancelandoId === reservaPorCancelar.id ? 'Quitando...' : 'Sí, quitar reserva' }}
          </button>
        </div>
      </div>
    </div>

    <!-- Modal admin: Reasignar voluntario o editar nota de una reserva -->
    <div
      v-if="reservaPorEditar"
      class="fixed inset-0 z-50 flex items-center justify-center bg-espresso/45 p-4"
      @click.self="cerrarEdicionReserva"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-editar-reserva"
        class="w-full max-w-sm rounded-xl border border-[#e6d8cc] bg-crema-calida p-5 shadow-lg"
      >
        <h2 id="titulo-editar-reserva" class="text-lg font-bold text-espresso">
          Reasignar o editar reserva
        </h2>
        <p class="mt-0.5 text-xs text-cacao">
          {{ ETIQUETAS_GRUPO[reservaPorEditar.grupo] }} · {{ CONFIG_JORNADAS[reservaPorEditar.jornada].titulo }} · {{ reservaPorEditar.fecha }}
        </p>

        <div
          v-if="!enLinea"
          class="mt-3 rounded-lg border border-[#e3be7c] bg-arena-suave px-3 py-2 text-xs text-espresso"
        >
          Sin conexión a internet. Conéctate para guardar los cambios.
        </div>

        <div
          v-if="errorEdicionModal"
          class="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
        >
          {{ errorEdicionModal }}
        </div>

        <div class="mt-3 space-y-3">
          <div>
            <label for="select-voluntario-editar" class="block text-xs font-medium text-espresso">
              Voluntario asignado *
            </label>
            <select
              id="select-voluntario-editar"
              v-model="voluntarioEditadoId"
              :disabled="guardando || cargandoVoluntarios"
              class="mt-1 w-full rounded-lg border border-[#d6c5b8] bg-crema-calida px-3 py-2 text-sm text-espresso focus:border-canela focus:outline-none disabled:bg-[#f2eae3]"
            >
              <option
                v-for="op in opcionesVoluntariosActivos"
                :key="op.id"
                :value="op.id"
              >
                {{ op.nombre }}{{ op.id === voluntario?.id ? ' (Tú)' : '' }}
              </option>
            </select>
          </div>

          <div>
            <label for="input-nota-editar" class="block text-xs font-medium text-espresso">
              Nota opcional
            </label>
            <input
              id="input-nota-editar"
              v-model="notaEditada"
              type="text"
              placeholder="Ej. Llevo 2 kg de pellet y agua limpia"
              :disabled="guardando"
              class="mt-1 w-full rounded-lg border border-[#d6c5b8] bg-crema-calida px-3 py-2 text-sm text-espresso placeholder:text-cacao/65 focus:border-canela focus:outline-none disabled:bg-[#f2eae3]"
              @keyup.enter="confirmarEdicionReserva"
            />
          </div>
        </div>

        <div class="mt-5 flex justify-end gap-2">
          <button
            type="button"
            class="cursor-pointer rounded-lg px-3 py-1.5 text-sm font-medium text-cacao hover:bg-canela-suave disabled:cursor-not-allowed disabled:opacity-40"
            :disabled="guardando"
            @click="cerrarEdicionReserva"
          >
            Cancelar
          </button>
          <button
            type="button"
            class="cursor-pointer rounded-lg bg-canela px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-canela-oscuro disabled:cursor-not-allowed disabled:opacity-50"
            :disabled="guardando || !enLinea || !voluntarioEditadoId"
            @click="confirmarEdicionReserva"
          >
            {{ guardando ? 'Guardando...' : 'Guardar cambios' }}
          </button>
        </div>
      </div>
    </div>

    <ModalVoluntariosAdmin
      v-if="esAdmin && voluntario"
      :abierto="modalVoluntariosAbierto"
      :voluntario-actual-id="voluntario.id"
      :voluntarios="voluntarios"
      :cargando="cargandoVoluntarios"
      :guardando="guardandoVoluntario"
      :error-mensaje="errorVoluntarios"
      :en-linea="enLinea"
      @cerrar="modalVoluntariosAbierto = false"
      @recargar="cargarVoluntarios"
      @crear="manejarCrearVoluntario"
      @actualizar="manejarActualizarVoluntario"
    />
  </section>
</template>
