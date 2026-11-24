<script setup lang="ts">
import { computed, ref } from 'vue'

type Jornada = 'AM' | 'PM'

interface Reserva {
  id: string
  nombre: string
  nota?: string
}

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

// Estado de navegación: 0 = semana actual, -1 = anterior, +1 = siguiente
const desplazamientoSemanas = ref(0)

// Reservas en memoria: clave "YYYY-MM-DD-AM" -> lista de voluntarios
const reservas = ref<Record<string, Reserva[]>>({})

// Estado del modal de reserva
const seleccionActiva = ref<{ fechaISO: string; jornada: Jornada } | null>(null)
const nombreVoluntario = ref('')
const notaVoluntario = ref('')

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

// Etiqueta legible del rango de la semana visible (ej. "24/11 al 30/11")
const rangoSemanaTexto = computed(() => {
  if (diasSemana.value.length === 0) return ''
  const primero = diasSemana.value[0].numeroDia
  const ultimo = diasSemana.value[diasSemana.value.length - 1].numeroDia
  return `${primero} al ${ultimo}`
})

const claveTurno = (fechaISO: string, jornada: Jornada) => `${fechaISO}-${jornada}`

function obtenerReservasTurno(fechaISO: string, jornada: Jornada): Reserva[] {
  return reservas.value[claveTurno(fechaISO, jornada)] ?? []
}

function abrirFormulario(fechaISO: string, jornada: Jornada) {
  const actuales = obtenerReservasTurno(fechaISO, jornada)
  if (actuales.length >= CUPOS_MAXIMOS_POR_TURNO) return

  nombreVoluntario.value = ''
  notaVoluntario.value = ''
  seleccionActiva.value = { fechaISO, jornada }
}

function confirmarReserva() {
  if (!seleccionActiva.value || !nombreVoluntario.value.trim()) return

  const clave = claveTurno(seleccionActiva.value.fechaISO, seleccionActiva.value.jornada)
  const listaActual = reservas.value[clave] ?? []

  if (listaActual.length >= CUPOS_MAXIMOS_POR_TURNO) return

  reservas.value[clave] = [
    ...listaActual,
    {
      id: crypto.randomUUID(),
      nombre: nombreVoluntario.value.trim(),
      nota: notaVoluntario.value.trim() || undefined,
    },
  ]

  seleccionActiva.value = null
  nombreVoluntario.value = ''
  notaVoluntario.value = ''
}

function liberarCupo(fechaISO: string, jornada: Jornada, idReserva: string) {
  const clave = claveTurno(fechaISO, jornada)
  const listaActual = reservas.value[clave] ?? []
  reservas.value[clave] = listaActual.filter((r) => r.id !== idReserva)
}
</script>

<template>
  <section class="mx-auto max-w-6xl p-4 sm:p-6">
    <!-- Encabezado y controles de navegación semanal -->
    <header class="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 class="text-2xl font-bold text-slate-800">
          Agenda Semanal · Perritos Comunitarios
        </h1>
        <p class="text-sm text-slate-500">
          Semana del <span class="font-semibold text-slate-700">{{ rangoSemanaTexto }}</span>
          · Máximo {{ CUPOS_MAXIMOS_POR_TURNO }} voluntarios por jornada.
        </p>
      </div>

      <div class="flex items-center gap-2 self-start sm:self-auto">
        <button
          type="button"
          class="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-2xs hover:bg-slate-50"
          @click="desplazamientoSemanas--"
        >
          ← Anterior
        </button>

        <button
          type="button"
          class="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-2xs hover:bg-slate-50 disabled:opacity-40"
          :disabled="desplazamientoSemanas === 0"
          @click="desplazamientoSemanas = 0"
        >
          Hoy
        </button>

        <button
          type="button"
          class="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-2xs hover:bg-slate-50"
          @click="desplazamientoSemanas++"
        >
          Siguiente →
        </button>
      </div>
    </header>

    <!-- Grilla semanal: 1 columna en móvil, 7 en escritorio -->
    <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-7">
      <div
        v-for="dia in diasSemana"
        :key="dia.fechaISO"
        class="flex flex-col rounded-xl border p-3 transition"
        :class="[
          dia.esHoy
            ? 'border-emerald-500 bg-white ring-2 ring-emerald-500/20 shadow-sm'
            : 'border-slate-200 bg-white shadow-2xs',
          dia.esPasado && !dia.esHoy ? 'opacity-75' : '',
        ]"
      >
        <!-- Cabecera del día -->
        <div class="mb-3 border-b border-slate-100 pb-2 text-center">
          <div class="flex items-center justify-center gap-1.5">
            <span
              class="text-xs font-semibold uppercase tracking-wide"
              :class="dia.esHoy ? 'text-emerald-700' : 'text-slate-400'"
            >
              {{ dia.etiquetaCorto }}
            </span>
            <span
              v-if="dia.esHoy"
              class="rounded-full bg-emerald-600 px-1.5 py-0.2 text-[10px] font-bold text-white"
            >
              HOY
            </span>
          </div>
          <div class="mt-0.5 text-base font-bold text-slate-800">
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
              obtenerReservasTurno(dia.fechaISO, jornada).length >= CUPOS_MAXIMOS_POR_TURNO
                ? 'border-amber-200 bg-amber-50/80'
                : 'border-emerald-200 bg-emerald-50/50'
            "
          >
            <div>
              <div class="flex items-center justify-between gap-1">
                <span class="text-xs font-bold text-slate-800">
                  {{ CONFIG_JORNADAS[jornada].titulo }}
                </span>
                <span
                  class="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                  :class="
                    obtenerReservasTurno(dia.fechaISO, jornada).length >= CUPOS_MAXIMOS_POR_TURNO
                      ? 'bg-amber-200 text-amber-900'
                      : 'bg-emerald-200/80 text-emerald-900'
                  "
                >
                  {{ obtenerReservasTurno(dia.fechaISO, jornada).length }}/{{ CUPOS_MAXIMOS_POR_TURNO }}
                </span>
              </div>

              <p class="mt-0.5 text-[11px] text-slate-500">
                {{ CONFIG_JORNADAS[jornada].horario }}
              </p>

              <!-- Lista de voluntarios inscritos en este turno -->
              <ul
                v-if="obtenerReservasTurno(dia.fechaISO, jornada).length > 0"
                class="mt-2 space-y-1.5"
              >
                <li
                  v-for="reserva in obtenerReservasTurno(dia.fechaISO, jornada)"
                  :key="reserva.id"
                  class="rounded-md bg-white/90 px-2 py-1 text-xs shadow-2xs ring-1 ring-slate-200/70"
                >
                  <div class="flex items-center justify-between gap-1">
                    <span class="truncate font-medium text-slate-800">
                      {{ reserva.nombre }}
                    </span>
                    <button
                      v-if="!dia.esPasado"
                      type="button"
                      title="Liberar cupo"
                      class="shrink-0 text-[11px] font-semibold text-rose-600 hover:text-rose-700"
                      @click="liberarCupo(dia.fechaISO, jornada, reserva.id)"
                    >
                      ✕
                    </button>
                  </div>
                  <p v-if="reserva.nota" class="mt-0.5 truncate text-[10px] text-slate-500">
                    {{ reserva.nota }}
                  </p>
                </li>
              </ul>
            </div>

            <!-- Botón para tomar cupo si aún hay espacio y no es un día pasado -->
            <div class="mt-2.5">
              <button
                v-if="
                  !dia.esPasado &&
                  obtenerReservasTurno(dia.fechaISO, jornada).length < CUPOS_MAXIMOS_POR_TURNO
                "
                type="button"
                class="w-full rounded-md bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                @click="abrirFormulario(dia.fechaISO, jornada)"
              >
                + Tomar cupo
              </button>

              <p
                v-else-if="dia.esPasado && obtenerReservasTurno(dia.fechaISO, jornada).length === 0"
                class="text-center text-[11px] text-slate-400"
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
      class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
    >
      <div class="w-full max-w-sm rounded-xl bg-white p-5 shadow-lg">
        <h2 class="text-lg font-bold text-slate-800">
          Reservar {{ CONFIG_JORNADAS[seleccionActiva.jornada].titulo }}
        </h2>
        <p class="mt-0.5 text-xs text-slate-500">
          Fecha: {{ seleccionActiva.fechaISO }} · Horario ref. {{ CONFIG_JORNADAS[seleccionActiva.jornada].horario }}
        </p>

        <div class="mt-3 space-y-3">
          <div>
            <label class="block text-xs font-medium text-slate-700">Tu nombre *</label>
            <input
              v-model="nombreVoluntario"
              type="text"
              placeholder="Ej. Camila Rojas"
              class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              @keyup.enter="confirmarReserva"
            />
          </div>

          <div>
            <label class="block text-xs font-medium text-slate-700">
              Nota opcional (alimento, agua, etc.)
            </label>
            <input
              v-model="notaVoluntario"
              type="text"
              placeholder="Ej. Llevo 2 kg de pellet y agua limpia"
              class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              @keyup.enter="confirmarReserva"
            />
          </div>
        </div>

        <div class="mt-4 flex justify-end gap-2">
          <button
            type="button"
            class="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100"
            @click="seleccionActiva = null"
          >
            Cancelar
          </button>
          <button
            type="button"
            class="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            :disabled="!nombreVoluntario.trim()"
            @click="confirmarReserva"
          >
            Confirmar cupo
          </button>
        </div>
      </div>
    </div>
  </section>
</template>