<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import {
  useAgendaReservas,
  type GrupoReserva,
  type GrupoZona,
  type Jornada,
  type ReservaDB,
} from '../composables/useAgendaReservas'

const ireSoloYo = ref(false)

interface DiaAgenda {
  fechaISO: string
  etiquetaCorto: string
  numeroDia: string
  esHoy: boolean
  esPasado: boolean
}

// Reglas configurables de la agenda
const CUPOS_MAXIMOS_POR_TURNO = 2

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
  }
}

// Estado de navegación: 0 = semana actual, -1 = anterior, +1 = siguiente
const desplazamientoSemanas = ref(0)

// Estado del modal de reserva
const seleccionActiva = ref<{ fechaISO: string; jornada: Jornada } | null>(null)
const grupoSeleccionado = ref<GrupoReserva>('ambos')
const nombreVoluntario = ref('')
const notaVoluntario = ref('')
const errorModal = ref<string | null>(null)

// Estado del modal de confirmación para quitar reserva
const reservaPorCancelar = ref<ReservaDB | null>(null)
const errorCancelacionModal = ref<string | null>(null)

// Utilidad para formatear fecha local a YYYY-MM-DD
function formatearISO(fecha: Date): string {
  const yyyy = fecha.getFullYear()
  const mm = String(fecha.getMonth() + 1).padStart(2, '0')
  const dd = String(fecha.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

const hoyISO = computed(() => formatearISO(new Date()))

// Calcula los 7 días (lunes a domingo) según el desplazamiento de semanas
const diasSemana = computed<DiaAgenda[]>(() => {
  const hoy = new Date()
  hoy.setHours(0, 0, 0, 0)

  const diaSemana = hoy.getDay() // 0 = domingo, 1 = lunes...
  const diffLunes = diaSemana === 0 ? -6 : 1 - diaSemana

  const lunes = new Date(hoy)
  lunes.setDate(hoy.getDate() + diffLunes + desplazamientoSemanas.value * 7)

  const nombresDias = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']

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

function obtenerCuposOcupados(fechaISO: string, jornada: Jornada): number {
  return obtenerReservasTurno(fechaISO, jornada).reduce(
    (acc, reserva) => acc + (reserva.cupos ?? 1),
    0
  )
}

function abrirFormulario(fechaISO: string, jornada: Jornada) {
  if (!enLinea.value || obtenerCuposOcupados(fechaISO, jornada) >= CUPOS_MAXIMOS_POR_TURNO) return

  const argosCubierto = obtenerReservasGrupo(fechaISO, jornada, 'argos').length > 0
  const mosqueterosCubierto = obtenerReservasGrupo(fechaISO, jornada, 'mosqueteros').length > 0

  if (!argosCubierto && mosqueterosCubierto) {
    grupoSeleccionado.value = 'argos'
  } else if (argosCubierto && !mosqueterosCubierto) {
    grupoSeleccionado.value = 'mosqueteros'
  } else {
    grupoSeleccionado.value = 'ambos'
  }

  errorModal.value = null
  nombreVoluntario.value = ''
  notaVoluntario.value = ''
  ireSoloYo.value = false
  seleccionActiva.value = { fechaISO, jornada }
}

function cerrarModal() {
  if (guardando.value) return
  seleccionActiva.value = null
  errorModal.value = null
}

async function confirmarReserva() {
  if (!seleccionActiva.value || !nombreVoluntario.value.trim() || guardando.value) return

  if (!enLinea.value) {
    errorModal.value = 'Sin conexión a internet. Conéctate para registrar tu reserva.'
    return
  }

  errorModal.value = null
  const { fechaISO, jornada } = seleccionActiva.value

  const ok = await reservarCupo({
    fecha: fechaISO,
    jornada,
    grupo: grupoSeleccionado.value,
    nombre: nombreVoluntario.value.trim(),
    nota: notaVoluntario.value.trim() || undefined,
    maxCupos: CUPOS_MAXIMOS_POR_TURNO,
    bloquearJornada: ireSoloYo.value,
  })

  if (!ok) {
    const mensajeErrorReserva = errorMensaje.value
    // Refrescamos por si otro voluntario llenó el cupo justo antes
    await refrescarSemanaActual()
    errorModal.value =
      mensajeErrorReserva ?? 'No se pudo completar la reserva. Revisa los cupos disponibles.'
    return
  }

  seleccionActiva.value = null
  nombreVoluntario.value = ''
  notaVoluntario.value = ''
}

function solicitarCancelacion(reserva: ReservaDB) {
  if (!enLinea.value || cancelandoId.value) return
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

// Carga inicial, recarga al cambiar de semana y suscripción Realtime
let desuscribir: (() => void) | null = null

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
  <section class="mx-auto max-w-6xl p-4 sm:p-6">
    <!-- Encabezado y controles de navegación semanal -->
    <header class="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div class="flex items-start gap-3">
        <span
          aria-hidden="true"
          class="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-arena shadow-2xs ring-1 ring-espresso/10"
        >
          <svg viewBox="0 0 32 32" class="h-6 w-6">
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
          <h1 class="text-2xl font-bold text-espresso">
            Agenda Semanal · Perritos Comunitarios
          </h1>
          <p class="text-sm text-cacao">
            Semana del <span class="font-semibold text-espresso">{{ rangoSemanaTexto }}</span>
            · Máximo {{ CUPOS_MAXIMOS_POR_TURNO }} voluntarios por jornada (Argos y Mosqueteros).
            <span v-if="cargando" class="ml-2 font-medium text-canela">Actualizando...</span>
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
          class="cursor-pointer rounded-lg border border-[#dccbbf] bg-crema-calida px-3 py-1.5 text-sm font-medium text-espresso shadow-2xs hover:bg-canela-suave"
          @click="desplazamientoSemanas++"
        >
          Siguiente →
        </button>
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
      v-if="errorMensaje && !seleccionActiva && !reservaPorCancelar"
      class="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
    >
      {{ errorMensaje }}
    </div>

    <!-- Grilla semanal: 1 columna en móvil, 7 en escritorio -->
    <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-7">
      <div
        v-for="dia in diasSemana"
        :key="dia.fechaISO"
        class="flex flex-col rounded-xl border p-3 transition"
        :class="[
          dia.esHoy
            ? 'border-canela bg-crema-calida ring-2 ring-canela/20 shadow-sm'
            : 'border-[#e6d8cc] bg-crema-calida shadow-2xs',
          dia.esPasado && !dia.esHoy ? 'opacity-75' : '',
        ]"
      >
        <!-- Cabecera del día -->
        <div class="mb-3 border-b border-[#efe4da] pb-2 text-center">
          <div class="flex items-center justify-center gap-1.5">
            <span
              class="text-xs font-semibold uppercase tracking-wide"
              :class="dia.esHoy ? 'text-canela' : 'text-cacao/75'"
            >
              {{ dia.etiquetaCorto }}
            </span>
            <span
              v-if="dia.esHoy"
              class="rounded-full bg-canela px-1.5 py-0.5 text-[10px] font-bold text-white"
            >
              HOY
            </span>
          </div>
          <div class="mt-0.5 text-base font-bold text-espresso">
            {{ dia.numeroDia }}
          </div>
        </div>

        <!-- Bloques AM / PM -->
        <div class="flex flex-1 flex-col gap-2.5">
          <div
            v-for="jornada in (['AM', 'PM'] as Jornada[])"
            :key="jornada"
            class="flex flex-1 flex-col justify-between rounded-lg border p-2.5 transition"
            :class="
              obtenerCuposOcupados(dia.fechaISO, jornada) >= CUPOS_MAXIMOS_POR_TURNO
                ? 'border-[#e3be7c] bg-arena-suave'
                : 'border-[#e5c9ba] bg-canela-suave/70'
            "
          >
            <div>
              <div class="flex items-center justify-between gap-1">
                <span class="text-xs font-bold text-espresso">
                  {{ CONFIG_JORNADAS[jornada].titulo }}
                </span>
                <span
                  class="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                  :class="
                    obtenerCuposOcupados(dia.fechaISO, jornada) >= CUPOS_MAXIMOS_POR_TURNO
                      ? 'bg-almohadilla text-white'
                      : 'bg-[#ebd5c8] text-espresso'
                  "
                >
                  {{ obtenerCuposOcupados(dia.fechaISO, jornada) }}/{{ CUPOS_MAXIMOS_POR_TURNO }}
                </span>
              </div>

              <p class="mt-0.5 text-[11px] text-cacao">
                {{ CONFIG_JORNADAS[jornada].horario }}
              </p>

              <!-- Sub-bloques por grupo: Argos y Mosqueteros -->
              <div
                v-if="!dia.esPasado || obtenerReservasTurno(dia.fechaISO, jornada).length > 0"
                class="mt-2 space-y-2"
              >
                <div
                  v-for="zona in GRUPOS_ZONAS"
                  :key="zona.id"
                  class="rounded-md border border-[#eadbd0] bg-crema-calida/75 p-1.5"
                >
                  <div class="flex items-center justify-between gap-1">
                    <span class="text-[11px] font-bold text-espresso">
                      {{ zona.nombre }}
                    </span>
                    <span
                      class="text-[10px] font-medium"
                      :class="
                        obtenerReservasGrupo(dia.fechaISO, jornada, zona.id).length > 0
                          ? 'text-canela'
                          : 'text-cacao/70'
                      "
                    >
                      {{
                        obtenerReservasGrupo(dia.fechaISO, jornada, zona.id).length > 0
                          ? 'Cubierto'
                          : 'Sin asignar'
                      }}
                    </span>
                  </div>

                  <ul
                    v-if="obtenerReservasGrupo(dia.fechaISO, jornada, zona.id).length > 0"
                    class="mt-1.5 space-y-1"
                  >
                    <li
                      v-for="reserva in obtenerReservasGrupo(dia.fechaISO, jornada, zona.id)"
                      :key="`${zona.id}-${reserva.id}`"
                      class="rounded bg-crema-calida px-1.5 py-1 text-xs shadow-2xs ring-1 ring-[#e4d5c7]"
                    >
                      <div class="flex items-center justify-between gap-1">
                        <div class="flex min-w-0 items-center gap-1">
                          <span class="truncate font-medium text-espresso">
                            {{ reserva.nombre_voluntario }}
                          </span>
                          <span
                            v-if="reserva.grupo === 'ambos'"
                            class="shrink-0 rounded bg-arena px-1 py-0.2 text-[9px] font-semibold text-espresso"
                            title="Visita ambos grupos (Argos y Mosqueteros)"
                          >
                            Ambos
                          </span>
                        </div>
                        <button
                          v-if="!dia.esPasado"
                          type="button"
                          :title="enLinea ? 'Quitar reserva' : 'Sin conexión a internet'"
                          :disabled="!enLinea || cancelandoId !== null"
                          class="shrink-0 cursor-pointer text-[11px] font-semibold text-rose-700 hover:text-rose-800 disabled:cursor-not-allowed disabled:opacity-40"
                          @click="solicitarCancelacion(reserva)"
                        >
                          {{ cancelandoId === reserva.id ? '…' : '✕' }}
                        </button>
                      </div>
                      <p v-if="reserva.nota" class="mt-0.5 truncate text-[10px] text-cacao">
                        {{ reserva.nota }}
                      </p>
                    </li>
                  </ul>
                </div>
              </div>
            </div>

            <!-- Botón para tomar cupo si aún hay espacio y no es un día pasado -->
            <div class="mt-2.5">
              <button
                v-if="
                  !dia.esPasado &&
                  obtenerCuposOcupados(dia.fechaISO, jornada) < CUPOS_MAXIMOS_POR_TURNO
                "
                type="button"
                class="w-full cursor-pointer rounded-md bg-canela px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-canela-oscuro disabled:cursor-not-allowed disabled:opacity-50"
                :disabled="cargando || !enLinea"
                :title="!enLinea ? 'Sin conexión a internet' : undefined"
                @click="abrirFormulario(dia.fechaISO, jornada)"
              >
                {{ enLinea ? '+ Tomar cupo' : 'Sin conexión' }}
              </button>

              <p
                v-else-if="dia.esPasado && obtenerReservasTurno(dia.fechaISO, jornada).length === 0"
                class="text-center text-[11px] text-cacao/70"
              >
                Sin registros
              </p>
            </div>
          </div>
        </div>
      </div>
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
                :disabled="guardando"
                class="cursor-pointer rounded-lg border px-2 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50"
                :class="
                  grupoSeleccionado === opcion.id
                    ? 'border-canela bg-canela text-white shadow-2xs'
                    : 'border-[#d6c5b8] bg-crema-calida text-espresso hover:bg-canela-suave'
                "
                @click="grupoSeleccionado = opcion.id"
              >
                {{ opcion.etiqueta }}
              </button>
            </div>
          </div>

          <div>
            <label class="block text-xs font-medium text-espresso">Tu nombre *</label>
            <input
              v-model="nombreVoluntario"
              type="text"
              placeholder="Ej. Elías Meza"
              :disabled="guardando"
              class="mt-1 w-full rounded-lg border border-[#d6c5b8] bg-crema-calida px-3 py-2 text-sm text-espresso placeholder:text-cacao/50 focus:border-canela focus:outline-none disabled:bg-[#f2eae3]"
              @keyup.enter="confirmarReserva"
            />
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
              class="mt-1 w-full rounded-lg border border-[#d6c5b8] bg-crema-calida px-3 py-2 text-sm text-espresso placeholder:text-cacao/50 focus:border-canela focus:outline-none disabled:bg-[#f2eae3]"
              @keyup.enter="confirmarReserva"
            />
          </div>
        </div>

        <!-- Switch: Iré solo yo / bloquear jornada -->
        <div class="mt-3 flex items-center justify-between rounded-lg border border-[#e6d8cc] bg-crema px-3 py-2.5">
          <div class="pr-3">
            <p class="text-xs font-semibold text-espresso">
              Iré solo yo
            </p>
            <p class="text-[11px] text-cacao">
              Llena los cupos restantes y deja bloqueada la jornada.
            </p>
          </div>

          <button
            type="button"
            role="switch"
            :aria-checked="ireSoloYo"
            :disabled="guardando"
            class="relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none disabled:opacity-50"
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
            :disabled="!nombreVoluntario.trim() || guardando || !enLinea"
            @click="confirmarReserva"
          >
            {{ guardando ? 'Guardando...' : 'Confirmar cupo' }}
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
  </section>
</template>
