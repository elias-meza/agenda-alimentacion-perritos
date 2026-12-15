<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useAuthVoluntario } from '../composables/useAuthVoluntario'
import argosMosqueterosImg from '../assets/dogs/Argos-y-Mosqueteros.webp'

type ModoLogin = 'login' | 'activar' | 'recuperar'

const {
  iniciandoSesion,
  procesandoPassword,
  errorAuth,
  iniciarSesion,
  activarCuenta,
  solicitarRecuperacionPassword,
  limpiarErrorAuth,
} = useAuthVoluntario()

const modo = ref<ModoLogin>('login')
const email = ref('')
const password = ref('')
const confirmarPassword = ref('')
const mostrarPassword = ref(false)
const mensajeExito = ref<string | null>(null)
const errorLocal = ref<string | null>(null)
const enLinea = ref(typeof navigator !== 'undefined' ? navigator.onLine : true)

const ocupado = computed(() => iniciandoSesion.value || procesandoPassword.value)
const errorVisible = computed(() => errorLocal.value ?? errorAuth.value)

function actualizarConexion() {
  enLinea.value = typeof navigator !== 'undefined' ? navigator.onLine : true
}

function cambiarModo(nuevoModo: ModoLogin) {
  if (ocupado.value) return
  modo.value = nuevoModo
  password.value = ''
  confirmarPassword.value = ''
  mostrarPassword.value = false
  errorLocal.value = null
  mensajeExito.value = null
  limpiarErrorAuth()
}

async function enviarLogin() {
  if (!email.value.trim() || !password.value || ocupado.value || !enLinea.value) return
  errorLocal.value = null
  mensajeExito.value = null
  await iniciarSesion(email.value, password.value)
}

async function enviarActivacion() {
  if (!email.value.trim() || !password.value || ocupado.value || !enLinea.value) return
  errorLocal.value = null
  mensajeExito.value = null

  if (password.value.length < 6) {
    errorLocal.value = 'La contraseña debe tener al menos 6 caracteres.'
    return
  }
  if (password.value !== confirmarPassword.value) {
    errorLocal.value = 'Las contraseñas no coinciden.'
    return
  }

  const res = await activarCuenta(email.value, password.value)
  if (res.ok && res.requiereConfirmacionEmail) {
    const correoUsado = email.value.trim()
    cambiarModo('login')
    email.value = correoUsado
    mensajeExito.value =
      '¡Contraseña creada! Revisa tu correo para confirmar el enlace y luego inicia sesión.'
  }
}

async function enviarRecuperacion() {
  if (!email.value.trim() || ocupado.value || !enLinea.value) return
  errorLocal.value = null
  mensajeExito.value = null

  const ok = await solicitarRecuperacionPassword(email.value)
  if (ok) {
    mensajeExito.value =
      'Si tu correo está registrado, recibirás un enlace para crear una nueva contraseña.'
  }
}

onMounted(() => {
  window.addEventListener('online', actualizarConexion)
  window.addEventListener('offline', actualizarConexion)
})

onUnmounted(() => {
  window.removeEventListener('online', actualizarConexion)
  window.removeEventListener('offline', actualizarConexion)
})
</script>

<template>
  <section class="mx-auto flex min-h-screen max-w-md flex-col justify-center p-3 sm:p-6">
    <div class="overflow-hidden rounded-2xl border border-[#e6d8cc] bg-crema-calida p-5 shadow-sm sm:p-7">
      <div class="-mx-5 -mt-5 mb-4 border-b border-[#efe4da] bg-gradient-to-b from-arena-suave to-crema-calida px-4 pt-3 pb-0 sm:-mx-7 sm:-mt-7 sm:mb-5 sm:px-6 sm:pt-4">
        <!-- Foto grupal: Argos y Mosqueteros (720×385, fondo transparente, 67 KB) -->
        <div class="flex items-end justify-center">
          <img
            :src="argosMosqueterosImg"
            alt="Argos y Mosqueteros esperando su alimento"
            class="max-h-32 w-full max-w-xs object-contain object-bottom drop-shadow-sm sm:max-h-44 sm:max-w-sm"
          />
        </div>
      </div>

      <div class="flex flex-col items-center text-center">
        <h1 class="text-xl font-bold text-espresso">
          Agenda Perritos Comunitarios
        </h1>
        <p class="mt-1 text-xs text-cacao">
          <template v-if="modo === 'login'">
            Ingresa con tu cuenta de voluntario registrado para tomar o consultar jornadas.
          </template>
          <template v-else-if="modo === 'activar'">
            Si el administrador ya habilitó tu correo, crea aquí tu contraseña de primer ingreso.
          </template>
          <template v-else>
            Te enviaremos un correo con un enlace para definir una nueva contraseña.
          </template>
        </p>
      </div>

      <div
        v-if="!enLinea"
        class="mt-4 rounded-lg border border-[#e3be7c] bg-arena-suave px-3 py-2 text-xs text-espresso"
      >
        Sin conexión a internet. Conéctate para gestionar tu acceso.
      </div>

      <div
        v-if="mensajeExito"
        class="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900"
      >
        {{ mensajeExito }}
      </div>

      <div
        v-if="errorVisible"
        class="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
      >
        {{ errorVisible }}
      </div>

      <!-- Modo: Iniciar sesión -->
      <form v-if="modo === 'login'" class="mt-4 space-y-3 sm:mt-5 sm:space-y-4" @submit.prevent="enviarLogin">
        <div>
          <label for="login-email" class="block text-xs font-medium text-espresso">
            Correo electrónico
          </label>
          <input
            id="login-email"
            v-model="email"
            type="email"
            autocomplete="email"
            required
            placeholder="voluntario@ejemplo.com"
            :disabled="ocupado"
            class="mt-1 w-full rounded-lg border border-[#d6c5b8] bg-crema-calida px-3 py-2 text-sm text-espresso placeholder:text-cacao/65 focus:border-canela focus:outline-none disabled:bg-[#f2eae3]"
          />
        </div>

        <div>
          <label for="login-password" class="block text-xs font-medium text-espresso">
            Contraseña
          </label>
          <div class="relative mt-1">
            <input
              id="login-password"
              v-model="password"
              :type="mostrarPassword ? 'text' : 'password'"
              autocomplete="current-password"
              required
              placeholder="••••••••"
              :disabled="ocupado"
              class="w-full rounded-lg border border-[#d6c5b8] bg-crema-calida px-3 py-2 pr-16 text-sm text-espresso placeholder:text-cacao/65 focus:border-canela focus:outline-none disabled:bg-[#f2eae3]"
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

        <button
          type="submit"
          class="w-full cursor-pointer rounded-lg bg-canela px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-canela-oscuro disabled:cursor-not-allowed disabled:opacity-50"
          :disabled="!email.trim() || !password || ocupado || !enLinea"
        >
          {{ iniciandoSesion ? 'Ingresando...' : 'Iniciar sesión' }}
        </button>

        <div class="flex flex-col items-center gap-1.5 pt-1 text-xs">
          <button
            type="button"
            class="cursor-pointer font-medium text-canela hover:underline"
            @click="cambiarModo('activar')"
          >
            ¿Primer ingreso? Crea tu contraseña
          </button>
          <button
            type="button"
            class="cursor-pointer text-cacao hover:text-espresso hover:underline"
            @click="cambiarModo('recuperar')"
          >
            ¿Olvidaste tu contraseña?
          </button>
        </div>
      </form>

      <!-- Modo: Crear contraseña (primer ingreso) -->
      <form v-else-if="modo === 'activar'" class="mt-4 space-y-3 sm:mt-5 sm:space-y-4" @submit.prevent="enviarActivacion">
        <div>
          <label for="activar-email" class="block text-xs font-medium text-espresso">
            Correo registrado por el administrador
          </label>
          <input
            id="activar-email"
            v-model="email"
            type="email"
            autocomplete="email"
            required
            placeholder="voluntario@ejemplo.com"
            :disabled="ocupado"
            class="mt-1 w-full rounded-lg border border-[#d6c5b8] bg-crema-calida px-3 py-2 text-sm text-espresso placeholder:text-cacao/65 focus:border-canela focus:outline-none disabled:bg-[#f2eae3]"
          />
        </div>

        <div>
          <label for="activar-password" class="block text-xs font-medium text-espresso">
            Nueva contraseña (mín. 6 caracteres)
          </label>
          <div class="relative mt-1">
            <input
              id="activar-password"
              v-model="password"
              :type="mostrarPassword ? 'text' : 'password'"
              autocomplete="new-password"
              minlength="6"
              required
              placeholder="••••••••"
              :disabled="ocupado"
              class="w-full rounded-lg border border-[#d6c5b8] bg-crema-calida px-3 py-2 pr-16 text-sm text-espresso placeholder:text-cacao/65 focus:border-canela focus:outline-none disabled:bg-[#f2eae3]"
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
          <label for="activar-confirmar" class="block text-xs font-medium text-espresso">
            Confirmar contraseña
          </label>
          <input
            id="activar-confirmar"
            v-model="confirmarPassword"
            :type="mostrarPassword ? 'text' : 'password'"
            autocomplete="new-password"
            minlength="6"
            required
            placeholder="••••••••"
            :disabled="ocupado"
            class="mt-1 w-full rounded-lg border border-[#d6c5b8] bg-crema-calida px-3 py-2 text-sm text-espresso placeholder:text-cacao/65 focus:border-canela focus:outline-none disabled:bg-[#f2eae3]"
          />
        </div>

        <button
          type="submit"
          class="w-full cursor-pointer rounded-lg bg-canela px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-canela-oscuro disabled:cursor-not-allowed disabled:opacity-50"
          :disabled="!email.trim() || !password || !confirmarPassword || ocupado || !enLinea"
        >
          {{ procesandoPassword ? 'Creando contraseña...' : 'Crear contraseña e ingresar' }}
        </button>

        <div class="text-center">
          <button
            type="button"
            class="cursor-pointer text-xs font-medium text-cacao hover:text-espresso hover:underline"
            @click="cambiarModo('login')"
          >
            ← Volver a iniciar sesión
          </button>
        </div>
      </form>

      <!-- Modo: Recuperar / restablecer contraseña -->
      <form v-else class="mt-4 space-y-3 sm:mt-5 sm:space-y-4" @submit.prevent="enviarRecuperacion">
        <div>
          <label for="recuperar-email" class="block text-xs font-medium text-espresso">
            Correo electrónico
          </label>
          <input
            id="recuperar-email"
            v-model="email"
            type="email"
            autocomplete="email"
            required
            placeholder="voluntario@ejemplo.com"
            :disabled="ocupado"
            class="mt-1 w-full rounded-lg border border-[#d6c5b8] bg-crema-calida px-3 py-2 text-sm text-espresso placeholder:text-cacao/65 focus:border-canela focus:outline-none disabled:bg-[#f2eae3]"
          />
        </div>

        <button
          type="submit"
          class="w-full cursor-pointer rounded-lg bg-canela px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-canela-oscuro disabled:cursor-not-allowed disabled:opacity-50"
          :disabled="!email.trim() || ocupado || !enLinea"
        >
          {{ procesandoPassword ? 'Enviando enlace...' : 'Enviar enlace de recuperación' }}
        </button>

        <div class="text-center">
          <button
            type="button"
            class="cursor-pointer text-xs font-medium text-cacao hover:text-espresso hover:underline"
            @click="cambiarModo('login')"
          >
            ← Volver a iniciar sesión
          </button>
        </div>
      </form>

      <p class="mt-4 border-t border-[#efe4da] pt-2.5 text-center text-[11px] text-cacao sm:mt-5 sm:pt-3">
        Acceso exclusivo para voluntarios registrados de Argos y Mosqueteros.
      </p>
    </div>
  </section>
</template>
