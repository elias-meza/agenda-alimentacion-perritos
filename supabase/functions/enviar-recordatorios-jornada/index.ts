import { createClient } from 'npm:@supabase/supabase-js@2'
import nodemailer from 'npm:nodemailer@6'

type Jornada = 'AM' | 'PM'
type GrupoReserva = 'argos' | 'mosqueteros' | 'ambos'

interface VoluntarioRel {
  id: string
  nombre: string
  email: string
  activo: boolean
}

interface ReservaPendiente {
  id: string
  fecha: string
  jornada: Jornada
  grupo: GrupoReserva
  voluntario_id: string | null
  nombre_voluntario: string
  nota: string | null
}

interface GrupoEnvioVoluntario {
  emailDestino: string
  nombreVoluntario: string
  voluntarioId: string | null
  reservas: Array<{
    id: string
    grupo: GrupoReserva
    nota: string | null
  }>
}

const HORARIOS_JORNADA: Record<Jornada, { titulo: string; horario: string }> = {
  AM: { titulo: 'Jornada AM (mañana)', horario: '08:00 – 10:30' },
  PM: { titulo: 'Jornada PM (tarde)', horario: '18:30 – 21:00' },
}

const ETIQUETAS_GRUPO: Record<GrupoReserva, string> = {
  argos: 'Argos',
  mosqueteros: 'Mosqueteros',
  ambos: 'Argos y Mosqueteros',
}

const REMITENTE_POR_DEFECTO = 'turnoperruno@gmail.com'
const ZONA_HORARIA = 'America/Santiago'

function escapeHtml(texto: string): string {
  return texto
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function obtenerAhoraEnSantiago(ahora = new Date()): {
  fechaISO: string
  hora: number
  minuto: number
} {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONA_HORARIA,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(ahora)

  const get = (tipo: Intl.DateTimeFormatPartTypes) =>
    partes.find((p) => p.type === tipo)?.value ?? '00'

  const year = get('year')
  const month = get('month')
  const day = get('day')
  const hourNum = Number(get('hour')) % 24
  const minuteNum = Number(get('minute'))

  return {
    fechaISO: `${year}-${month}-${day}`,
    hora: hourNum,
    minuto: minuteNum,
  }
}

function deducirJornadaPorHora(hora: number, minuto: number): Jornada | null {
  const minutosDelDia = hora * 60 + minuto
  // Ventana AM: 06:45 a 10:29 (cubre 07:00 AM en horario -03:00 y -04:00)
  if (minutosDelDia >= 6 * 60 + 45 && minutosDelDia < 10 * 60 + 30) {
    return 'AM'
  }
  // Ventana PM: 17:15 a 20:59 (cubre 17:30 PM en horario -03:00 y -04:00)
  if (minutosDelDia >= 17 * 60 + 15 && minutosDelDia < 21 * 60) {
    return 'PM'
  }
  return null
}

function formatearFechaLegible(fechaISO: string): string {
  const [yyyy, mm, dd] = fechaISO.split('-').map(Number)
  const fechaUtc = new Date(Date.UTC(yyyy, (mm || 1) - 1, dd || 1, 12, 0, 0))
  return new Intl.DateTimeFormat('es-CL', {
    timeZone: ZONA_HORARIA,
    weekday: 'long',
    day: '2-digit',
    month: 'long',
  }).format(fechaUtc)
}

function construirCorreoRecordatorio(params: {
  nombre: string
  fechaISO: string
  jornada: Jornada
  reservas: Array<{ grupo: GrupoReserva; nota: string | null }>
}) {
  const fechaTexto = formatearFechaLegible(params.fechaISO)
  const infoJornada = HORARIOS_JORNADA[params.jornada]
  const [, mm, dd] = params.fechaISO.split('-')
  const fechaCorta = `${dd}/${mm}`

  const gruposSet = new Set<string>()
  const notas: string[] = []
  for (const r of params.reservas) {
    gruposSet.add(ETIQUETAS_GRUPO[r.grupo] ?? r.grupo)
    if (r.nota?.trim()) {
      notas.push(`${ETIQUETAS_GRUPO[r.grupo]}: ${r.nota.trim()}`)
    }
  }
  const gruposTexto = Array.from(gruposSet).join(' y ')

  const subject = `🐾 Recordatorio turno ${params.jornada} hoy (${fechaCorta}) – Argos y Mosqueteros`

  const textLines = [
    `Hola ${params.nombre},`,
    '',
    `Te recordamos que hoy (${fechaTexto}) tienes asignada la ${infoJornada.titulo} (${infoJornada.horario}).`,
    `Grupo(s) a visitar: ${gruposTexto}.`,
    ...(notas.length > 0 ? [`Notas registradas: ${notas.join(' | ')}`] : []),
    '',
    '¡Muchas gracias por tu compromiso con nuestros perritos comunitarios!',
    'Equipo Argos y Mosqueteros',
  ]

  const notasHtml =
    notas.length > 0
      ? `<p style="margin:12px 0 0;font-size:13px;color:#5e464c;"><strong>Notas:</strong> ${escapeHtml(notas.join(' · '))}</p>`
      : ''

  const html = `
  <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#faf6f0;padding:24px;color:#4a2519;">
    <div style="max-width:520px;margin:0 auto;background:#fffaf4;border:1px solid #e6d8cc;border-radius:16px;padding:24px;">
      <p style="margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#965944;">
        🐾 Agenda Perritos Comunitarios
      </p>
      <h1 style="margin:0 0 12px;font-size:20px;color:#4a2519;">
        ¡Hola ${escapeHtml(params.nombre)}! Hoy te toca visita
      </h1>
      <p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#5e464c;">
        Te recordamos que hoy <strong>${escapeHtml(fechaTexto)}</strong> tienes un turno confirmado antes de comenzar la jornada:
      </p>
      <div style="background:#fde4b4;border:1px solid #e3be7c;border-radius:12px;padding:14px 16px;">
        <p style="margin:0;font-size:14px;font-weight:700;color:#4a2519;">
          ${escapeHtml(infoJornada.titulo)} · ${escapeHtml(infoJornada.horario)}
        </p>
        <p style="margin:6px 0 0;font-size:14px;color:#4a2519;">
          <strong>Grupo(s):</strong> ${escapeHtml(gruposTexto)}
        </p>
        ${notasHtml}
      </div>
      <p style="margin:18px 0 0;font-size:13px;line-height:1.5;color:#5e464c;">
        ¡Gracias por cuidar y alimentar a Argos y los Mosqueteros!
      </p>
      <hr style="border:none;border-top:1px solid #efe4da;margin:18px 0 12px;" />
      <p style="margin:0;font-size:11px;color:#8a6b5c;">
        Correo automático enviado desde ${REMITENTE_POR_DEFECTO}.
      </p>
    </div>
  </div>`

  return { subject, text: textLines.join('\n'), html }
}

async function autorizarSolicitud(
  req: Request,
  supabaseAdmin: ReturnType<typeof createClient>,
  serviceRoleKey: string
): Promise<boolean> {
  const cronSecret = Deno.env.get('CRON_SECRET')?.trim()
  const headerCron = req.headers.get('x-cron-secret')?.trim()
  if (cronSecret && headerCron && headerCron === cronSecret) {
    return true
  }

  const authHeader = req.headers.get('authorization') ?? ''
  const token = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : ''

  if (!token) return false
  if (token === serviceRoleKey) return true

  // También permitir ejecución manual autenticada a un administrador activo
  const { data: userData, error: userError } = await supabaseAdmin.auth.getUser(token)
  if (userError || !userData.user) return false

  const { data: voluntario } = await supabaseAdmin
    .from('voluntarios')
    .select('id')
    .eq('auth_user_id', userData.user.id)
    .eq('activo', true)
    .eq('rol', 'admin')
    .maybeSingle()

  return Boolean(voluntario?.id)
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { status: 200 })
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Método no permitido. Usa POST.' }, 405)
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: 'Faltan variables SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY.' }, 500)
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const autorizado = await autorizarSolicitud(req, supabaseAdmin, serviceRoleKey)
  if (!autorizado) {
    return jsonResponse({ error: 'No autorizado.' }, 401)
  }

  let payload: { fecha?: string; jornada?: Jornada; dryRun?: boolean } = {}
  try {
    const raw = await req.text()
    if (raw.trim()) {
      payload = JSON.parse(raw)
    }
  } catch {
    return jsonResponse({ error: 'JSON inválido en el cuerpo de la solicitud.' }, 400)
  }

  const ahoraSantiago = obtenerAhoraEnSantiago()
  const fechaObjetivo = payload.fecha?.trim() || ahoraSantiago.fechaISO
  const jornadaObjetivo =
    payload.jornada ?? deducirJornadaPorHora(ahoraSantiago.hora, ahoraSantiago.minuto)

  if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaObjetivo)) {
    return jsonResponse({ error: 'Formato de fecha inválido (esperado YYYY-MM-DD).' }, 400)
  }

  if (!jornadaObjetivo) {
    return jsonResponse({
      ok: true,
      omitido: true,
      motivo: 'Fuera de ventana horaria de recordatorio en America/Santiago.',
      ahoraSantiago,
    })
  }

  if (jornadaObjetivo !== 'AM' && jornadaObjetivo !== 'PM') {
    return jsonResponse({ error: 'Jornada inválida (esperado AM o PM).' }, 400)
  }

  const { data: reservasRaw, error: errReservas } = await supabaseAdmin
    .from('reservas')
    .select('id, fecha, jornada, grupo, voluntario_id, nombre_voluntario, nota')
    .eq('fecha', fechaObjetivo)
    .eq('jornada', jornadaObjetivo)
    .eq('estado', 'confirmada')

  if (errReservas) {
    return jsonResponse({ error: 'Error al consultar reservas.', detalle: errReservas.message }, 500)
  }

  const reservas = (reservasRaw ?? []) as ReservaPendiente[]
  if (reservas.length === 0) {
    return jsonResponse({
      ok: true,
      fecha: fechaObjetivo,
      jornada: jornadaObjetivo,
      enviados: 0,
      motivo: 'Sin reservas confirmadas para esta jornada.',
    })
  }

  const { data: enviosPrevios, error: errPrevios } = await supabaseAdmin
    .from('envios_recordatorio')
    .select('reserva_id')
    .eq('fecha', fechaObjetivo)
    .eq('jornada', jornadaObjetivo)
    .eq('estado', 'enviado')

  if (errPrevios) {
    return jsonResponse({ error: 'Error al consultar historial de envíos.', detalle: errPrevios.message }, 500)
  }

  const yaEnviadas = new Set((enviosPrevios ?? []).map((e) => e.reserva_id as string))

  const voluntarioIds = Array.from(
    new Set(reservas.map((r) => r.voluntario_id).filter((id): id is string => Boolean(id)))
  )

  const mapaVoluntarios = new Map<string, VoluntarioRel>()
  if (voluntarioIds.length > 0) {
    const { data: voluntariosData, error: errVols } = await supabaseAdmin
      .from('voluntarios')
      .select('id, nombre, email, activo')
      .in('id', voluntarioIds)

    if (errVols) {
      return jsonResponse({ error: 'Error al consultar voluntarios.', detalle: errVols.message }, 500)
    }

    for (const v of (voluntariosData ?? []) as VoluntarioRel[]) {
      mapaVoluntarios.set(v.id, v)
    }
  }

  const agrupados = new Map<string, GrupoEnvioVoluntario>()
  for (const r of reservas) {
    if (yaEnviadas.has(r.id) || !r.voluntario_id) continue
    const vol = mapaVoluntarios.get(r.voluntario_id)
    if (!vol || !vol.activo || !vol.email?.trim()) continue

    const emailDestino = vol.email.trim().toLowerCase()
    const clave = vol.id || emailDestino
    const actual = agrupados.get(clave) ?? {
      emailDestino,
      nombreVoluntario: vol.nombre || r.nombre_voluntario,
      voluntarioId: vol.id ?? r.voluntario_id,
      reservas: [],
    }
    actual.reservas.push({ id: r.id, grupo: r.grupo, nota: r.nota })
    agrupados.set(clave, actual)
  }

  if (agrupados.size === 0) {
    return jsonResponse({
      ok: true,
      fecha: fechaObjetivo,
      jornada: jornadaObjetivo,
      enviados: 0,
      motivo: 'Todos los recordatorios de esta jornada ya fueron enviados o no tienen correo activo.',
    })
  }

  const gmailUser = Deno.env.get('GMAIL_USER')?.trim() || REMITENTE_POR_DEFECTO
  const gmailPass = Deno.env.get('GMAIL_APP_PASSWORD')?.trim() || ''
  const mailFrom =
    Deno.env.get('MAIL_FROM')?.trim() || `Agenda Perritos Comunitarios <${gmailUser}>`
  const smtpHost = Deno.env.get('SMTP_HOST')?.trim() || 'smtp.gmail.com'
  const smtpPort = Number(Deno.env.get('SMTP_PORT') || '465')

  if (!payload.dryRun && !gmailPass) {
    return jsonResponse(
      { error: 'Falta configurar el secret GMAIL_APP_PASSWORD en Supabase Edge Functions.' },
      500
    )
  }

  const transporter = payload.dryRun
    ? null
    : nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: {
          user: gmailUser,
          pass: gmailPass,
        },
      })

  let correosEnviados = 0
  let erroresEnvio = 0
  const detalle: Array<{ email: string; reservas: number; estado: string; error?: string }> = []

  for (const grupo of agrupados.values()) {
    const correo = construirCorreoRecordatorio({
      nombre: grupo.nombreVoluntario,
      fechaISO: fechaObjetivo,
      jornada: jornadaObjetivo,
      reservas: grupo.reservas,
    })

    if (payload.dryRun) {
      detalle.push({
        email: grupo.emailDestino,
        reservas: grupo.reservas.length,
        estado: 'dry_run',
      })
      continue
    }

    try {
      await transporter!.sendMail({
        from: mailFrom,
        replyTo: gmailUser,
        to: grupo.emailDestino,
        subject: correo.subject,
        text: correo.text,
        html: correo.html,
      })

      await supabaseAdmin.from('envios_recordatorio').insert(
        grupo.reservas.map((r) => ({
          reserva_id: r.id,
          fecha: fechaObjetivo,
          jornada: jornadaObjetivo,
          voluntario_id: grupo.voluntarioId,
          email_destino: grupo.emailDestino,
          remitente: gmailUser,
          estado: 'enviado',
        }))
      )

      correosEnviados++
      detalle.push({
        email: grupo.emailDestino,
        reservas: grupo.reservas.length,
        estado: 'enviado',
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      erroresEnvio++
      await supabaseAdmin.from('envios_recordatorio').insert(
        grupo.reservas.map((r) => ({
          reserva_id: r.id,
          fecha: fechaObjetivo,
          jornada: jornadaObjetivo,
          voluntario_id: grupo.voluntarioId,
          email_destino: grupo.emailDestino,
          remitente: gmailUser,
          estado: 'error',
          detalle_error: msg.slice(0, 500),
        }))
      )
      detalle.push({
        email: grupo.emailDestino,
        reservas: grupo.reservas.length,
        estado: 'error',
        error: msg,
      })
    }
  }

  return jsonResponse({
    ok: erroresEnvio === 0,
    fecha: fechaObjetivo,
    jornada: jornadaObjetivo,
    remitente: gmailUser,
    dryRun: Boolean(payload.dryRun),
    enviados: correosEnviados,
    errores: erroresEnvio,
    detalle,
  })
})
