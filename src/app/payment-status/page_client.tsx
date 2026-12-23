'use client'

import { useEffect, useState, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { formatCOP } from '@/lib/format'
import { CheckCircle2, Clock, AlertCircle, Loader2, Download, ExternalLink, Upload, ArrowLeft } from 'lucide-react'
import { ReceiptUpload } from '../components/ReceiptUpload'
import Link from 'next/link'

export const dynamic = 'force-dynamic'

type Order = {
  id: string
  customer_name: string
  total: number
  status: 'pending' | 'paid' | 'failed'
  payment_method: string
  created_at: string
  receipt_url?: string
  payment_ref?: string
}

function PaymentStatusContent() {
  const searchParams = useSearchParams()
  const refParam = searchParams.get('ref')
  const [orders, setOrders] = useState<Order[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null)
  const [showUploadModal, setShowUploadModal] = useState(false)

  useEffect(() => {
    loadOrders()
    const interval = setInterval(loadOrders, 5000) // Refresh every 5 seconds
    return () => clearInterval(interval)
  }, [])

  // Highlight order if ref is present
  useEffect(() => {
    if (refParam && orders.length > 0) {
      const order = orders.find(o => o.id === refParam || o.payment_ref === refParam)
      if (order) {
        setSelectedOrder(order)
        setShowUploadModal(true)
      }
    }
  }, [refParam, orders])

  async function loadOrders() {
    try {
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()

      if (!user) {
        setLoading(false)
        return
      }

      const { data, error } = await supabase
        .from('orders')
        .select('*')
        .or(`user_id.eq.${user.id},email.eq.${user.email}`)
        .order('created_at', { ascending: false })

      if (!error && data) {
        setOrders(data as Order[])
      }
    } catch (error) {
      console.error('Error loading orders:', error)
    } finally {
      setLoading(false)
    }
  }

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'paid':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
            <CheckCircle2 className="w-3.5 h-3.5" /> Pagado
          </span>
        )
      case 'failed':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-red-500/10 border border-red-500/20 text-red-400">
            <AlertCircle className="w-3.5 h-3.5" /> Falló
          </span>
        )
      case 'pending':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-500/10 border border-amber-500/20 text-amber-400">
            <Clock className="w-3.5 h-3.5 animate-pulse" /> Pendiente
          </span>
        )
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-gray-500/10 border border-gray-500/20 text-gray-400">
            {status}
          </span>
        )
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#0b0d17] text-white">
        <Loader2 className="w-8 h-8 animate-spin text-purple-400 mb-3" />
        <p className="text-gray-400 text-sm">Cargando tus órdenes...</p>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#0b0d17] p-4 sm:p-6 py-10">
      <div className="max-w-4xl mx-auto space-y-6">
        
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/5 pb-6">
          <div>
            <h1 className="text-2xl sm:text-3xl font-black text-white">Estado de Pagos</h1>
            <p className="text-sm text-gray-400 mt-1">Consulta y gestiona tus compras recientes</p>
          </div>
          <Link href="/" className="inline-flex items-center gap-2 text-xs font-bold text-purple-400 hover:text-purple-300">
            <ArrowLeft className="w-4 h-4" /> Volver al Inicio
          </Link>
        </div>

        {orders.length === 0 ? (
          <div className="glass-card p-12 text-center space-y-4">
            <div className="w-16 h-16 bg-white/5 border border-white/10 rounded-full flex items-center justify-center mx-auto text-gray-400">
              <AlertCircle className="w-8 h-8" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-white">No tienes órdenes registradas</h3>
              <p className="text-xs text-gray-400 mt-1 max-w-sm mx-auto">
                Si realizaste una compra como invitado, las boletas fueron enviadas directamente a tu correo electrónico.
              </p>
            </div>
            <Link href="/eventos" className="inline-block btn-primary px-6 py-2.5 text-xs font-bold">
              Explorar Eventos
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {orders.map((order) => (
              <div
                key={order.id}
                className="glass-card p-5 hover:border-purple-500/30 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-2 flex-1">
                  <div className="flex items-center gap-3 flex-wrap">
                    <span className="font-mono text-sm font-black text-white">
                      #{order.id.substring(0, 8).toUpperCase()}
                    </span>
                    {getStatusBadge(order.status)}
                    <span className="text-xs text-gray-500">
                      {new Date(order.created_at).toLocaleString('es-CO', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit'
                      })}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs pt-1">
                    <div>
                      <span className="text-gray-400 block">Total</span>
                      <span className="text-emerald-400 font-bold text-sm">{formatCOP(order.total)}</span>
                    </div>
                    {order.payment_method && (
                      <div>
                        <span className="text-gray-400 block">Método de Pago</span>
                        <span className="text-gray-200 capitalize font-medium">{order.payment_method}</span>
                      </div>
                    )}
                    {order.receipt_url && (
                      <div>
                        <span className="text-gray-400 block">Comprobante</span>
                        <a
                          href={order.receipt_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-purple-400 hover:underline font-bold inline-flex items-center gap-1"
                        >
                          Ver Archivo <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-3 sm:pt-0 border-t sm:border-t-0 border-white/5">
                  {order.status === 'paid' && (
                    <a
                      href={`/api/ticket/download?orderId=${order.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-4 py-2 bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-md transition-all"
                    >
                      <Download className="w-3.5 h-3.5" /> Boletas
                    </a>
                  )}
                  {order.status === 'pending' && (
                    <button
                      onClick={() => {
                        setSelectedOrder(order)
                        setShowUploadModal(true)
                      }}
                      className="px-4 py-2 bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 transition-colors"
                    >
                      <Upload className="w-3.5 h-3.5" /> Comprobante
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setSelectedOrder(order)
                      setShowUploadModal(true)
                    }}
                    className="px-3.5 py-2 bg-white/5 hover:bg-white/10 text-gray-300 text-xs font-bold rounded-xl border border-white/10 transition-colors"
                  >
                    Detalles
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal de subida / detalles */}
      {showUploadModal && selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
          <div className="glass-card p-6 w-full max-w-md space-y-4 max-h-[85vh] overflow-y-auto relative">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="text-lg font-bold text-white">
                {selectedOrder.status === 'pending' ? 'Subir Comprobante' : 'Detalles de la Orden'}
              </h2>
              <button
                onClick={() => setShowUploadModal(false)}
                className="text-gray-400 hover:text-white text-lg font-bold p-1"
              >
                ✕
              </button>
            </div>

            {selectedOrder.status === 'pending' ? (
              <ReceiptUpload
                orderId={selectedOrder.id}
                paymentMethod={selectedOrder.payment_method || 'transferencia'}
                amount={selectedOrder.total}
                onSuccess={() => {
                  setShowUploadModal(false)
                  loadOrders()
                }}
                onError={(error) => console.error(error)}
              />
            ) : (
              <div className="space-y-3 text-xs">
                <div className="bg-[#131624] p-3 rounded-xl border border-[#262b40] space-y-2">
                  <div className="flex justify-between">
                    <span className="text-gray-400">Orden ID:</span>
                    <span className="font-mono text-white font-bold">{selectedOrder.id}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Cliente:</span>
                    <span className="text-white font-medium">{selectedOrder.customer_name || 'N/A'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Monto:</span>
                    <span className="text-emerald-400 font-bold">{formatCOP(selectedOrder.total)}</span>
                  </div>
                  <div className="flex justify-between items-center pt-1 border-t border-white/5">
                    <span className="text-gray-400">Estado:</span>
                    {getStatusBadge(selectedOrder.status)}
                  </div>
                </div>

                {selectedOrder.receipt_url && (
                  <div className="pt-2">
                    <span className="text-gray-400 block mb-1">Comprobante de Pago</span>
                    <a
                      href={selectedOrder.receipt_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block text-center w-full py-2 bg-white/5 hover:bg-white/10 border border-white/10 text-purple-300 font-bold rounded-xl transition-colors"
                    >
                      Ver / Descargar Comprobante
                    </a>
                  </div>
                )}
              </div>
            )}

            <button
              onClick={() => setShowUploadModal(false)}
              className="w-full py-2.5 bg-white/10 hover:bg-white/15 text-white font-bold rounded-xl text-xs transition-colors"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export default function PaymentStatusPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center bg-[#0b0d17] text-white">
        <Loader2 className="w-8 h-8 animate-spin text-purple-400" />
      </div>
    }>
      <PaymentStatusContent />
    </Suspense>
  )
}