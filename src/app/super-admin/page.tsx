'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Building2, Plus, ToggleLeft, ToggleRight, Loader2, ShieldAlert, ArrowLeft } from 'lucide-react'
import Link from 'next/link'

export const dynamic = 'force-dynamic'

type Tenant = {
  id: string
  name: string
  slug: string
  is_active: boolean
  created_at: string
}

export default function SuperAdminPage() {
  const [tenants, setTenants] = useState<Tenant[]>([])
  const [loading, setLoading] = useState(true)
  const [newName, setNewName] = useState('')
  const [newSlug, setNewSlug] = useState('')
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    loadTenants()
  }, [])

  async function loadTenants() {
    setLoading(true)
    const supabase = createClient()
    const { data, error } = await supabase
      .from('tenants')
      .select('*')
      .order('created_at', { ascending: false })

    if (error) {
      console.error('Error loading tenants:', error)
      setError('Error al cargar clientes. Asegúrate de ejecutar la migración SQL.')
    } else {
      setTenants(data || [])
    }
    setLoading(false)
  }

  async function handleCreateTenant(e: React.FormEvent) {
    e.preventDefault()
    setCreating(true)
    setError(null)

    const supabase = createClient()
    const { error } = await supabase.from('tenants').insert([
      { name: newName, slug: newSlug || newName.toLowerCase().replace(/\s+/g, '-'), is_active: true }
    ])

    if (error) {
      setError(error.message)
    } else {
      setNewName('')
      setNewSlug('')
      loadTenants()
    }
    setCreating(false)
  }

  async function toggleTenantStatus(id: string, currentStatus: boolean) {
    const supabase = createClient()
    const { error } = await supabase
      .from('tenants')
      .update({ is_active: !currentStatus })
      .eq('id', id)

    if (error) {
      alert('Error al actualizar estado: ' + error.message)
    } else {
      loadTenants()
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0b0d17] flex items-center justify-center text-white">
        <Loader2 className="w-8 h-8 animate-spin text-purple-500" />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#0b0d17] text-white p-4 sm:p-8">
      <div className="max-w-5xl mx-auto space-y-6">
        
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 pb-6">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-purple-600/20 border border-purple-500/30 rounded-2xl text-purple-400">
              <Building2 className="w-8 h-8" />
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-black">Panel SaaS — Super Admin</h1>
              <p className="text-sm text-gray-400">Habilita, deshabilita y administra todos los clientes de la plataforma</p>
            </div>
          </div>
          <Link href="/admin" className="inline-flex items-center gap-2 text-xs font-bold text-gray-400 hover:text-white">
            <ArrowLeft className="w-4 h-4" /> Ir a Panel Admin
          </Link>
        </div>

        {error && (
          <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-xl text-sm text-red-300 flex items-center gap-3">
            <ShieldAlert className="w-5 h-5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Crear nuevo cliente */}
        <div className="glass-card p-6 space-y-4">
          <h2 className="text-lg font-bold">Registrar Nuevo Cliente (Tenant)</h2>
          <form onSubmit={handleCreateTenant} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              placeholder="Nombre del Cliente (Ej: Productora XYZ)"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              required
              className="input text-sm py-2.5"
            />
            <input
              type="text"
              placeholder="Slug único (Ej: productora-xyz)"
              value={newSlug}
              onChange={(e) => setNewSlug(e.target.value)}
              className="input text-sm py-2.5"
            />
            <button
              type="submit"
              disabled={creating}
              className="btn-primary py-2.5 text-sm font-bold flex items-center justify-center gap-2"
            >
              {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              Crear Cliente
            </button>
          </form>
        </div>

        {/* Listado de Clientes */}
        <div className="glass-card overflow-hidden">
          <div className="p-5 border-b border-white/10 font-bold">
            Clientes Activos e Inactivos ({tenants.length})
          </div>
          <div className="divide-y divide-white/5">
            {tenants.map((tenant) => (
              <div key={tenant.id} className="p-4 sm:p-5 flex items-center justify-between gap-4 hover:bg-white/[0.02] transition-colors">
                <div className="space-y-1">
                  <div className="flex items-center gap-3">
                    <span className="font-bold text-base">{tenant.name}</span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                      tenant.is_active ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-red-500/10 text-red-400 border border-red-500/20'
                    }`}>
                      {tenant.is_active ? 'Activo' : 'Deshabilitado'}
                    </span>
                  </div>
                  <p className="text-xs text-gray-400">Slug: <code className="text-purple-300 font-mono">{tenant.slug}</code> · ID: {tenant.id}</p>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    onClick={() => toggleTenantStatus(tenant.id, tenant.is_active)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors ${
                      tenant.is_active 
                        ? 'bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20' 
                        : 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/20'
                    }`}
                  >
                    {tenant.is_active ? (
                      <>
                        <ToggleRight className="w-4 h-4" /> Deshabilitar
                      </>
                    ) : (
                      <>
                        <ToggleLeft className="w-4 h-4" /> Habilitar
                      </>
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

      </div>
    </div>
  )
}
