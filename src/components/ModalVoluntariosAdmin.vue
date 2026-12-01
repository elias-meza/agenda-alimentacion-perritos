<script setup lang="ts">
import { ref } from 'vue'
import type { RolVoluntario, Voluntario } from '../composables/useAuthVoluntario'

const props = defineProps<{
  abierto: boolean
  voluntarioActualId: string
  voluntarios: Voluntario[]
  cargando: boolean
  guardando: boolean
  errorMensaje: string | null
  enLinea: boolean
}>()

const emit = defineEmits<{
  cerrar: []
  recargar: []
  crear: [payload: { nombre: string; email: string; telefono?: string; rol: RolVoluntario }]
  actualizar: [
    id: string,
    cambios: { nombre?: string; telefono?: string | null; rol?: RolVoluntario; activo?: boolean }
  ]
}>()

const nombreNuevo = ref('')
const emailNuevo = ref('')
const telefonoNuevo = ref('')
const rolNuevo = ref<RolVoluntario>('voluntario')

const editandoId = ref<string | null>(null)
const nombreEdit = ref('')
const telefonoEdit = ref('')

function iniciarEdicion(v: Voluntario) {
  editandoId.value = v.id
  nombreEdit.value = v.nombre
  telefonoEdit.value = v.telefono ?? ''
}

function cancelarEdicion() {
  editandoId.value = null
  nombreEdit.value = ''
  telefonoEdit.value = ''
}

function guardarEdicion(id: string) {
  if (!nombreEdit.value.trim() || props.guardando || !props.enLinea) return
  emit('actualizar', id, {
    nombre: nombreEdit.value.trim(),
    telefono: telefonoEdit.value.trim(),
  })
  cancelarEdicion()
}

function enviarNuevoVoluntario() {
  if (!nombreNuevo.value.trim() || !emailNuevo.value.trim() || props.guardando || !props.enLinea) {
    return
  }
  emit('crear', {
    nombre: nombreNuevo.value.trim(),
    email: emailNuevo.value.trim(),
    telefono: telefonoNuevo.value.trim() || undefined,
    rol: rolNuevo.value,
  })
  nombreNuevo.value = ''
  emailNuevo.value = ''
  telefonoNuevo.value = ''
  rolNuevo.value = 'voluntario'
}

function alternarRol(v: Voluntario) {
  if (v.id === props.voluntarioActualId || props.guardando || !props.enLinea) return
  emit('actualizar', v.id, {
    rol: v.rol === 'admin' ? 'voluntario' : 'admin',
  })
}

function alternarActivo(v: Voluntario) {
  if (v.id === props.voluntarioActualId || props.guardando || !props.enLinea) return
  emit('actualizar', v.id, {
    activo: !v.activo,
  })
}
</script>

<template>
  <div
    v-if="abierto"
    class="fixed inset-0 z-50 flex items-center justify-center bg-espresso/45 p-4"
    @click.self="!guardando && emit('cerrar')"
  >
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-modal-voluntarios"
      class="flex max-h-[90vh] w-full max-w-xl flex-col rounded-xl border border-[#e6d8cc] bg-crema-calida p-5 shadow-lg"
    >
      <div class="flex items-start justify-between gap-3 border-b border-[#efe4da] pb-3">
        <div>
          <h2 id="titulo-modal-voluntarios" class="text-lg font-bold text-espresso">
            Gestión de voluntarios
          </h2>
          <p class="mt-0.5 text-xs text-cacao">
            Administra roles, estado activo y pre-registro de voluntarios de Argos y Mosqueteros.
          </p>
        </div>
        <button
          type="button"
          :disabled="guardando"
          class="cursor-pointer rounded-lg px-2 py-1 text-sm font-medium text-cacao hover:bg-canela-suave disabled:opacity-40"
          @click="emit('cerrar')"
        >
          ✕
        </button>
      </div>

      <div
        v-if="!enLinea"
        class="mt-3 rounded-lg border border-[#e3be7c] bg-arena-suave px-3 py-2 text-xs text-espresso"
      >
        Sin conexión a internet. Conéctate para administrar voluntarios.
      </div>

      <div
        v-if="errorMensaje"
        class="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
      >
        {{ errorMensaje }}
      </div>

      <div class="mt-4 space-y-4 overflow-y-auto pr-1">
        <!-- Pre-registro de voluntario -->
        <form
          class="rounded-lg border border-[#e6d8cc] bg-crema p-3.5"
          @submit.prevent="enviarNuevoVoluntario"
        >
          <p class="text-xs font-bold text-espresso">
            Agregar voluntario
          </p>
          <p class="mt-0.5 text-[11px] text-cacao">
            Luego el voluntario podrá crear su propia contraseña desde "¿Primer ingreso? Crea tu contraseña" en el inicio de sesión.
          </p>

          <div class="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              v-model="nombreNuevo"
              type="text"
              required
              placeholder="Nombre completo *"
              :disabled="guardando || !enLinea"
              class="rounded-lg border border-[#d6c5b8] bg-crema-calida px-2.5 py-1.5 text-xs text-espresso placeholder:text-cacao/50 focus:border-canela focus:outline-none"
            />
            <input
              v-model="emailNuevo"
              type="email"
              required
              placeholder="correo@ejemplo.com *"
              :disabled="guardando || !enLinea"
              class="rounded-lg border border-[#d6c5b8] bg-crema-calida px-2.5 py-1.5 text-xs text-espresso placeholder:text-cacao/50 focus:border-canela focus:outline-none"
            />
            <input
              v-model="telefonoNuevo"
              type="tel"
              placeholder="Teléfono (opcional)"
              :disabled="guardando || !enLinea"
              class="rounded-lg border border-[#d6c5b8] bg-crema-calida px-2.5 py-1.5 text-xs text-espresso placeholder:text-cacao/50 focus:border-canela focus:outline-none"
            />
            <div class="flex gap-2">
              <select
                v-model="rolNuevo"
                :disabled="guardando || !enLinea"
                class="flex-1 rounded-lg border border-[#d6c5b8] bg-crema-calida px-2.5 py-1.5 text-xs text-espresso focus:border-canela focus:outline-none"
              >
                <option value="voluntario">Voluntario</option>
                <option value="admin">Administrador</option>
              </select>
              <button
                type="submit"
                :disabled="guardando || !enLinea || !nombreNuevo.trim() || !emailNuevo.trim()"
                class="cursor-pointer rounded-lg bg-canela px-3 py-1.5 text-xs font-semibold text-white hover:bg-canela-oscuro disabled:cursor-not-allowed disabled:opacity-50"
              >
                Agregar
              </button>
            </div>
          </div>
        </form>

        <!-- Lista de voluntarios -->
        <div>
          <div class="mb-2 flex items-center justify-between">
            <p class="text-xs font-bold text-espresso">
              Registrados ({{ voluntarios.length }})
            </p>
            <button
              type="button"
              :disabled="cargando || !enLinea"
              class="cursor-pointer text-[11px] font-medium text-canela hover:underline disabled:opacity-40"
              @click="emit('recargar')"
            >
              {{ cargando ? 'Actualizando...' : 'Actualizar lista' }}
            </button>
          </div>

          <p v-if="cargando && voluntarios.length === 0" class="py-4 text-center text-xs text-cacao">
            Cargando voluntarios...
          </p>

          <ul v-else class="space-y-2">
            <li
              v-for="item in voluntarios"
              :key="item.id"
              class="rounded-lg border p-2.5 text-xs transition"
              :class="
                item.activo
                  ? 'border-[#e6d8cc] bg-crema'
                  : 'border-[#eadbd0] bg-[#f4ede7] opacity-75'
              "
            >
              <div v-if="editandoId === item.id" class="space-y-2">
                <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    v-model="nombreEdit"
                    type="text"
                    placeholder="Nombre completo"
                    class="rounded-md border border-[#d6c5b8] bg-crema-calida px-2.5 py-1 text-xs text-espresso focus:border-canela focus:outline-none"
                  />
                  <input
                    v-model="telefonoEdit"
                    type="tel"
                    placeholder="Teléfono"
                    class="rounded-md border border-[#d6c5b8] bg-crema-calida px-2.5 py-1 text-xs text-espresso focus:border-canela focus:outline-none"
                  />
                </div>
                <div class="flex justify-end gap-1.5">
                  <button
                    type="button"
                    class="cursor-pointer rounded px-2 py-1 text-[11px] text-cacao hover:bg-canela-suave"
                    @click="cancelarEdicion"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    :disabled="!nombreEdit.trim() || guardando || !enLinea"
                    class="cursor-pointer rounded bg-canela px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-canela-oscuro disabled:opacity-50"
                    @click="guardarEdicion(item.id)"
                  >
                    Guardar
                  </button>
                </div>
              </div>

              <div v-else class="flex flex-wrap items-center justify-between gap-2">
                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span class="font-semibold text-espresso">
                      {{ item.nombre }}
                    </span>
                    <span
                      v-if="item.id === voluntarioActualId"
                      class="rounded bg-[#ebd5c8] px-1.5 py-0.5 text-[10px] font-semibold text-espresso"
                    >
                      Tú
                    </span>
                    <span
                      class="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase"
                      :class="
                        item.rol === 'admin'
                          ? 'bg-arena text-espresso'
                          : 'bg-[#efe4da] text-cacao'
                      "
                    >
                      {{ item.rol }}
                    </span>
                    <span
                      v-if="!item.activo"
                      class="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-800"
                    >
                      Inactivo
                    </span>
                    <span
                      v-else-if="!item.auth_user_id"
                      class="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-900"
                      title="Aún no ha iniciado sesión por primera vez"
                    >
                      Pendiente 1er ingreso
                    </span>
                  </div>
                  <p class="mt-0.5 truncate text-[11px] text-cacao">
                    {{ item.email }}
                    <span v-if="item.telefono"> · {{ item.telefono }}</span>
                  </p>
                </div>

                <div class="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    :disabled="guardando || !enLinea"
                    class="cursor-pointer rounded border border-[#dccbbf] bg-crema-calida px-2 py-1 text-[11px] font-medium text-espresso hover:bg-canela-suave disabled:opacity-40"
                    @click="iniciarEdicion(item)"
                  >
                    Editar
                  </button>
                  <button
                    v-if="item.id !== voluntarioActualId"
                    type="button"
                    :disabled="guardando || !enLinea"
                    class="cursor-pointer rounded border border-[#dccbbf] bg-crema-calida px-2 py-1 text-[11px] font-medium text-espresso hover:bg-canela-suave disabled:opacity-40"
                    @click="alternarRol(item)"
                  >
                    {{ item.rol === 'admin' ? 'Hacer voluntario' : 'Hacer admin' }}
                  </button>
                  <button
                    v-if="item.id !== voluntarioActualId"
                    type="button"
                    :disabled="guardando || !enLinea"
                    class="cursor-pointer rounded border px-2 py-1 text-[11px] font-medium disabled:opacity-40"
                    :class="
                      item.activo
                        ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                    "
                    @click="alternarActivo(item)"
                  >
                    {{ item.activo ? 'Desactivar' : 'Activar' }}
                  </button>
                </div>
              </div>
            </li>
          </ul>
        </div>
      </div>

      <div class="mt-4 flex justify-end border-t border-[#efe4da] pt-3">
        <button
          type="button"
          :disabled="guardando"
          class="cursor-pointer rounded-lg border border-[#dccbbf] bg-crema px-3.5 py-1.5 text-xs font-semibold text-espresso hover:bg-canela-suave disabled:opacity-40"
          @click="emit('cerrar')"
        >
          Cerrar
        </button>
      </div>
    </div>
  </div>
</template>
