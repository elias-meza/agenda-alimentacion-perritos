<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { useAuthVoluntario } from '../composables/useAuthVoluntario'

const { iniciandoSesion, errorAuth, iniciarSesion } = useAuthVoluntario()

const email = ref('')
const password = ref('')
const mostrarPassword = ref(false)
const enLinea = ref(typeof navigator !== 'undefined' ? navigator.onLine : true)

function actualizarConexion() {
  enLinea.value = typeof navigator !== 'undefined' ? navigator.onLine : true
}

async function enviarLogin() {
  if (!email.value.trim() || !password.value || iniciandoSesion.value || !enLinea.value) return
  await iniciarSesion(email.value, password.value)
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
  <section class="mx-auto flex min-h-screen max-w-md flex-col justify-center p-4 sm:p-6">
    <div class="rounded-2xl border border-[#e6d8cc] bg-crema-calida p-6 shadow-sm sm:p-7">
      <div class="flex flex-col items-center text-center">
        <span
          aria-hidden="true"
          class="flex h-14 w-14 items-center justify-center rounded-full bg-arena shadow-2xs ring-1 ring-espresso/10"
        >
          <svg viewBox="0 0 32 32" class="h-8 w-8">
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

        <h1 class="mt-3 text-xl font-bold text-espresso">
          Agenda Perritos Comunitarios
        </h1>
        <p class="mt-1 text-xs text-cacao">
          Ingresa con tu cuenta de voluntario registrado para tomar o consultar jornadas.
        </p>
      </div>

      <div
        v-if="!enLinea"
        class="mt-4 rounded-lg border border-[#e3be7c] bg-arena-suave px-3 py-2 text-xs text-espresso"
      >
        Sin conexión a internet. Conéctate para iniciar sesión.
      </div>

      <div
        v-if="errorAuth"
        class="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
      >
        {{ errorAuth }}
      </div>

      <form class="mt-5 space-y-4" @submit.prevent="enviarLogin">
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
            :disabled="iniciandoSesion"
            class="mt-1 w-full rounded-lg border border-[#d6c5b8] bg-crema-calida px-3 py-2 text-sm text-espresso placeholder:text-cacao/50 focus:border-canela focus:outline-none disabled:bg-[#f2eae3]"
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
              :disabled="iniciandoSesion"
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

        <button
          type="submit"
          class="w-full cursor-pointer rounded-lg bg-canela px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-canela-oscuro disabled:cursor-not-allowed disabled:opacity-50"
          :disabled="!email.trim() || !password || iniciandoSesion || !enLinea"
        >
          {{ iniciandoSesion ? 'Ingresando...' : 'Iniciar sesión' }}
        </button>
      </form>

      <p class="mt-5 border-t border-[#efe4da] pt-3 text-center text-[11px] text-cacao">
        Acceso exclusivo para voluntarios registrados de Argos y Mosqueteros.
      </p>
    </div>
  </section>
</template>
