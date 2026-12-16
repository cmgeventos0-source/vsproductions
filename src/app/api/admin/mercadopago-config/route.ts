import { createAdminClient } from '@/lib/supabase/admin'
import { NextRequest, NextResponse } from 'next/server'
import { getMercadoPagoConfig, saveMercadoPagoConfig, MercadoPagoConfig } from '@/config/mercadopago.config'

export const dynamic = 'force-dynamic'

export async function GET(_req: NextRequest) {
  try {
    const config = getMercadoPagoConfig()
    return NextResponse.json({ success: true, config })
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const config: MercadoPagoConfig = await req.json()
    saveMercadoPagoConfig(config)
    return NextResponse.json({ success: true })
  } catch (error: any) {
    return NextResponse.json({ success: false, errors: [error.message || 'Error guardando configuración'] }, { status: 500 })
  }
}