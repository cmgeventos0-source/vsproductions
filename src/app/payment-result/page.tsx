'use client'

import { useEffect, useState, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { formatCOP } from '@/lib/format'
import { CheckCircle2, AlertCircle, Loader2, Download } from 'lucide-react'
import Link from 'next/link'

export const dynamic = 'force-dynamic'

type Order = {
  id: string
  total: number
  status: 'pending' | 'paid' | 'failed'
  email: string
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
      .select('id, total, status, email')
      .or(`payment_ref.eq.${ref},id.eq.${ref}`)
      .single()

    if (!error && data) {
      setOrder(data as Order)
    }
    setLoading(false)
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-900 text-white">
        <Loader2 className="w-8 h-8 animate-spin text-purple-400" />
      </div>
    )
  }

  if (!order) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-900 text-white p-4">
        <div className="text-center">
          <AlertCircle className="w-12 h-12 text-red-400 mx-auto mb-4" />
          <h1 className="text-2xl font-bold mb-2">Orden no encontrada</h1>
          <Link href="/" className="text-purple-400 hover:underline">Volver al inicio</Link>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-900 flex items-center justify-center p-4">
      <div className="bg-gray-800 p-8 rounded-2xl shadow-xl w-full max-w-md text-center border border-gray-700">
        {order.status === 'paid' ? (
          <>
            <CheckCircle2 className="w-16 h-16 text-green-400 mx-auto mb-4" />
            <h1 className="text-2xl font-bold text-white mb-2">¡Pago Aprobado!</h1>
            <p className="text-gray-300 mb-6">
              Tu boleta ha sido enviada exitosamente a <span className="font-bold">{order.email}</span>
            </p>
            <div className="bg-gray-700 p-4 rounded-lg mb-6">
              <p className="text-sm text-gray-400">Total pagado</p>
              <p className="text-2xl font-bold text-green-400">{formatCOP(order.total)}</p>
            </div>
            <a
              href={`/api/ticket/download?orderId=${order.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="block w-full py-3 bg-purple-600 hover:bg-purple-700 text-white font-bold rounded-xl flex items-center justify-center gap-2"
            >
              <Download className="w-5 h-5" />
              Descargar Boleta
            </a>
          </>
        ) : (
          <>
            <AlertCircle className="w-16 h-16 text-red-400 mx-auto mb-4" />
            <h1 className="text-2xl font-bold text-white mb-2">
              {order.status === 'failed' ? 'Pago Rechazado' : 'Pago Pendiente'}
            </h1>
            <p className="text-gray-300 mb-6">
              {order.status === 'failed' 
                ? 'Hubo un problema con tu pago. Por favor intenta de nuevo.'
                : 'Estamos procesando tu pago. Recibirás un correo cuando esté confirmado.'}
            </p>
          </>
        )}
        <Link href="/" className="block mt-6 text-gray-400 hover:text-white">Volver al inicio</Link>
      </div>
    </div>
  )
}

export default function PaymentResultPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center bg-gray-900 text-white">
        <Loader2 className="w-8 h-8 animate-spin text-purple-400" />
      </div>
    }>
      <PaymentResultContent />
    </Suspense>
  )
}
