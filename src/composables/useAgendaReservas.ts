import { ref } from 'vue'
import { supabase } from '../lib/supabase'

export type Jornada = 'AM' | 'PM'
export type GrupoReserva = 'argos' | 'mosqueteros' | 'ambos'
export type GrupoZona = 'argos' | 'mosqueteros'

export interface ReservaDB {
    id: string
    fecha: string // "YYYY-MM-DD"
    jornada: Jornada
    grupo: GrupoReserva
    voluntario_id: string | null
    asignado_por_id?: string | null
    nombre_voluntario: string
    nota: string | null
    cupos: number
    estado: 'confirmada' | 'cancelada'
}

function estaEnLinea(): boolean {
    return typeof navigator === 'undefined' ? true : navigator.onLine
}

function respuestaConfirmaCancelacion(data: unknown, idReserva: string): boolean {
    if (data === true) return true
    if (typeof data === 'number') return data > 0
    if (Array.isArray(data)) return data.length > 0
    if (typeof data === 'object' && data !== null) {
        const registro = data as Record<string, unknown>
        if ('ok' in registro) return Boolean(registro.ok)
        if ('updated' in registro) return Boolean(registro.updated)
        if ('cancelada' in registro) return Boolean(registro.cancelada)
        if ('id' in registro) return registro.id === idReserva
        if ('estado' in registro) return registro.estado === 'cancelada'
        return Object.keys(registro).length > 0
    }
    return false
}

export function useAgendaReservas() {
    const reservas = ref<ReservaDB[]>([])
    const cargando = ref(false)
    const guardando = ref(false)
    const cancelandoId = ref<string | null>(null)
    const errorMensaje = ref<string | null>(null)
    let solicitudSemanaId = 0

    async function cargarSemana(fechaInicioISO: string, fechaFinISO: string) {
        const idActual = ++solicitudSemanaId
        cargando.value = true
        errorMensaje.value = null

        try {
            const { data, error } = await supabase
                .from('reservas')
                .select('id, fecha, jornada, grupo, voluntario_id, asignado_por_id, nombre_voluntario, nota, cupos, estado')
                .eq('estado', 'confirmada')
                .gte('fecha', fechaInicioISO)
                .lte('fecha', fechaFinISO)
                .order('creado_en', { ascending: true })

            if (idActual !== solicitudSemanaId) {
                return
            }

            if (error) {
                errorMensaje.value = estaEnLinea()
                    ? 'No se pudieron cargar las reservas de la semana.'
                    : 'Sin conexión a internet. Mostrando la última información disponible.'
                return
            }

            reservas.value = ((data ?? []) as Array<Partial<ReservaDB>>).map((r) => ({
                ...(r as ReservaDB),
                grupo: r.grupo ?? 'ambos',
                voluntario_id: r.voluntario_id ?? null,
            }))
        } catch {
            if (idActual === solicitudSemanaId) {
                errorMensaje.value = estaEnLinea()
                    ? 'No se pudieron cargar las reservas de la semana.'
                    : 'Sin conexión a internet. Mostrando la última información disponible.'
            }
        } finally {
            if (idActual === solicitudSemanaId) {
                cargando.value = false
            }
        }
    }

    async function reservarCupo(params: {
        fecha: string
        jornada: Jornada
        grupo: GrupoReserva
        nota?: string
        maxCupos: number
        bloquearJornada?: boolean
        voluntarioId?: string
    }): Promise<boolean> {
        if (!estaEnLinea()) {
            errorMensaje.value = 'Sin conexión a internet. Conéctate para registrar tu reserva.'
            return false
        }

        guardando.value = true
        errorMensaje.value = null

        try {
            const { data, error } = await supabase.rpc('crear_reserva_segura', {
                p_fecha: params.fecha,
                p_jornada: params.jornada,
                p_grupo: params.grupo,
                p_nota: params.nota ?? null,
                p_max_cupos: params.maxCupos,
                p_bloquear_jornada: params.bloquearJornada ?? false,
                p_voluntario_id: params.voluntarioId ?? null,
            })

            if (error) {
                const msg = error.message ?? ''
                if (msg.includes('SIN_CUPOS')) {
                    errorMensaje.value = 'Este turno ya no tiene cupos disponibles para esta solicitud.'
                } else if (msg.includes('FUERA_DE_PLAZO_FUTURO')) {
                    errorMensaje.value = 'Solo puedes tomar turnos hasta la próxima semana (máximo 1 semana hacia el futuro).'
                } else if (msg.includes('FECHA_PASADA')) {
                    errorMensaje.value = 'No se pueden registrar turnos en fechas pasadas.'
                } else if (msg.includes('NO_AUTORIZADO_ASIGNAR')) {
                    errorMensaje.value = 'Solo un administrador puede asignar turnos a otros voluntarios.'
                } else if (msg.includes('VOLUNTARIO_DESTINO_INVALIDO')) {
                    errorMensaje.value = 'El voluntario seleccionado no existe o no está activo.'
                } else if (msg.includes('VOLUNTARIO_NO_AUTORIZADO')) {
                    errorMensaje.value = 'Tu usuario no está habilitado como voluntario activo.'
                } else {
                    errorMensaje.value = 'No se pudo registrar la reserva. Intenta nuevamente.'
                }
                return false
            }

            if (data) {
                const lista = Array.isArray(data) ? data : [data]
                for (const item of lista) {
                    const nuevaReserva: ReservaDB = {
                        ...(item as ReservaDB),
                        grupo: (item as Partial<ReservaDB>).grupo ?? params.grupo,
                        voluntario_id: (item as Partial<ReservaDB>).voluntario_id ?? null,
                        asignado_por_id: (item as Partial<ReservaDB>).asignado_por_id ?? null,
                    }
                    if (!reservas.value.some((r) => r.id === nuevaReserva.id)) {
                        reservas.value.push(nuevaReserva)
                    }
                }
            }
            return true
        } catch {
            errorMensaje.value = estaEnLinea()
                ? 'No se pudo registrar la reserva. Intenta nuevamente.'
                : 'Sin conexión a internet. Conéctate para registrar tu reserva.'
            return false
        } finally {
            guardando.value = false
        }
    }

    async function actualizarReservaAdmin(params: {
        id: string
        voluntarioId: string
        nota?: string | null
    }): Promise<boolean> {
        if (!estaEnLinea()) {
            errorMensaje.value = 'Sin conexión a internet. Conéctate para actualizar la reserva.'
            return false
        }

        guardando.value = true
        errorMensaje.value = null

        try {
            const { data, error } = await supabase.rpc('actualizar_reserva_admin', {
                p_id: params.id,
                p_voluntario_id: params.voluntarioId,
                p_nota: params.nota ?? null,
            })

            if (error) {
                const msg = error.message ?? ''
                if (msg.includes('NO_AUTORIZADO_ASIGNAR')) {
                    errorMensaje.value = 'Solo un administrador puede reasignar reservas.'
                } else if (msg.includes('VOLUNTARIO_DESTINO_INVALIDO')) {
                    errorMensaje.value = 'El voluntario seleccionado no existe o no está activo.'
                } else if (msg.includes('VOLUNTARIO_NO_AUTORIZADO')) {
                    errorMensaje.value = 'Tu usuario no está habilitado como voluntario activo.'
                } else {
                    errorMensaje.value = 'No se pudo actualizar la reserva.'
                }
                return false
            }

            const registro = Array.isArray(data) ? data[0] : data
            if (!registro) {
                errorMensaje.value = 'La reserva ya no está activa en el servidor.'
                return false
            }

            const actualizada: ReservaDB = {
                ...(registro as ReservaDB),
                grupo: (registro as Partial<ReservaDB>).grupo ?? 'ambos',
                voluntario_id: (registro as Partial<ReservaDB>).voluntario_id ?? null,
                asignado_por_id: (registro as Partial<ReservaDB>).asignado_por_id ?? null,
            }

            reservas.value = reservas.value.map((r) =>
                r.id === actualizada.id ? actualizada : r
            )
            return true
        } catch {
            errorMensaje.value = estaEnLinea()
                ? 'No se pudo actualizar la reserva.'
                : 'Sin conexión a internet. Conéctate para actualizar la reserva.'
            return false
        } finally {
            guardando.value = false
        }
    }

    async function cancelarReserva(idReserva: string): Promise<boolean> {
        if (!estaEnLinea()) {
            errorMensaje.value = 'Sin conexión a internet. Conéctate para liberar el cupo.'
            return false
        }

        if (cancelandoId.value === idReserva) {
            return false
        }

        cancelandoId.value = idReserva
        errorMensaje.value = null

        try {
            const { data, error } = await supabase.rpc('cancelar_reserva_segura', {
                p_id: idReserva,
            })

            if (error) {
                const msg = error.message ?? ''
                if (msg.includes('NO_AUTORIZADO_CANCELAR')) {
                    errorMensaje.value = 'Solo puedes quitar tus propias reservas.'
                } else if (msg.includes('VOLUNTARIO_NO_AUTORIZADO')) {
                    errorMensaje.value = 'Tu usuario no está habilitado como voluntario activo.'
                } else {
                    errorMensaje.value = 'No se pudo liberar el cupo.'
                }
                return false
            }

            if (!respuestaConfirmaCancelacion(data, idReserva)) {
                errorMensaje.value = 'No se pudo confirmar la liberación del cupo en el servidor.'
                return false
            }

            reservas.value = reservas.value.filter((r) => r.id !== idReserva)
            return true
        } catch {
            errorMensaje.value = estaEnLinea()
                ? 'No se pudo liberar el cupo.'
                : 'Sin conexión a internet. Conéctate para liberar el cupo.'
            return false
        } finally {
            if (cancelandoId.value === idReserva) {
                cancelandoId.value = null
            }
        }
    }

    function suscribirCambios(onCambio: () => void) {
        const canal = supabase
            .channel('cambios-reservas-agenda')
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'reservas' },
                () => {
                    onCambio()
                }
            )
            .subscribe()

        return () => {
            supabase.removeChannel(canal)
        }
    }

    return {
        reservas,
        cargando,
        guardando,
        cancelandoId,
        errorMensaje,
        cargarSemana,
        reservarCupo,
        actualizarReservaAdmin,
        cancelarReserva,
        suscribirCambios,
    }
}