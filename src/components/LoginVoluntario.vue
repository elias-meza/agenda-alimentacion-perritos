<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useAuthVoluntario } from '../composables/useAuthVoluntario'
import argosMosqueterosAnioNuevoImg from '../assets/dogs/Argos-y-Mosqueteros-Anio-Nuevo.webp'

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
const tituloModo = computed(() => ({
  login: 'Iniciar sesión',
  activar: 'Crear contraseña',
  recuperar: 'Recuperar contraseña',
}[modo.value]))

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
  <section class="mx-auto flex min-h-screen max-w-md flex-col justify-center p-3 sm:p-6 lg:grid lg:max-w-none lg:grid-cols-2 lg:p-0">
    <div class="overflow-hidden rounded-2xl border border-[#e6d8cc] bg-crema-calida shadow-sm lg:contents">
      <div class="relative flex flex-col items-center overflow-hidden border-b border-[#efe4da] bg-linear-to-b from-arena-suave to-crema-calida px-4 pt-3 text-center sm:px-6 sm:pt-4 lg:justify-center lg:border-0 lg:bg-linear-to-br lg:from-[color-mix(in_srgb,var(--color-arena-suave),var(--color-cacao)_9%)] lg:to-[color-mix(in_srgb,var(--color-crema),var(--color-cacao)_10%)] lg:px-10 lg:py-12">
        <svg
          aria-hidden="true"
          focusable="false"
          viewBox="0 0 184 252"
          class="pointer-events-none absolute -top-1 -right-3 hidden w-48 fill-canela/10 lg:block"
        >
          <defs>
            <g id="huella-login">
              <ellipse cx="10" cy="21" rx="7" ry="10" transform="rotate(-25 10 21)" />
              <ellipse cx="25" cy="12" rx="7" ry="11" transform="rotate(-9 25 12)" />
              <ellipse cx="42" cy="12" rx="7" ry="11" transform="rotate(9 42 12)" />
              <ellipse cx="57" cy="21" rx="7" ry="10" transform="rotate(25 57 21)" />
              <path d="M33.5 26C24 26 23 33 18 37c-5 4-8 10-4 15 4 6 12 2 19.5 2S49 58 53 52c4-5 1-11-4-15-5-4-6-11-15.5-11Z" />
            </g>
          </defs>
          <use href="#huella-login" transform="translate(0 51) rotate(-28) scale(.82)" />
          <use href="#huella-login" transform="translate(176 50) rotate(149) scale(1.26)" />
          <use href="#huella-login" transform="translate(84 128) rotate(-22) scale(.85)" />
          <use href="#huella-login" transform="translate(161 192) rotate(27) scale(.63)" />
        </svg>
        <svg
          aria-hidden="true"
          focusable="false"
          viewBox="0 0 198 240"
          class="pointer-events-none absolute -bottom-1 -left-4 hidden w-48 fill-canela/10 lg:block"
        >
          <use href="#huella-login" transform="translate(6 0) rotate(21) scale(.7)" />
          <use href="#huella-login" transform="translate(42 66) rotate(-21) scale(.84)" />
          <use href="#huella-login" transform="translate(52 134) rotate(31) scale(1.27)" />
          <use href="#huella-login" transform="translate(163 135) rotate(25) scale(.83)" />
        </svg>

        <div class="relative flex w-full flex-col items-center lg:-translate-y-6">
          <img
            :src="argosMosqueterosAnioNuevoImg"
            alt="Ilustración de Año Nuevo de Argos y Mosqueteros"
            width="720"
            height="416"
            class="h-auto max-h-32 w-full max-w-xs object-contain object-bottom drop-shadow-sm sm:max-h-44 sm:max-w-sm lg:max-h-none lg:max-w-[34.25rem] lg:drop-shadow-none"
          />
          <h1 class="mt-6 hidden text-3xl font-bold tracking-[-0.01em] text-espresso lg:block xl:text-[2.125rem] xl:leading-tight">
            Agenda Perritos Comunitarios
          </h1>
          <p class="mt-3 hidden max-w-[33rem] text-base leading-6 text-espresso lg:block">
            Coordina las jornadas AM y PM de alimentación para los perritos de la comunidad. Acceso exclusivo para voluntarios registrados de Argos y Mosqueteros.
          </p>
          <div class="mt-6 hidden items-center gap-1.5 rounded-md bg-canela/10 px-2.5 py-1 text-[13px] leading-5 text-espresso lg:inline-flex">
            <svg aria-hidden="true" focusable="false" viewBox="0 0 67 56" class="size-3.5 fill-current">
              <use href="#huella-login" />
            </svg>
            <span>Comunidad Argos y Mosqueteros</span>
          </div>
        </div>
      </div>

      <div class="p-5 pt-4 sm:p-7 sm:pt-5 lg:w-full lg:max-w-[430px] lg:place-self-center lg:rounded-2xl lg:border lg:border-cacao/15 lg:bg-white lg:p-[30px] lg:shadow-sm">
        <div class="flex flex-col items-center text-center">
          <h1 class="text-xl font-bold text-espresso lg:hidden">
            Agenda Perritos Comunitarios
          </h1>
          <h2 class="hidden text-[22px] leading-7 font-bold text-espresso lg:block">
            {{ tituloModo }}
          </h2>
          <p class="mt-1 text-xs text-cacao lg:text-[13px] lg:leading-[18px]">
            <template v-if="modo === 'login'">
              Ingresa con tu cuenta de voluntario<span class="lg:hidden"> registrado</span> para tomar o consultar jornadas.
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
        <form v-if="modo === 'login'" class="mt-4 space-y-3 sm:mt-5 sm:space-y-4 lg:space-y-[18px]" @submit.prevent="enviarLogin">
          <div>
            <label for="login-email" class="block text-xs font-medium text-espresso lg:text-sm">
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
              class="mt-1 w-full rounded-lg border border-[#d6c5b8] bg-crema-calida px-3 py-2 text-sm text-espresso placeholder:text-cacao/65 focus:border-canela focus:outline-none disabled:bg-[#f2eae3] lg:border-cacao/25 lg:enabled:bg-white"
            />
          </div>

          <div>
            <label for="login-password" class="block text-xs font-medium text-espresso lg:text-sm">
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
                class="w-full rounded-lg border border-[#d6c5b8] bg-crema-calida px-3 py-2 pr-16 text-sm text-espresso placeholder:text-cacao/65 focus:border-canela focus:outline-none disabled:bg-[#f2eae3] lg:border-cacao/25 lg:enabled:bg-white"
              />
              <button
                type="button"
                class="absolute inset-y-0 right-2 cursor-pointer px-1.5 text-xs font-medium text-cacao hover:text-espresso lg:inset-y-1.5 lg:rounded lg:bg-crema"
                @click="mostrarPassword = !mostrarPassword"
              >
                {{ mostrarPassword ? 'Ocultar' : 'Ver' }}
              </button>
            </div>
          </div>

          <button
            type="submit"
            class="w-full cursor-pointer rounded-lg bg-canela px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-canela-oscuro disabled:cursor-not-allowed disabled:opacity-50 lg:py-3 lg:disabled:opacity-80"
            :disabled="!email.trim() || !password || ocupado || !enLinea"
          >
            {{ iniciandoSesion ? 'Ingresando...' : 'Iniciar sesión' }}
          </button>

          <div class="flex flex-col items-center gap-1.5 pt-1 text-xs lg:gap-1 lg:text-[13px]">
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
        <form v-else-if="modo === 'activar'" class="mt-4 space-y-3 sm:mt-5 sm:space-y-4 lg:space-y-[18px]" @submit.prevent="enviarActivacion">
          <div>
            <label for="activar-email" class="block text-xs font-medium text-espresso lg:text-sm">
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
              class="mt-1 w-full rounded-lg border border-[#d6c5b8] bg-crema-calida px-3 py-2 text-sm text-espresso placeholder:text-cacao/65 focus:border-canela focus:outline-none disabled:bg-[#f2eae3] lg:border-cacao/25 lg:enabled:bg-white"
            />
          </div>

          <div>
            <label for="activar-password" class="block text-xs font-medium text-espresso lg:text-sm">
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
                class="w-full rounded-lg border border-[#d6c5b8] bg-crema-calida px-3 py-2 pr-16 text-sm text-espresso placeholder:text-cacao/65 focus:border-canela focus:outline-none disabled:bg-[#f2eae3] lg:border-cacao/25 lg:enabled:bg-white"
              />
              <button
                type="button"
                class="absolute inset-y-0 right-2 cursor-pointer px-1.5 text-xs font-medium text-cacao hover:text-espresso lg:inset-y-1.5 lg:rounded lg:bg-crema"
                @click="mostrarPassword = !mostrarPassword"
              >
                {{ mostrarPassword ? 'Ocultar' : 'Ver' }}
              </button>
            </div>
          </div>

          <div>
            <label for="activar-confirmar" class="block text-xs font-medium text-espresso lg:text-sm">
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
              class="mt-1 w-full rounded-lg border border-[#d6c5b8] bg-crema-calida px-3 py-2 text-sm text-espresso placeholder:text-cacao/65 focus:border-canela focus:outline-none disabled:bg-[#f2eae3] lg:border-cacao/25 lg:enabled:bg-white"
            />
          </div>

          <button
            type="submit"
            class="w-full cursor-pointer rounded-lg bg-canela px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-canela-oscuro disabled:cursor-not-allowed disabled:opacity-50 lg:py-3 lg:disabled:opacity-80"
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
        <form v-else class="mt-4 space-y-3 sm:mt-5 sm:space-y-4 lg:space-y-[18px]" @submit.prevent="enviarRecuperacion">
          <div>
            <label for="recuperar-email" class="block text-xs font-medium text-espresso lg:text-sm">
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
              class="mt-1 w-full rounded-lg border border-[#d6c5b8] bg-crema-calida px-3 py-2 text-sm text-espresso placeholder:text-cacao/65 focus:border-canela focus:outline-none disabled:bg-[#f2eae3] lg:border-cacao/25 lg:enabled:bg-white"
            />
          </div>

          <button
            type="submit"
            class="w-full cursor-pointer rounded-lg bg-canela px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-canela-oscuro disabled:cursor-not-allowed disabled:opacity-50 lg:py-3 lg:disabled:opacity-80"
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

        <p class="mt-4 border-t border-[#efe4da] pt-2.5 text-center text-[11px] text-cacao sm:mt-5 sm:pt-3 lg:mt-9 lg:border-0 lg:pt-0 lg:text-xs lg:leading-[18px]">
          Acceso exclusivo para voluntarios registrados de Argos y Mosqueteros.
        </p>
      </div>
    </div>
  </section>
</template>
