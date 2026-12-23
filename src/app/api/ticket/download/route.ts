import { createAdminClient } from '@/lib/supabase/admin'
import { renderTicketCardHtml } from '@/lib/ticketHtml'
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

    const cardsHtml = await Promise.all(
      tickets.map((t: any) =>
        renderTicketCardHtml({
          id: t.id,
          code: t.code,
          status: t.status,
          holder_name: t.holder_name,
          eventName: t.event?.event?.name || 'Evento Especial',
          functionName: t.event?.name,
          startsAt: t.event?.starts_at,
          imageUrl: t.event?.event?.image_url,
          zoneName: t.zone?.name,
          seatLabel: t.seat ? `Fila ${t.seat.row_name} · Silla ${t.seat.number}` : 'Ingreso Libre',
          orderId: t.order_id,
          customerName: t.order?.customer_name,
        })
      )
    )

    const html = `
      <!DOCTYPE html>
      <html lang="es">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Boleta - ${tickets[0].code}</title>
        <style>
          body {
            background-color: #0b0d17;
            margin: 0;
            padding: 32px 16px;
            font-family: Arial, Helvetica, sans-serif;
            color: #ffffff;
          }
          @media print {
            body {
              background-color: #0b0d17 !important;
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
              padding: 0 !important;
            }
            .no-print {
              display: none !important;
            }
          }
          .print-bar {
            max-width: 380px;
            margin: 0 auto 20px auto;
            text-align: center;
          }
          .print-btn {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 8px;
            width: 100%;
            padding: 12px 20px;
            background: linear-gradient(135deg, #9333ea, #ec4899);
            color: #ffffff;
            border: none;
            border-radius: 12px;
            font-size: 15px;
            font-weight: bold;
            cursor: pointer;
            box-shadow: 0 4px 14px rgba(147, 51, 234, 0.4);
          }
          .print-btn:hover {
            opacity: 0.92;
          }
        </style>
      </head>
      <body>
        <div class="print-bar no-print">
          <button class="print-btn" onclick="window.print()">
            📄 Descargar / Imprimir PDF
          </button>
        </div>
        ${cardsHtml.join('\n')}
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
