import { createAdminClient } from '@/lib/supabase/admin'
import QRCode from 'qrcode'
import { NextRequest, NextResponse } from 'next/server'

export async function GET(req: NextRequest) {
  try {
    const searchParams = req.nextUrl.searchParams
    const code = searchParams.get('code')

    if (!code) {
      return NextResponse.json({ error: 'Falta parámetro code' }, { status: 400 })
    }

    // Validar que el código existe en la BD
    const supabase = createAdminClient()
    const { data: ticket } = await supabase
      .from('tickets')
      .select('id, code, status')
      .eq('code', code)
      .maybeSingle()

    if (!ticket) {
      return NextResponse.json({ error: 'Boleta no encontrada' }, { status: 404 })
    }

    // Generar QR como PNG
    const pngBuffer = await QRCode.toBuffer(code, {
      width: 400,
      margin: 1,
      color: {
        dark: '#000000',
        light: '#ffffff',
      },
    })

    return new NextResponse(pngBuffer as any, {
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    })
  } catch (error) {
    console.error('Error generando QR:', error)
    return NextResponse.json({ error: 'Error interno al generar QR' }, { status: 500 })
  }
}