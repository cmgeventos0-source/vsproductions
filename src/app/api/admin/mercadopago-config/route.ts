import { createAdminClient } from '@/lib/supabase/admin'
import { NextRequest, NextResponse } from 'next/server'
import { getMercadoPagoConfig, saveMercadoPagoConfig, MercadoPagoConfig } from '@/config/mercadopago.config'

export const dynamic = 'force-dynamic'

export async function GET(_req: NextRequest) {
  try {
    const supabase = createAdminClient()
    const { data } = await supabase
      .from('payment_methods')
      .select('verification_config')
      .eq('id', 'mercadopago')
      .maybeSingle()

    const fileOrEnvConfig = getMercadoPagoConfig()
    const dbConfig = (data?.verification_config as Partial<MercadoPagoConfig>) || {}

    const config: MercadoPagoConfig = {
      accessToken: dbConfig.accessToken || fileOrEnvConfig.accessToken || '',
      publicKey: dbConfig.publicKey || fileOrEnvConfig.publicKey || '',
      env: dbConfig.env || fileOrEnvConfig.env || 'sandbox',
      webhookSecret: dbConfig.webhookSecret || fileOrEnvConfig.webhookSecret || '',
      webhookUrl: dbConfig.webhookUrl || fileOrEnvConfig.webhookUrl || '',
    }

    return NextResponse.json({ success: true, config })
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const config: MercadoPagoConfig = await req.json()
    const supabase = createAdminClient()

    const { error } = await supabase
      .from('payment_methods')
      .update({ verification_config: config })
      .eq('id', 'mercadopago')

    if (error) {
      throw new Error(error.message)
    }

    // En desarrollo local también intentamos guardar en archivo si es posible
    try {
      saveMercadoPagoConfig(config)
    } catch {
      // Ignorar en entornos serverless de solo lectura como Vercel
    }

    return NextResponse.json({ success: true })
  } catch (error: any) {
    return NextResponse.json({ success: false, errors: [error.message || 'Error guardando configuración'] }, { status: 500 })
  }
}