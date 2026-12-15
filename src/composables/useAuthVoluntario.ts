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
const MIN_LONGITUD_PASSWORD = 6

const voluntario = ref<Voluntario | null>(null)
const cargandoSesion = ref(true)
const iniciandoSesion = ref(false)
const procesandoPassword = ref(false)
const requiereDefinirPassword = ref(false)
const errorAuth = ref<string | null>(null)

let inicializado = false
let authSubscription: Subscription | null = null
let verificacionEnCurso: Promise<boolean> | null = null

function detectarFlujoRecoveryEnUrl(): boolean {
    if (typeof window === 'undefined') return false
    const combinado = `${window.location.search}${window.location.hash}`.toLowerCase()
    return combinado.includes('type=recovery') || combinado.includes('type=invite')
}

function limpiarParametrosAuthEnUrl() {
    if (typeof window === 'undefined') return
    const combinado = `${window.location.search}${window.location.hash}`.toLowerCase()
    if (
        combinado.includes('access_token=') ||
        combinado.includes('type=recovery') ||
        combinado.includes('type=invite') ||
        combinado.includes('code=')
    ) {
        window.history.replaceState({}, document.title, window.location.pathname)
    }
}

function obtenerRedirectUrl(): string | undefined {
    if (typeof window === 'undefined') return undefined
    return `${window.location.origin}${window.location.pathname}`
}

if (detectarFlujoRecoveryEnUrl()) {
    requiereDefinirPassword.value = true
}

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
    if (lower.includes('already registered')) {
        return 'Este correo ya tiene una cuenta creada. Usa "¿Olvidaste tu contraseña?" para definir una nueva.'
    }
    if (lower.includes('signups not allowed')) {
        return 'El registro de nuevas claves por correo está deshabilitado en Supabase Auth. Pide al administrador habilitarlo o solicita recuperación.'
    }
    if (lower.includes('different from the old password') || lower.includes('same_password')) {
        return 'La nueva contraseña debe ser distinta a la actual.'
    }
    if (lower.includes('password should be at least') || lower.includes('weak_password')) {
        return `La contraseña debe tener al menos ${MIN_LONGITUD_PASSWORD} caracteres.`
    }
    if (lower.includes('email rate limit exceeded')) {
        return 'Se ha excedido el límite de solicitudes por correo. Inténtalo más tarde.'
    }
    
    return 'No se pudo completar la operación. Verifica los datos e intenta nuevamente.'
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
            if (detectarFlujoRecoveryEnUrl()) {
                requiereDefinirPassword.value = true
            }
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
                requiereDefinirPassword.value = false
                return
            }
            if (event === 'PASSWORD_RECOVERY') {
                requiereDefinirPassword.value = true
                void validarVoluntarioEnServidor(session.user.id)
                return
            }
            if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
                if (detectarFlujoRecoveryEnUrl()) {
                    requiereDefinirPassword.value = true
                }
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

    async function activarCuenta(
        email: string,
        password: string
    ): Promise<{ ok: boolean; requiereConfirmacionEmail?: boolean }> {
        if (!estaEnLinea()) {
            errorAuth.value = 'Sin conexión a internet. Conéctate para crear tu contraseña.'
            return { ok: false }
        }

        const correoLimpio = email.trim().toLowerCase()
        if (!correoLimpio || !password) {
            errorAuth.value = 'Ingresa tu correo y define una contraseña.'
            return { ok: false }
        }
        if (password.length < MIN_LONGITUD_PASSWORD) {
            errorAuth.value = `La contraseña debe tener al menos ${MIN_LONGITUD_PASSWORD} caracteres.`
            return { ok: false }
        }

        procesandoPassword.value = true
        errorAuth.value = null

        try {
            const { data: habilitado, error: errorRpc } = await supabase.rpc(
                'puede_activar_voluntario',
                { p_email: correoLimpio }
            )

            if (errorRpc) {
                const msg = (errorRpc.message ?? '').toLowerCase()
                if (
                    errorRpc.code === 'PGRST202' ||
                    errorRpc.code === '42883' ||
                    msg.includes('could not find the function')
                ) {
                    errorAuth.value =
                        'Falta actualizar supabase/schema.sql en Supabase para activar cuentas desde la app.'
                } else {
                    errorAuth.value = 'No se pudo verificar si tu correo está habilitado.'
                }
                return { ok: false }
            }

            if (!habilitado) {
                errorAuth.value =
                    'Este correo no está habilitado para primer ingreso o ya tiene una contraseña creada. Si ya tenías cuenta, usa "¿Olvidaste tu contraseña?".'
                return { ok: false }
            }

            const redirectTo = obtenerRedirectUrl()
            const { data, error } = await supabase.auth.signUp({
                email: correoLimpio,
                password,
                options: redirectTo ? { emailRedirectTo: redirectTo } : undefined,
            })

            if (error) {
                errorAuth.value = traducirErrorAuth(error.message)
                return { ok: false }
            }

            if (data.session && data.user) {
                const ok = await validarVoluntarioEnServidor(data.user.id)
                return { ok }
            }

            if (data.user) {
                // En Supabase, si el usuario ya existía con confirmación pendiente, identities suele venir vacío
                if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
                    errorAuth.value =
                        'Este correo ya tiene una cuenta registrada. Usa "¿Olvidaste tu contraseña?" para restablecerla.'
                    return { ok: false }
                }
                return { ok: true, requiereConfirmacionEmail: true }
            }

            errorAuth.value = 'No se pudo completar el registro de contraseña.'
            return { ok: false }
        } catch {
            errorAuth.value = 'No se pudo conectar para crear tu contraseña.'
            return { ok: false }
        } finally {
            procesandoPassword.value = false
        }
    }

    async function solicitarRecuperacionPassword(email: string): Promise<boolean> {
        if (!estaEnLinea()) {
            errorAuth.value = 'Sin conexión a internet. Conéctate para recuperar tu contraseña.'
            return false
        }

        const correoLimpio = email.trim().toLowerCase()
        if (!correoLimpio) {
            errorAuth.value = 'Ingresa tu correo electrónico.'
            return false
        }

        procesandoPassword.value = true
        errorAuth.value = null

        try {
            const redirectTo = obtenerRedirectUrl()
            const { error } = await supabase.auth.resetPasswordForEmail(
                correoLimpio,
                redirectTo ? { redirectTo } : undefined
            )

            if (error) {
                errorAuth.value = traducirErrorAuth(error.message)
                return false
            }

            return true
        } catch {
            errorAuth.value = 'No se pudo enviar el correo de recuperación.'
            return false
        } finally {
            procesandoPassword.value = false
        }
    }

    async function actualizarPassword(nuevaPassword: string): Promise<boolean> {
        if (!estaEnLinea()) {
            errorAuth.value = 'Sin conexión a internet. Conéctate para actualizar tu contraseña.'
            return false
        }

        if (!nuevaPassword || nuevaPassword.length < MIN_LONGITUD_PASSWORD) {
            errorAuth.value = `La nueva contraseña debe tener al menos ${MIN_LONGITUD_PASSWORD} caracteres.`
            return false
        }

        procesandoPassword.value = true
        errorAuth.value = null

        try {
            const { error } = await supabase.auth.updateUser({
                password: nuevaPassword,
            })

            if (error) {
                errorAuth.value = traducirErrorAuth(error.message)
                return false
            }

            requiereDefinirPassword.value = false
            limpiarParametrosAuthEnUrl()
            return true
        } catch {
            errorAuth.value = 'No se pudo actualizar tu contraseña. Intenta nuevamente.'
            return false
        } finally {
            procesandoPassword.value = false
        }
    }

    function limpiarErrorAuth() {
        errorAuth.value = null
    }

    async function cerrarSesion() {
        const uid = voluntario.value?.auth_user_id ?? undefined
        limpiarVoluntarioCache(uid)
        voluntario.value = null
        requiereDefinirPassword.value = false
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
        procesandoPassword.value = false
        requiereDefinirPassword.value = false
        errorAuth.value = null
        verificacionEnCurso = null
    }

    return {
        voluntario,
        cargandoSesion,
        iniciandoSesion,
        procesandoPassword,
        requiereDefinirPassword,
        errorAuth,
        inicializarAuth,
        limpiarSuscripcionAuth,
        iniciarSesion,
        activarCuenta,
        solicitarRecuperacionPassword,
        actualizarPassword,
        limpiarErrorAuth,
        cerrarSesion,
        reiniciarEstadoParaPruebas,
    }
}
