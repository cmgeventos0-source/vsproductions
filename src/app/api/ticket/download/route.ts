import { createAdminClient } from '@/lib/supabase/admin'
import { NextRequest, NextResponse } from 'next/server'

export async function GET(req: NextRequest) {
  try {
    const searchParams = req.nextUrl.searchParams
    const orderId = searchParams.get('orderId')
    const code = searchParams.get('code')
    const ticketId = searchParams.get('id')

    const supabase = createAdminClient()

    let query = supabase.from('tickets').select(`
      *,
      order:orders(*),
      event:event_functions(
        event:events(name, description, image_url),
        name,
        starts_at
      ),
      zone:zones(name, price),
      seat:seats(row_name, number)
    `)

    if (orderId) {
      query = query.eq('order_id', orderId)
    } else if (code) {
      query = query.eq('code', code)
    } else if (ticketId) {
      query = query.eq('id', ticketId)
    } else {
      return NextResponse.json({ error: 'Faltan parámetros de búsqueda (orderId, code o id)' }, { status: 400 })
    }

    const { data: tickets, error } = await query

    if (error || !tickets || tickets.length === 0) {
      return NextResponse.json({ error: 'Boleta no encontrada' }, { status: 404 })
    }

    const ticket = tickets[0]

    // Generar un HTML limpio y profesional para imprimir/descargar como comprobante o boleta
    const html = `
      <!DOCTYPE html>
      <html lang="es">
      <head>
        <meta charset="UTF-8">
        <title>Boleta - ${ticket.code}</title>
        <style>
          body { font-family: Arial, sans-serif; background: #f3f4f6; margin: 0; padding: 20px; color: #1f2937; }
          .ticket { max-width: 600px; background: #ffffff; margin: 0 auto; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 12px rgba(0,0,0,0.1); border: 2px dashed #7c3aed; }
          .header { background: #7c3aed; color: white; padding: 24px; text-align: center; }
          .header h1 { margin: 0; font-size: 24px; }
          .content { padding: 24px; }
          .row { display: flex; justify-content: space-between; margin-bottom: 12px; border-bottom: 1px solid #e5e7eb; padding-bottom: 8px; }
          .label { font-weight: bold; color: #4b5563; }
          .value { color: #111827; }
          .footer { background: #f9fafb; padding: 16px; text-align: center; font-size: 12px; color: #6b7280; }
          .code { font-family: monospace; font-size: 18px; font-weight: bold; color: #7c3aed; background: #ede9fe; padding: 8px 16px; border-radius: 8px; display: inline-block; margin-top: 10px; }
        </style>
      </head>
      <body>
        <div class="ticket">
          <div class="header">
            <h1>Boletería.CO</h1>
            <p>Entrada Oficial</p>
          </div>
          <div class="content">
            <div class="row">
              <span class="label">Evento:</span>
              <span class="value">${ticket.event?.event?.name || 'Evento Especial'}</span>
            </div>
            <div class="row">
              <span class="label">Función:</span>
              <span class="value">${ticket.event?.name || 'Función Principal'}</span>
            </div>
            <div class="row">
              <span class="label">Fecha y Hora:</span>
              <span class="value">${ticket.event?.starts_at ? new Date(ticket.event.starts_at).toLocaleString('es-CO') : 'Por confirmar'}</span>
            </div>
            <div class="row">
              <span class="label">Localidad / Zona:</span>
              <span class="value">${ticket.zone?.name || 'General'}</span>
            </div>
            ${ticket.seat ? `
            <div class="row">
              <span class="label">Asiento:</span>
              <span class="value">Fila ${ticket.seat.row_name}, Silla ${ticket.seat.number}</span>
            </div>
            ` : ''}
            <div class="row">
              <span class="label">Titular:</span>
              <span class="value">${ticket.holder_name || ticket.order?.customer_name || 'Asistente'}</span>
            </div>
            <div style="text-align: center; margin-top: 20px;">
              <p style="margin: 0; font-size: 12px; color: #6b7280;">Código de Entrada:</p>
              <div class="code">${ticket.code}</div>
            </div>
          </div>
          <div class="footer">
            <p>Presenta este comprobante o código QR en la entrada del evento.</p>
            <p>Orden ID: ${ticket.order_id}</p>
          </div>
        </div>
        <script>
          window.onload = function() {
            window.print();
          }
        </script>
      </body>
      </html>
    `

    return new NextResponse(html, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
      },
    })
  } catch (error) {
    console.error('Error descargando boleta:', error)
    return NextResponse.json({ error: 'Error interno al generar boleta' }, { status: 500 })
  }
}
