<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useAuthVoluntario } from '../composables/useAuthVoluntario'

const props = withDefaults(
  defineProps<{
    abierto: boolean
    obligatorio?: boolean
    enLinea?: boolean
  }>(),
  {
    obligatorio: false,
    enLinea: true,
  }
)

const emit = defineEmits<{
  cerrar: []
}>()

const {
  voluntario,
  procesandoPassword,
  errorAuth,
  actualizarPassword,
  cerrarSesion,
  limpiarErrorAuth,
} = useAuthVoluntario()

const nuevaPassword = ref('')
const confirmarPassword = ref('')
const mostrarPassword = ref(false)
const errorLocal = ref<string | null>(null)
const guardadoExitoso = ref(false)

const errorVisible = computed(() => errorLocal.value ?? errorAuth.value)

watch(
  () => props.abierto,
  (abierto) => {
    if (abierto) {
      nuevaPassword.value = ''
      confirmarPassword.value = ''
      mostrarPassword.value = false
      errorLocal.value = null
      guardadoExitoso.value = false
      limpiarErrorAuth()
    }
  },
  { immediate: true }
)

function intentarCerrar() {
  if (props.obligatorio || procesandoPassword.value) return
  emit('cerrar')
}

async function enviarCambioPassword() {
  if (procesandoPassword.value || !props.enLinea) return
  errorLocal.value = null
  guardadoExitoso.value = false

  if (nuevaPassword.value.length < 6) {
    errorLocal.value = 'La nueva contraseña debe tener al menos 6 caracteres.'
    return
  }
  if (nuevaPassword.value !== confirmarPassword.value) {
    errorLocal.value = 'Las contraseñas no coinciden.'
    return
  }

  const ok = await actualizarPassword(nuevaPassword.value)
  if (!ok) return

  guardadoExitoso.value = true
  nuevaPassword.value = ''
  confirmarPassword.value = ''
}
</script>

<template>
  <div
    v-if="abierto"
    class="fixed inset-0 z-50 flex items-center justify-center bg-espresso/45 p-4"
    @click.self="intentarCerrar"
  >
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-modal-password"
      class="w-full max-w-sm rounded-xl border border-[#e6d8cc] bg-crema-calida p-5 shadow-lg"
    >
      <div class="flex items-start justify-between gap-2">
        <div>
          <h2 id="titulo-modal-password" class="text-lg font-bold text-espresso">
            {{ obligatorio ? 'Define tu nueva contraseña' : 'Cambiar mi contraseña' }}
          </h2>
          <p class="mt-0.5 text-xs text-cacao">
            <template v-if="obligatorio">
              Hola <span class="font-semibold text-espresso">{{ voluntario?.nombre }}</span>, ingresa la nueva contraseña para tu cuenta.
            </template>
            <template v-else>
              Actualiza la contraseña de acceso para <span class="font-semibold text-espresso">{{ voluntario?.email }}</span>.
            </template>
          </p>
        </div>
        <button
          v-if="!obligatorio"
          type="button"
          :disabled="procesandoPassword"
          class="cursor-pointer rounded-lg px-2 py-1 text-sm font-medium text-cacao hover:bg-canela-suave disabled:opacity-40"
          @click="intentarCerrar"
        >
          ✕
        </button>
      </div>

      <div
        v-if="!enLinea"
        class="mt-3 rounded-lg border border-[#e3be7c] bg-arena-suave px-3 py-2 text-xs text-espresso"
      >
        Sin conexión a internet. Conéctate para actualizar tu contraseña.
      </div>

      <div
        v-if="guardadoExitoso"
        class="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900"
      >
        Contraseña actualizada correctamente.
      </div>

      <div
        v-if="errorVisible"
        class="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
      >
        {{ errorVisible }}
      </div>

      <form v-if="!guardadoExitoso" class="mt-4 space-y-3" @submit.prevent="enviarCambioPassword">
        <div>
          <label for="modal-nueva-password" class="block text-xs font-medium text-espresso">
            Nueva contraseña (mín. 6 caracteres)
          </label>
          <div class="relative mt-1">
            <input
              id="modal-nueva-password"
              v-model="nuevaPassword"
              :type="mostrarPassword ? 'text' : 'password'"
              autocomplete="new-password"
              minlength="6"
              required
              placeholder="••••••••"
              :disabled="procesandoPassword || !enLinea"
              class="w-full rounded-lg border border-[#d6c5b8] bg-crema-calida px-3 py-2 pr-16 text-sm text-espresso placeholder:text-cacao/50 focus:border-canela focus:outline-none disabled:bg-[#f2eae3]"
            />
            <button
              type="button"
              class="absolute inset-y-0 right-2 cursor-pointer px-1.5 text-xs font-medium text-cacao hover:text-espresso"
              @click="mostrarPassword = !mostrarPassword"
            >
              {{ mostrarPassword ? 'Ocultar' : 'Ver' }}
            </button>
          </div>
        </div>

        <div>
          <label for="modal-confirmar-password" class="block text-xs font-medium text-espresso">
            Confirmar contraseña
          </label>
          <input
            id="modal-confirmar-password"
            v-model="confirmarPassword"
            :type="mostrarPassword ? 'text' : 'password'"
            autocomplete="new-password"
            minlength="6"
            required
            placeholder="••••••••"
            :disabled="procesandoPassword || !enLinea"
            class="mt-1 w-full rounded-lg border border-[#d6c5b8] bg-crema-calida px-3 py-2 text-sm text-espresso placeholder:text-cacao/50 focus:border-canela focus:outline-none disabled:bg-[#f2eae3]"
          />
        </div>

        <div class="flex justify-end gap-2 pt-2">
          <button
            v-if="obligatorio"
            type="button"
            :disabled="procesandoPassword"
            class="cursor-pointer rounded-lg px-3 py-1.5 text-sm font-medium text-cacao hover:bg-canela-suave disabled:opacity-40"
            @click="cerrarSesion"
          >
            Cerrar sesión
          </button>
          <button
            v-else
            type="button"
            :disabled="procesandoPassword"
            class="cursor-pointer rounded-lg px-3 py-1.5 text-sm font-medium text-cacao hover:bg-canela-suave disabled:opacity-40"
            @click="intentarCerrar"
          >
            Cancelar
          </button>
          <button
            type="submit"
            :disabled="procesandoPassword || !enLinea || !nuevaPassword || !confirmarPassword"
            class="cursor-pointer rounded-lg bg-canela px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-canela-oscuro disabled:cursor-not-allowed disabled:opacity-50"
          >
            {{ procesandoPassword ? 'Guardando...' : 'Guardar contraseña' }}
          </button>
        </div>
      </form>

      <div v-else class="mt-4 flex justify-end">
        <button
          type="button"
          class="cursor-pointer rounded-lg bg-canela px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-canela-oscuro"
          @click="emit('cerrar')"
        >
          Listo
        </button>
      </div>
    </div>
  </div>
</template>
