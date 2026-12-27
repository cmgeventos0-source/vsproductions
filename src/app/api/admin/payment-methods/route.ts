import { createAdminClient } from '@/lib/supabase/admin'
import { NextRequest, NextResponse } from 'next/server'

export async function GET(req: NextRequest) {
  const supabase = createAdminClient()
  const { searchParams } = new URL(req.url)
  let tenantId = searchParams.get('tenantId')?.trim() || ''
  const functionId = searchParams.get('functionId')?.trim() || ''

  if (!tenantId && functionId) {
    const { data: fn } = await supabase
      .from('event_functions')
      .select('id, event_id, event:events(tenant_id)')
      .eq('id', functionId)
      .maybeSingle()

    const ev = fn?.event as any
    tenantId = ev?.tenant_id || ''
    if (!tenantId && fn?.event_id) {
      const { data: evRow } = await supabase
        .from('events')
        .select('tenant_id')
        .eq('id', fn.event_id)
        .maybeSingle()
      tenantId = evRow?.tenant_id || ''
    }
  }

  if (tenantId) {
    const { data: tenantMethods, error: tenantErr } = await supabase
      .from('payment_methods')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('display_order', { ascending: true })

    if (tenantErr) {
      return NextResponse.json({ error: tenantErr.message }, { status: 500 })
    }

    // Si la empresa tiene sus propios métodos configurados, mostrar SOLO los de esa empresa
    if (tenantMethods && tenantMethods.length > 0) {
      return NextResponse.json(tenantMethods)
    }
  }

  const { data, error } = await supabase
    .from('payment_methods')
    .select('*')
    .order('display_order', { ascending: true })

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json(data)
}

export async function POST(req: NextRequest) {
  const supabase = createAdminClient()

  const body = await req.json()
  const { id, name, icon, enabled, requires_verification, verification_config, display_order } = body

  if (!id || !name) {
    return NextResponse.json({ error: 'id and name are required' }, { status: 400 })
  }

  const { data, error } = await supabase
    .from('payment_methods')
    .insert({
      id,
      name,
      icon,
      enabled: enabled ?? true,
      requires_verification: requires_verification ?? true,
      verification_config: verification_config || {},
      display_order: display_order ?? 0
    })
    .select()

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json(data[0])
}
