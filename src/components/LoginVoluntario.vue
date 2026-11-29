<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { useAuthVoluntario } from '../composables/useAuthVoluntario'
import argosMosqueterosImg from '../assets/dogs/Argos-y-Mosqueteros.webp'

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
    <div class="overflow-hidden rounded-2xl border border-[#e6d8cc] bg-crema-calida p-6 shadow-sm sm:p-7">
      <div class="-mx-6 -mt-6 mb-5 border-b border-[#efe4da] bg-gradient-to-b from-arena-suave to-crema-calida px-4 pt-4 pb-0 sm:-mx-7 sm:-mt-7 sm:px-6">
        <!-- Foto grupal: Argos y Mosqueteros (720×385, fondo transparente, 67 KB) -->
        <div class="flex items-end justify-center">
          <img
            :src="argosMosqueterosImg"
            alt="Argos y Mosqueteros esperando su alimento"
            class="w-full max-w-xs object-contain object-bottom drop-shadow-sm sm:max-w-sm"
          />
        </div>
      </div>

      <div class="flex flex-col items-center text-center">
        <h1 class="text-xl font-bold text-espresso">
          Turno perruno
        </h1>
        <p class="mt-1 text-xs text-cacao">
          Agenda perritos comunitarios, ingresa con tu cuenta de voluntario registrado para tomar o consultar turnos.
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
