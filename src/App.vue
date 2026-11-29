<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import AgendaSemanal from './components/AgendaSemanal.vue'
import LoginVoluntario from './components/LoginVoluntario.vue'
import { useAuthVoluntario } from './composables/useAuthVoluntario'

const { voluntario, cargandoSesion, inicializarAuth, limpiarSuscripcionAuth } =
  useAuthVoluntario()

onMounted(() => {
  void inicializarAuth()
})

onUnmounted(() => {
  limpiarSuscripcionAuth()
})
</script>

<template>
  <main class="min-h-screen bg-crema text-espresso">
    <div
      v-if="cargandoSesion"
      class="flex min-h-screen items-center justify-center p-4 text-sm font-medium text-cacao"
    >
      Verificando sesión de voluntario...
    </div>

    <AgendaSemanal v-else-if="voluntario" />

    <LoginVoluntario v-else />
  </main>
</template>
