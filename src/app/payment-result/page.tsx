'use client'

import { useEffect, useState, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { formatCOP } from '@/lib/format'
import { CheckCircle2, AlertCircle, Loader2, Download, Ticket, ArrowLeft, RefreshCw } from 'lucide-react'
import Link from 'next/link'

export const dynamic = 'force-dynamic'

type Order = {
  id: string
  total: number
  status: 'pending' | 'paid' | 'failed'
  email: string
  customer_name?: string
  created_at?: string
}

function PaymentResultContent() {
  const searchParams = useSearchParams()
  const ref = searchParams.get('ref')
  const [order, setOrder] = useState<Order | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (ref) {
      loadOrder()
    } else {
      setLoading(false)
    }
  }, [ref])

  async function loadOrder() {
    const supabase = createClient()
    const { data, error } = await supabase
      .from('orders')
      .select('id, total, status, email, customer_name, created_at')
      .or(`payment_ref.eq.${ref},id.eq.${ref}`)
      .single()

    if (!error && data) {
      setOrder(data as Order)
    }
    setLoading(false)
  }

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#0b0d17] text-white">
        <Loader2 className="w-10 h-10 animate-spin text-purple-500 mb-4" />
        <p className="text-gray-400 text-sm animate-pulse">Verificando el estado de tu pago...</p>
      </div>
    )
  }

  if (!order) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0b0d17] text-white p-4">
        <div className="glass-card max-w-md w-full p-8 text-center space-y-4">
          <div className="w-16 h-16 bg-red-500/10 border border-red-500/20 rounded-full flex items-center justify-center mx-auto text-red-400">
            <AlertCircle className="w-8 h-8" />
          </div>
          <h1 className="text-2xl font-black text-white">Orden no encontrada</h1>
          <p className="text-sm text-gray-400">No pudimos encontrar la información correspondiente a la referencia indicada.</p>
          <Link href="/" className="inline-flex items-center gap-2 btn-primary px-6 py-2.5 text-sm">
            <ArrowLeft className="w-4 h-4" /> Volver al Inicio
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#0b0d17] flex items-center justify-center p-4 sm:p-6 py-12">
      <div className="glass-card max-w-lg w-full p-6 sm:p-8 text-center space-y-6 relative overflow-hidden">
        
        {/* Glow Background Effect */}
        <div className="absolute -top-24 -left-24 w-48 h-48 bg-purple-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -right-24 w-48 h-48 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />

        {order.status === 'paid' ? (
          <>
            <div className="w-20 h-20 bg-emerald-500/10 border border-emerald-500/20 rounded-full flex items-center justify-center mx-auto text-emerald-400 animate-bounce">
              <CheckCircle2 className="w-10 h-10" />
            </div>

            <div>
              <span className="inline-block px-3 py-1 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-full text-xs font-bold uppercase tracking-wider mb-2">
                ¡Transacción Exitosa!
              </span>
              <h1 className="text-2xl sm:text-3xl font-black text-white">¡Pago Aprobado!</h1>
              <p className="text-sm text-gray-300 mt-2 leading-relaxed">
                Hemos enviado la confirmación y tus boletas digitales al correo:<br />
                <strong className="text-purple-300 font-semibold">{order.email}</strong>
              </p>
            </div>

            <div className="bg-[#131624] border border-[#262b40] rounded-2xl p-5 text-left space-y-3">
              <div className="flex justify-between items-center text-xs text-gray-400 border-b border-white/5 pb-2">
                <span>Número de Orden</span>
                <span className="font-mono text-white font-bold">{order.id.substring(0, 8).toUpperCase()}</span>
              </div>
              {order.customer_name && (
                <div className="flex justify-between items-center text-xs text-gray-400 border-b border-white/5 pb-2">
                  <span>Comprador</span>
                  <span className="text-white font-medium">{order.customer_name}</span>
                </div>
              )}
              <div className="flex justify-between items-center pt-1">
                <span className="text-sm font-bold text-white">Total Pagado</span>
                <span className="text-xl font-black text-emerald-400">{formatCOP(order.total)}</span>
              </div>
            </div>

            <div className="space-y-3 pt-2">
              <a
                href={`/api/ticket/download?orderId=${order.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-3.5 bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 text-white font-bold rounded-xl shadow-lg shadow-purple-900/30 flex items-center justify-center gap-2 transition-all active:scale-[0.98]"
              >
                <Download className="w-5 h-5" />
                Descargar Boleta (PDF)
              </a>
              <Link
                href="/mis-boletas"
                className="w-full py-3 bg-white/5 hover:bg-white/10 text-gray-300 font-semibold rounded-xl flex items-center justify-center gap-2 border border-white/10 transition-colors text-sm"
              >
                <Ticket className="w-4 h-4 text-purple-400" />
                Ver en "Mis Boletas"
              </Link>
            </div>
          </>
        ) : order.status === 'failed' ? (
          <>
            <div className="w-20 h-20 bg-red-500/10 border border-red-500/20 rounded-full flex items-center justify-center mx-auto text-red-400">
              <AlertCircle className="w-10 h-10" />
            </div>

            <div>
              <span className="inline-block px-3 py-1 bg-red-500/10 border border-red-500/20 text-red-400 rounded-full text-xs font-bold uppercase tracking-wider mb-2">
                Pago Rechazado
              </span>
              <h1 className="text-2xl sm:text-3xl font-black text-white">No pudimos procesar tu pago</h1>
              <p className="text-sm text-gray-300 mt-2 leading-relaxed">
                Hubo un problema con la entidad financiera o la transacción fue declinada.
              </p>
            </div>

            <div className="bg-[#131624] border border-[#262b40] rounded-2xl p-4 text-left text-xs text-gray-400 space-y-2">
              <div className="flex justify-between">
                <span>Orden:</span>
                <span className="font-mono text-white">{order.id.substring(0, 8).toUpperCase()}</span>
              </div>
              <div className="flex justify-between">
                <span>Monto intentado:</span>
                <span className="text-white font-bold">{formatCOP(order.total)}</span>
              </div>
            </div>

            <div className="space-y-3 pt-2">
              <Link
                href="/eventos"
                className="w-full py-3.5 bg-purple-600 hover:bg-purple-500 text-white font-bold rounded-xl shadow-lg flex items-center justify-center gap-2 transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
                Volver a Intentar
              </Link>
            </div>
          </>
        ) : (
          <>
            <div className="w-20 h-20 bg-amber-500/10 border border-amber-500/20 rounded-full flex items-center justify-center mx-auto text-amber-400">
              <Loader2 className="w-10 h-10 animate-spin" />
            </div>

            <div>
              <span className="inline-block px-3 py-1 bg-amber-500/10 border border-amber-500/20 text-amber-400 rounded-full text-xs font-bold uppercase tracking-wider mb-2">
                Procesando Pago
              </span>
              <h1 className="text-2xl sm:text-3xl font-black text-white">Tu pago está en verificación</h1>
              <p className="text-sm text-gray-300 mt-2 leading-relaxed">
                Estamos esperando la confirmación de la pasarela de pagos. Recibirás una notificación por correo electrónico tan pronto como se apruebe.
              </p>
            </div>

            <div className="bg-[#131624] border border-[#262b40] rounded-2xl p-4 text-left text-xs text-gray-400 space-y-2">
              <div className="flex justify-between">
                <span>Orden:</span>
                <span className="font-mono text-white">{order.id.substring(0, 8).toUpperCase()}</span>
              </div>
              <div className="flex justify-between">
                <span>Monto:</span>
                <span className="text-white font-bold">{formatCOP(order.total)}</span>
              </div>
            </div>

            <div className="space-y-3 pt-2">
              <button
                onClick={() => loadOrder()}
                className="w-full py-3 bg-white/10 hover:bg-white/15 text-white font-bold rounded-xl flex items-center justify-center gap-2 border border-white/10 transition-colors text-sm"
              >
                <RefreshCw className="w-4 h-4" />
                Actualizar Estado
              </button>
            </div>
          </>
        )}

        <div className="border-t border-white/5 pt-4">
          <Link href="/" className="text-xs text-gray-400 hover:text-white transition-colors flex items-center justify-center gap-1">
            <ArrowLeft className="w-3.5 h-3.5" /> Volver al Inicio
          </Link>
        </div>

      </div>
    </div>
  )
}

export default function PaymentResultPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#0b0d17] text-white">
        <Loader2 className="w-10 h-10 animate-spin text-purple-500 mb-4" />
        <p className="text-gray-400 text-sm">Cargando resultado del pago...</p>
      </div>
    }>
      <PaymentResultContent />
    </Suspense>
  )
}