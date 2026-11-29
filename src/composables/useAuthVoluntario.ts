import { ref } from 'vue'
import type { Subscription } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'

export type RolVoluntario = 'voluntario' | 'admin'

export interface Voluntario {
    id: string
    auth_user_id: string | null
    email: string
    nombre: string
    telefono: string | null
    rol: RolVoluntario
    activo: boolean
}

const CACHE_KEY_PREFIX = 'agenda_perritos_voluntario_'

const voluntario = ref<Voluntario | null>(null)
const cargandoSesion = ref(true)
const iniciandoSesion = ref(false)
const errorAuth = ref<string | null>(null)

let inicializado = false
let authSubscription: Subscription | null = null
let verificacionEnCurso: Promise<boolean> | null = null

function estaEnLinea(): boolean {
    return typeof navigator === 'undefined' ? true : navigator.onLine
}

function leerVoluntarioCache(userId: string): Voluntario | null {
    if (typeof localStorage === 'undefined') return null
    try {
        const raw = localStorage.getItem(`${CACHE_KEY_PREFIX}${userId}`)
        if (!raw) return null
        const parsed = JSON.parse(raw) as Partial<Voluntario>
        if (!parsed.id || !parsed.nombre || !parsed.email || parsed.activo !== true) {
            return null
        }
        return {
            id: parsed.id,
            auth_user_id: parsed.auth_user_id ?? userId,
            email: parsed.email,
            nombre: parsed.nombre,
            telefono: parsed.telefono ?? null,
            rol: parsed.rol === 'admin' ? 'admin' : 'voluntario',
            activo: true,
        }
    } catch {
        return null
    }
}

function guardarVoluntarioCache(userId: string, perfil: Voluntario) {
    if (typeof localStorage === 'undefined') return
    try {
        localStorage.setItem(`${CACHE_KEY_PREFIX}${userId}`, JSON.stringify(perfil))
    } catch {
        // Ignorar errores de almacenamiento (cuota o modo privado)
    }
}

function limpiarVoluntarioCache(userId?: string) {
    if (typeof localStorage === 'undefined') return
    try {
        if (userId) {
            localStorage.removeItem(`${CACHE_KEY_PREFIX}${userId}`)
            return
        }
        for (let i = localStorage.length - 1; i >= 0; i--) {
            const key = localStorage.key(i)
            if (key?.startsWith(CACHE_KEY_PREFIX)) {
                localStorage.removeItem(key)
            }
        }
    } catch {
        // Ignorar errores de almacenamiento
    }
}

function traducirErrorAuth(mensaje: string): string {
    const lower = mensaje.toLowerCase()
    if (lower.includes('invalid login credentials')) {
        return 'Correo o contraseña incorrectos.'
    }
    if (lower.includes('email not confirmed')) {
        return 'Debes confirmar tu correo antes de iniciar sesión.'
    }
    if (lower.includes('too many requests')) {
        return 'Demasiados intentos. Espera unos minutos e intenta nuevamente.'
    }
    return 'No se pudo iniciar sesión. Verifica tus credenciales.'
}

async function validarVoluntarioEnServidor(userId: string): Promise<boolean> {
    if (verificacionEnCurso) {
        return verificacionEnCurso
    }

    verificacionEnCurso = (async () => {
        if (!estaEnLinea()) {
            const cacheado = leerVoluntarioCache(userId)
            if (cacheado) {
                voluntario.value = cacheado
                return true
            }
            errorAuth.value = 'Sin conexión a internet. Conéctate para validar tu cuenta.'
            return false
        }

        try {
            const { data, error } = await supabase.rpc('obtener_voluntario_actual')

            if (error) {
                const cacheado = leerVoluntarioCache(userId)
                if (cacheado && !estaEnLinea()) {
                    voluntario.value = cacheado
                    return true
                }
                errorAuth.value = 'No se pudo verificar tu registro de voluntario.'
                voluntario.value = null
                return false
            }

            const registro = Array.isArray(data) ? data[0] : data
            if (!registro || !registro.activo) {
                limpiarVoluntarioCache(userId)
                voluntario.value = null
                errorAuth.value =
                    'Tu cuenta no está registrada o habilitada como voluntario activo.'
                await supabase.auth.signOut()
                return false
            }

            const perfil: Voluntario = {
                id: registro.id,
                auth_user_id: registro.auth_user_id ?? userId,
                email: registro.email,
                nombre: registro.nombre,
                telefono: registro.telefono ?? null,
                rol: registro.rol === 'admin' ? 'admin' : 'voluntario',
                activo: true,
            }
            voluntario.value = perfil
            guardarVoluntarioCache(userId, perfil)
            errorAuth.value = null
            return true
        } catch {
            const cacheado = leerVoluntarioCache(userId)
            if (cacheado) {
                voluntario.value = cacheado
                return true
            }
            voluntario.value = null
            errorAuth.value = 'No se pudo validar la sesión de voluntario.'
            return false
        } finally {
            verificacionEnCurso = null
        }
    })()

    return verificacionEnCurso
}

export function useAuthVoluntario() {
    async function inicializarAuth() {
        if (inicializado) return
        inicializado = true
        cargandoSesion.value = true

        try {
            const { data } = await supabase.auth.getSession()
            if (data.session?.user) {
                await validarVoluntarioEnServidor(data.session.user.id)
            } else {
                voluntario.value = null
            }
        } catch {
            voluntario.value = null
        } finally {
            cargandoSesion.value = false
        }

        const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
            if (event === 'SIGNED_OUT' || !session?.user) {
                voluntario.value = null
                return
            }
            if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
                void validarVoluntarioEnServidor(session.user.id)
            }
        })
        authSubscription = listener.subscription
    }

    function limpiarSuscripcionAuth() {
        authSubscription?.unsubscribe()
        authSubscription = null
        inicializado = false
    }

    async function iniciarSesion(email: string, password: string): Promise<boolean> {
        if (!estaEnLinea()) {
            errorAuth.value = 'Sin conexión a internet. Conéctate para iniciar sesión.'
            return false
        }

        const correoLimpio = email.trim()
        if (!correoLimpio || !password) {
            errorAuth.value = 'Ingresa tu correo y contraseña.'
            return false
        }

        iniciandoSesion.value = true
        errorAuth.value = null

        try {
            const { data, error } = await supabase.auth.signInWithPassword({
                email: correoLimpio,
                password,
            })

            if (error || !data.user) {
                errorAuth.value = error
                    ? traducirErrorAuth(error.message)
                    : 'No se pudo iniciar sesión.'
                return false
            }

            return await validarVoluntarioEnServidor(data.user.id)
        } catch {
            errorAuth.value = 'No se pudo conectar para iniciar sesión.'
            return false
        } finally {
            iniciandoSesion.value = false
        }
    }

    async function cerrarSesion() {
        const uid = voluntario.value?.auth_user_id ?? undefined
        limpiarVoluntarioCache(uid)
        voluntario.value = null
        errorAuth.value = null
        try {
            await supabase.auth.signOut()
        } catch {
            // Aunque falle la red al revocar token, limpiamos la sesión local
        }
    }

    function reiniciarEstadoParaPruebas() {
        limpiarSuscripcionAuth()
        voluntario.value = null
        cargandoSesion.value = false
        iniciandoSesion.value = false
        errorAuth.value = null
        verificacionEnCurso = null
    }

    return {
        voluntario,
        cargandoSesion,
        iniciandoSesion,
        errorAuth,
        inicializarAuth,
        limpiarSuscripcionAuth,
        iniciarSesion,
        cerrarSesion,
        reiniciarEstadoParaPruebas,
    }
}
