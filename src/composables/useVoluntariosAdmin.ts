import { computed, ref } from 'vue'
import { supabase } from '../lib/supabase'
import type { RolVoluntario, Voluntario } from './useAuthVoluntario'

interface ErrorSupabaseLike {
  code?: string
  message?: string
  details?: string
}

function estaEnLinea(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine
}

function normalizarVoluntario(raw: Partial<Voluntario>): Voluntario {
  return {
    id: raw.id ?? '',
    auth_user_id: raw.auth_user_id ?? null,
    email: raw.email ?? '',
    nombre: raw.nombre ?? '',
    telefono: raw.telefono ?? null,
    rol: raw.rol === 'admin' ? 'admin' : 'voluntario',
    activo: Boolean(raw.activo),
  }
}

function esFuncionFaltante(error: ErrorSupabaseLike | null | undefined): boolean {
  if (!error) return false
  const msg = (error.message ?? '').toLowerCase()
  return (
    error.code === 'PGRST202' ||
    error.code === '42883' ||
    msg.includes('could not find the function') ||
    msg.includes('does not exist')
  )
}

function traducirErrorVoluntarios(
  error: ErrorSupabaseLike | null | undefined,
  accion: 'cargar' | 'crear' | 'actualizar'
): string {
  const msg = (error?.message ?? '').toLowerCase()
  const code = error?.code ?? ''

  if (
    msg.includes('email_duplicado') ||
    msg.includes('duplicate') ||
    msg.includes('unique') ||
    code === '23505'
  ) {
    return 'Ya existe un voluntario registrado con ese correo.'
  }
  if (msg.includes('auto_bloqueo_admin')) {
    return 'No puedes desactivar ni quitar el rol de administrador a tu propia cuenta.'
  }
  if (msg.includes('no_autorizado_admin') || msg.includes('voluntario_no_autorizado')) {
    return 'Tu cuenta no tiene permisos de administrador activo en la base de datos.'
  }
  if (msg.includes('datos_invalidos')) {
    return 'El nombre y correo del voluntario son obligatorios.'
  }
  if (msg.includes('rol_invalido')) {
    return 'El rol seleccionado no es válido.'
  }
  if (esFuncionFaltante(error)) {
    return 'Falta ejecutar la última actualización de supabase/schema.sql en Supabase.'
  }
  if (
    code === '42501' ||
    msg.includes('row-level security') ||
    msg.includes('permission denied')
  ) {
    return 'Faltan permisos SQL en Supabase para gestionar voluntarios. Ejecuta supabase/schema.sql en el SQL Editor.'
  }

  const base =
    accion === 'cargar'
      ? 'No se pudo cargar la lista de voluntarios.'
      : accion === 'crear'
        ? 'No se pudo registrar el voluntario.'
        : 'No se pudo actualizar el voluntario.'

  return error?.message ? `${base} (${error.message})` : base
}

export function useVoluntariosAdmin() {
  const voluntarios = ref<Voluntario[]>([])
  const cargandoVoluntarios = ref(false)
  const guardandoVoluntario = ref(false)
  const errorVoluntarios = ref<string | null>(null)

  const voluntariosActivos = computed(() =>
    voluntarios.value.filter((v) => v.activo)
  )

  async function cargarVoluntarios(): Promise<boolean> {
    if (!estaEnLinea()) return false

    cargandoVoluntarios.value = true
    errorVoluntarios.value = null

    try {
      let { data, error } = await supabase.rpc('listar_voluntarios_admin')

      if (error && esFuncionFaltante(error)) {
        const resTabla = await supabase
          .from('voluntarios')
          .select('id, auth_user_id, email, nombre, telefono, rol, activo')
          .order('nombre', { ascending: true })
        data = resTabla.data
        error = resTabla.error
      }

      if (error) {
        errorVoluntarios.value = traducirErrorVoluntarios(error, 'cargar')
        return false
      }

      const lista = Array.isArray(data) ? data : data ? [data] : []
      voluntarios.value = (lista as Array<Partial<Voluntario>>).map(normalizarVoluntario)
      return true
    } catch {
      errorVoluntarios.value = 'No se pudo cargar la lista de voluntarios.'
      return false
    } finally {
      cargandoVoluntarios.value = false
    }
  }

  async function crearVoluntario(params: {
    nombre: string
    email: string
    telefono?: string
    rol: RolVoluntario
  }): Promise<boolean> {
    if (!estaEnLinea()) {
      errorVoluntarios.value = 'Sin conexión a internet. Conéctate para registrar voluntarios.'
      return false
    }

    const nombre = params.nombre.trim()
    const email = params.email.trim().toLowerCase()
    const telefono = params.telefono?.trim() || null

    if (!nombre || !email) {
      errorVoluntarios.value = 'El nombre y correo del voluntario son obligatorios.'
      return false
    }

    guardandoVoluntario.value = true
    errorVoluntarios.value = null

    try {
      const { data, error } = await supabase.rpc('crear_voluntario_admin', {
        p_nombre: nombre,
        p_email: email,
        p_telefono: telefono,
        p_rol: params.rol,
      })

      if (error) {
        errorVoluntarios.value = traducirErrorVoluntarios(error, 'crear')
        return false
      }

      const registro = Array.isArray(data) ? data[0] : data
      if (!registro) {
        errorVoluntarios.value = 'No se pudo confirmar el registro del voluntario.'
        return false
      }

      const nuevo = normalizarVoluntario(registro as Partial<Voluntario>)
      voluntarios.value = [...voluntarios.value, nuevo].sort((a, b) =>
        a.nombre.localeCompare(b.nombre, 'es')
      )
      return true
    } catch {
      errorVoluntarios.value = 'No se pudo registrar el voluntario.'
      return false
    } finally {
      guardandoVoluntario.value = false
    }
  }

  async function actualizarVoluntario(
    id: string,
    cambios: {
      nombre?: string
      telefono?: string | null
      rol?: RolVoluntario
      activo?: boolean
    }
  ): Promise<boolean> {
    if (!estaEnLinea()) {
      errorVoluntarios.value = 'Sin conexión a internet. Conéctate para actualizar voluntarios.'
      return false
    }

    if (cambios.nombre !== undefined && !cambios.nombre.trim()) {
      errorVoluntarios.value = 'El nombre no puede estar vacío.'
      return false
    }

    guardandoVoluntario.value = true
    errorVoluntarios.value = null

    try {
      const { data, error } = await supabase.rpc('actualizar_voluntario_admin', {
        p_id: id,
        p_nombre: cambios.nombre !== undefined ? cambios.nombre.trim() : null,
        p_telefono:
          cambios.telefono === undefined ? null : (cambios.telefono?.trim() ?? ''),
        p_rol: cambios.rol ?? null,
        p_activo: cambios.activo ?? null,
      })

      if (error) {
        errorVoluntarios.value = traducirErrorVoluntarios(error, 'actualizar')
        return false
      }

      const registro = Array.isArray(data) ? data[0] : data
      if (!registro) {
        errorVoluntarios.value = 'No se pudo confirmar la actualización del voluntario.'
        return false
      }

      const actualizado = normalizarVoluntario(registro as Partial<Voluntario>)
      voluntarios.value = voluntarios.value
        .map((v) => (v.id === id ? actualizado : v))
        .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
      return true
    } catch {
      errorVoluntarios.value = 'No se pudo actualizar el voluntario.'
      return false
    } finally {
      guardandoVoluntario.value = false
    }
  }

  return {
    voluntarios,
    voluntariosActivos,
    cargandoVoluntarios,
    guardandoVoluntario,
    errorVoluntarios,
    cargarVoluntarios,
    crearVoluntario,
    actualizarVoluntario,
  }
}
