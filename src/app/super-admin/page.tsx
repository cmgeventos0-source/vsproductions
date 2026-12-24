'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import {
  Building2,
  Plus,
  ToggleLeft,
  ToggleRight,
  Loader2,
  ShieldAlert,
  ArrowLeft,
  Users,
  Calendar,
  DollarSign,
  Pencil,
  Trash2,
  Search,
  CreditCard,
  Settings,
  X,
} from 'lucide-react'
import {
  getSuperAdminDashboardAction,
  createTenantAction,
  updateTenantAction,
  toggleTenantStatusAction,
  deleteTenantAction,
  getTenantDetailsAction,
  toggleEventStatusFromSuperAdminAction,
  deleteEventFromSuperAdminAction,
  saveTenantPaymentMethodAction,
  deleteTenantPaymentMethodAction,
} from '../actions'

export const dynamic = 'force-dynamic'

type TenantWithMetrics = {
  id: string
  name: string
  slug: string
  is_active: boolean
  created_at: string
  usersCount: number
  eventsCount: number
  ordersCount: number
  revenue: number
}

type GlobalStats = {
  totalTenants: number
  activeTenants: number
  totalUsers: number
  totalEvents: number
  totalRevenue: number
}

type TenantEvent = {
  id: string
  name: string
  slug: string
  is_active: boolean
  created_at: string
}

type TenantUser = {
  id: string
  name: string
  role: string
  created_at: string
}

type TenantPaymentMethod = {
  id: string
  name: string
  type: string
  account_number?: string | null
  account_holder?: string | null
  instructions?: string | null
  is_active: boolean
}

export default function SuperAdminPage() {
  const [tenants, setTenants] = useState<TenantWithMetrics[]>([])
  const [stats, setStats] = useState<GlobalStats>({
    totalTenants: 0,
    activeTenants: 0,
    totalUsers: 0,
    totalEvents: 0,
    totalRevenue: 0,
  })
  const [loading, setLoading] = useState(true)
  const [newName, setNewName] = useState('')
  const [newSlug, setNewSlug] = useState('')
  const [creating, setCreating] = useState(false)
  const [search, setSearch] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  const [editingTenant, setEditingTenant] = useState<TenantWithMetrics | null>(null)
  const [editName, setEditName] = useState('')
  const [editSlug, setEditSlug] = useState('')
  const [saving, setSaving] = useState(false)

  // Panel de administración de empresa
  const [selectedTenant, setSelectedTenant] = useState<TenantWithMetrics | null>(null)
  const [activeTab, setActiveTab] = useState<'events' | 'payments' | 'users'>('events')
  const [detailsLoading, setDetailsLoading] = useState(false)
  const [tenantEvents, setTenantEvents] = useState<TenantEvent[]>([])
  const [tenantUsers, setTenantUsers] = useState<TenantUser[]>([])
  const [tenantPaymentMethods, setTenantPaymentMethods] = useState<TenantPaymentMethod[]>([])

  // Formulario de medio de pago por empresa
  const [pmName, setPmName] = useState('')
  const [pmType, setPmType] = useState('nequi')
  const [pmAccount, setPmAccount] = useState('')
  const [pmHolder, setPmHolder] = useState('')
  const [pmInstructions, setPmInstructions] = useState('')
  const [savingPm, setSavingPm] = useState(false)

  useEffect(() => {
    loadDashboard()
  }, [])

  function showToast(msg: string) {
    setToast(msg)
    setTimeout(() => setToast(null), 3500)
  }

  async function loadDashboard() {
    setLoading(true)
    setError(null)
    const res = await getSuperAdminDashboardAction()
    if (!res.success) {
      setError(res.error || 'Error al cargar el panel SaaS.')
    } else {
      setTenants(res.tenants || [])
      if (res.stats) setStats(res.stats)
    }
    setLoading(false)
  }

  async function openTenantManager(tenant: TenantWithMetrics) {
    setSelectedTenant(tenant)
    setActiveTab('events')
    await loadTenantDetails(tenant.id)
  }

  async function loadTenantDetails(tenantId: string) {
    setDetailsLoading(true)
    const res = await getTenantDetailsAction(tenantId)
    if (res.success) {
      setTenantEvents(res.events || [])
      setTenantUsers(res.users || [])
      setTenantPaymentMethods(res.paymentMethods || [])
    } else {
      showToast('Error cargando detalles: ' + res.error)
    }
    setDetailsLoading(false)
  }

  async function handleCreateTenant(e: React.FormEvent) {
    e.preventDefault()
    setCreating(true)
    setError(null)

    const res = await createTenantAction({ name: newName, slug: newSlug })
    if (!res.success) {
      setError(res.error || 'Error al crear empresa')
    } else {
      setNewName('')
      setNewSlug('')
      showToast('Empresa creada exitosamente')
      await loadDashboard()
    }
    setCreating(false)
  }

  async function handleToggleStatus(id: string, currentStatus: boolean) {
    const res = await toggleTenantStatusAction(id, currentStatus)
    if (!res.success) {
      showToast('Error: ' + res.error)
    } else {
      showToast(currentStatus ? 'Empresa deshabilitada' : 'Empresa habilitada')
      await loadDashboard()
    }
  }

  function openEdit(tenant: TenantWithMetrics) {
    setEditingTenant(tenant)
    setEditName(tenant.name)
    setEditSlug(tenant.slug)
  }

  async function handleUpdateTenant(e: React.FormEvent) {
    e.preventDefault()
    if (!editingTenant) return
    setSaving(true)
    const res = await updateTenantAction(editingTenant.id, {
      name: editName,
      slug: editSlug,
    })
    if (!res.success) {
      showToast('Error: ' + res.error)
    } else {
      showToast('Empresa actualizada')
      setEditingTenant(null)
      await loadDashboard()
    }
    setSaving(false)
  }

  async function handleDeleteTenant(tenant: TenantWithMetrics) {
    if (
      !confirm(
        `¿Eliminar permanentemente la empresa "${tenant.name}"? Esta acción fallará si tiene eventos, usuarios u órdenes asociadas.`
      )
    ) {
      return
    }
    const res = await deleteTenantAction(tenant.id)
    if (!res.success) {
      showToast('No se pudo eliminar: ' + res.error)
    } else {
      showToast('Empresa eliminada')
      if (selectedTenant?.id === tenant.id) setSelectedTenant(null)
      await loadDashboard()
    }
  }

  async function handleToggleEvent(eventId: string, isActive: boolean) {
    if (!selectedTenant) return
    const res = await toggleEventStatusFromSuperAdminAction(eventId, isActive)
    if (!res.success) {
      showToast('Error: ' + res.error)
    } else {
      showToast(isActive ? 'Evento desactivado' : 'Evento activado')
      await loadTenantDetails(selectedTenant.id)
    }
  }

  async function handleDeleteEvent(eventId: string, eventName: string) {
    if (!selectedTenant) return
    if (!confirm(`¿Eliminar permanentemente el evento "${eventName}"?`)) return
    const res = await deleteEventFromSuperAdminAction(eventId)
    if (!res.success) {
      showToast('No se pudo eliminar el evento: ' + res.error)
    } else {
      showToast('Evento eliminado')
      await loadTenantDetails(selectedTenant.id)
      await loadDashboard()
    }
  }

  async function handleAddPaymentMethod(e: React.FormEvent) {
    e.preventDefault()
    if (!selectedTenant) return
    setSavingPm(true)
    const res = await saveTenantPaymentMethodAction(selectedTenant.id, {
      name: pmName,
      type: pmType,
      account_number: pmAccount,
      account_holder: pmHolder,
      instructions: pmInstructions,
      is_active: true,
    })
    if (!res.success) {
      showToast('Error: ' + res.error)
    } else {
      showToast('Medio de pago agregado a ' + selectedTenant.name)
      setPmName('')
      setPmAccount('')
      setPmHolder('')
      setPmInstructions('')
      await loadTenantDetails(selectedTenant.id)
    }
    setSavingPm(false)
  }

  async function handleTogglePaymentMethod(pm: TenantPaymentMethod) {
    if (!selectedTenant) return
    const res = await saveTenantPaymentMethodAction(selectedTenant.id, {
      id: pm.id,
      name: pm.name,
      type: pm.type,
      account_number: pm.account_number || undefined,
      account_holder: pm.account_holder || undefined,
      instructions: pm.instructions || undefined,
      is_active: !pm.is_active,
    })
    if (!res.success) {
      showToast('Error: ' + res.error)
    } else {
      showToast(pm.is_active ? 'Medio de pago desactivado' : 'Medio de pago activado')
      await loadTenantDetails(selectedTenant.id)
    }
  }

  async function handleDeletePaymentMethod(methodId: string) {
    if (!selectedTenant) return
    if (!confirm('¿Eliminar este medio de pago?')) return
    const res = await deleteTenantPaymentMethodAction(methodId)
    if (!res.success) {
      showToast('Error: ' + res.error)
    } else {
      showToast('Medio de pago eliminado')
      await loadTenantDetails(selectedTenant.id)
    }
  }

  const formatCOP = (val: number) =>
    new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      maximumFractionDigits: 0,
    }).format(val)

  const filteredTenants = tenants.filter(
    (t) =>
      t.name.toLowerCase().includes(search.toLowerCase()) ||
      t.slug.toLowerCase().includes(search.toLowerCase())
  )

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0b0d17] flex items-center justify-center text-white">
        <Loader2 className="w-8 h-8 animate-spin text-purple-500" />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#0b0d17] text-white p-4 sm:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-6">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-purple-600/20 border border-purple-500/30 rounded-2xl text-purple-400">
              <Building2 className="w-8 h-8" />
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-black">Panel SaaS — Super Admin</h1>
              <p className="text-sm text-gray-400">
                Control total de empresas, eventos, usuarios y medios de pago
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/admin/usuarios"
              className="btn-outline text-xs py-2 px-3 flex items-center gap-1.5"
            >
              <Users className="w-3.5 h-3.5" /> Gestionar Usuarios
            </Link>
            <Link
              href="/admin"
              className="inline-flex items-center gap-2 text-xs font-bold text-gray-400 hover:text-white"
            >
              <ArrowLeft className="w-4 h-4" /> Ir a Panel Admin
            </Link>
          </div>
        </div>

        {/* KPIs Globales */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="glass-card p-5 space-y-1">
            <div className="flex items-center justify-between text-xs text-gray-400">
              <span>Empresas Activas</span>
              <Building2 className="w-4 h-4 text-purple-400" />
            </div>
            <p className="text-2xl font-black">
              {stats.activeTenants}{' '}
              <span className="text-xs font-normal text-gray-400">/ {stats.totalTenants}</span>
            </p>
          </div>
          <div className="glass-card p-5 space-y-1">
            <div className="flex items-center justify-between text-xs text-gray-400">
              <span>Usuarios Totales</span>
              <Users className="w-4 h-4 text-blue-400" />
            </div>
            <p className="text-2xl font-black">{stats.totalUsers}</p>
          </div>
          <div className="glass-card p-5 space-y-1">
            <div className="flex items-center justify-between text-xs text-gray-400">
              <span>Eventos Totales</span>
              <Calendar className="w-4 h-4 text-amber-400" />
            </div>
            <p className="text-2xl font-black">{stats.totalEvents}</p>
          </div>
          <div className="glass-card p-5 space-y-1">
            <div className="flex items-center justify-between text-xs text-gray-400">
              <span>Ingresos Totales</span>
              <DollarSign className="w-4 h-4 text-emerald-400" />
            </div>
            <p className="text-2xl font-black text-emerald-400">{formatCOP(stats.totalRevenue)}</p>
          </div>
        </div>

        {error && (
          <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-xl text-sm text-red-300 flex items-center gap-3">
            <ShieldAlert className="w-5 h-5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Crear nueva empresa */}
        <div className="glass-card p-6 space-y-4">
          <h2 className="text-lg font-bold">Registrar Nueva Empresa (Tenant)</h2>
          <form onSubmit={handleCreateTenant} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              placeholder="Nombre de la Empresa (Ej: Productora XYZ)"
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
              Crear Empresa
            </button>
          </form>
        </div>

        {/* Listado de Empresas con Métricas */}
        <div className="glass-card overflow-hidden">
          <div className="p-5 border-b border-white/10 flex flex-wrap items-center justify-between gap-4">
            <span className="font-bold">
              Empresas de la Plataforma ({filteredTenants.length})
            </span>
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Buscar por nombre o slug..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="input text-xs pl-9 py-2 w-full"
              />
            </div>
          </div>

          <div className="divide-y divide-white/5">
            {filteredTenants.map((tenant) => (
              <div
                key={tenant.id}
                className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-white/[0.02] transition-colors"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center gap-3">
                    <span className="font-bold text-base">{tenant.name}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                        tenant.is_active
                          ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                          : 'bg-red-500/10 text-red-400 border border-red-500/20'
                      }`}
                    >
                      {tenant.is_active ? 'Activo' : 'Deshabilitado'}
                    </span>
                  </div>
                  <p className="text-xs text-gray-400">
                    Slug: <code className="text-purple-300 font-mono">{tenant.slug}</code> · ID:{' '}
                    <span className="font-mono text-[11px]">{tenant.id}</span>
                  </p>
                  <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-gray-300">
                    <span className="flex items-center gap-1">
                      <Users className="w-3.5 h-3.5 text-blue-400" /> {tenant.usersCount} usuarios
                    </span>
                    <span className="flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-amber-400" /> {tenant.eventsCount} eventos
                    </span>
                    <span className="flex items-center gap-1">
                      <DollarSign className="w-3.5 h-3.5 text-emerald-400" /> {tenant.ordersCount} ventas (
                      {formatCOP(tenant.revenue)})
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => openTenantManager(tenant)}
                    className="px-3 py-1.5 rounded-xl text-xs font-bold bg-purple-600/20 hover:bg-purple-600/30 text-purple-300 border border-purple-500/30 flex items-center gap-1.5"
                  >
                    <Settings className="w-3.5 h-3.5" /> Administrar
                  </button>
                  <button
                    onClick={() => openEdit(tenant)}
                    className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white/5 hover:bg-white/10 border border-white/10 flex items-center gap-1.5"
                  >
                    <Pencil className="w-3.5 h-3.5" /> Editar
                  </button>
                  <button
                    onClick={() => handleToggleStatus(tenant.id, tenant.is_active)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors ${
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
                  <button
                    onClick={() => handleDeleteTenant(tenant)}
                    className="px-3 py-1.5 rounded-xl text-xs font-bold bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 flex items-center gap-1.5"
                    title="Eliminar empresa"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Panel de Administración de Empresa Seleccionada */}
        {selectedTenant && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
            <div className="glass-card w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
              <div className="p-5 border-b border-white/10 flex items-center justify-between">
                <div>
                  <h2 className="text-xl font-black flex items-center gap-2">
                    <Building2 className="w-5 h-5 text-purple-400" />
                    {selectedTenant.name}
                  </h2>
                  <p className="text-xs text-gray-400">
                    Configuración exclusiva de Super Admin · Slug: {selectedTenant.slug}
                  </p>
                </div>
                <button
                  onClick={() => setSelectedTenant(null)}
                  className="p-2 rounded-lg hover:bg-white/10 text-gray-400 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Tabs */}
              <div className="flex border-b border-white/10 px-5 gap-4 bg-white/[0.02]">
                <button
                  onClick={() => setActiveTab('events')}
                  className={`py-3 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-colors ${
                    activeTab === 'events'
                      ? 'border-purple-500 text-purple-300'
                      : 'border-transparent text-gray-400 hover:text-white'
                  }`}
                >
                  <Calendar className="w-4 h-4" /> Eventos ({tenantEvents.length})
                </button>
                <button
                  onClick={() => setActiveTab('payments')}
                  className={`py-3 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-colors ${
                    activeTab === 'payments'
                      ? 'border-purple-500 text-purple-300'
                      : 'border-transparent text-gray-400 hover:text-white'
                  }`}
                >
                  <CreditCard className="w-4 h-4" /> Medios de Pago ({tenantPaymentMethods.length})
                </button>
                <button
                  onClick={() => setActiveTab('users')}
                  className={`py-3 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-colors ${
                    activeTab === 'users'
                      ? 'border-purple-500 text-purple-300'
                      : 'border-transparent text-gray-400 hover:text-white'
                  }`}
                >
                  <Users className="w-4 h-4" /> Usuarios ({tenantUsers.length})
                </button>
              </div>

              {/* Contenido del Tab */}
              <div className="p-5 overflow-y-auto space-y-4 flex-1">
                {detailsLoading ? (
                  <div className="py-12 flex justify-center">
                    <Loader2 className="w-6 h-6 animate-spin text-purple-400" />
                  </div>
                ) : activeTab === 'events' ? (
                  <div className="space-y-3">
                    {tenantEvents.length === 0 ? (
                      <p className="text-sm text-gray-400 text-center py-8">
                        Esta empresa no tiene eventos registrados.
                      </p>
                    ) : (
                      tenantEvents.map((ev) => (
                        <div
                          key={ev.id}
                          className="p-4 rounded-xl bg-white/[0.03] border border-white/10 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-sm">{ev.name}</span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  ev.is_active
                                    ? 'bg-emerald-500/10 text-emerald-400'
                                    : 'bg-red-500/10 text-red-400'
                                }`}
                              >
                                {ev.is_active ? 'Activo' : 'Inactivo'}
                              </span>
                            </div>
                            <p className="text-xs text-gray-400">Slug: {ev.slug}</p>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => handleToggleEvent(ev.id, ev.is_active)}
                              className="px-3 py-1.5 rounded-lg text-xs font-bold bg-white/5 hover:bg-white/10 border border-white/10"
                            >
                              {ev.is_active ? 'Desactivar' : 'Activar'}
                            </button>
                            <button
                              onClick={() => handleDeleteEvent(ev.id, ev.name)}
                              className="px-3 py-1.5 rounded-lg text-xs font-bold bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 flex items-center gap-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Eliminar
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                ) : activeTab === 'payments' ? (
                  <div className="space-y-5">
                    <form
                      onSubmit={handleAddPaymentMethod}
                      className="p-4 rounded-xl bg-white/[0.03] border border-white/10 space-y-3"
                    >
                      <h3 className="text-sm font-bold">Agregar Medio de Pago para {selectedTenant.name}</h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input
                          className="input text-xs"
                          placeholder="Nombre (Ej: Nequi Principal)"
                          value={pmName}
                          onChange={(e) => setPmName(e.target.value)}
                          required
                        />
                        <select
                          className="input text-xs"
                          value={pmType}
                          onChange={(e) => setPmType(e.target.value)}
                        >
                          <option value="nequi">Nequi</option>
                          <option value="daviplata">Daviplata</option>
                          <option value="bancolombia">Bancolombia</option>
                          <option value="wompi">Wompi</option>
                          <option value="mercadopago">MercadoPago</option>
                          <option value="other">Otro</option>
                        </select>
                        <input
                          className="input text-xs"
                          placeholder="Número de cuenta / teléfono"
                          value={pmAccount}
                          onChange={(e) => setPmAccount(e.target.value)}
                        />
                        <input
                          className="input text-xs"
                          placeholder="Titular de la cuenta"
                          value={pmHolder}
                          onChange={(e) => setPmHolder(e.target.value)}
                        />
                      </div>
                      <input
                        className="input text-xs w-full"
                        placeholder="Instrucciones para el comprador (opcional)"
                        value={pmInstructions}
                        onChange={(e) => setPmInstructions(e.target.value)}
                      />
                      <button
                        type="submit"
                        disabled={savingPm}
                        className="btn-primary text-xs py-2 px-4 flex items-center gap-1.5"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        {savingPm ? 'Guardando...' : 'Agregar Medio de Pago'}
                      </button>
                    </form>

                    <div className="space-y-2">
                      {tenantPaymentMethods.length === 0 ? (
                        <p className="text-sm text-gray-400 text-center py-6">
                          No hay medios de pago configurados para esta empresa.
                        </p>
                      ) : (
                        tenantPaymentMethods.map((pm) => (
                          <div
                            key={pm.id}
                            className="p-4 rounded-xl bg-white/[0.03] border border-white/10 flex flex-wrap items-center justify-between gap-3"
                          >
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-sm">{pm.name}</span>
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-purple-500/20 text-purple-300">
                                  {pm.type}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                    pm.is_active
                                      ? 'bg-emerald-500/10 text-emerald-400'
                                      : 'bg-red-500/10 text-red-400'
                                  }`}
                                >
                                  {pm.is_active ? 'Activo' : 'Inactivo'}
                                </span>
                              </div>
                              <p className="text-xs text-gray-400 mt-1">
                                Cuenta: {pm.account_number || '—'} · Titular: {pm.account_holder || '—'}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                onClick={() => handleTogglePaymentMethod(pm)}
                                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-white/5 hover:bg-white/10 border border-white/10"
                              >
                                {pm.is_active ? 'Desactivar' : 'Activar'}
                              </button>
                              <button
                                onClick={() => handleDeletePaymentMethod(pm.id)}
                                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex justify-end">
                      <Link href="/admin/usuarios" className="btn-primary text-xs py-2 px-3">
                        + Crear o Editar Usuarios
                      </Link>
                    </div>
                    {tenantUsers.length === 0 ? (
                      <p className="text-sm text-gray-400 text-center py-8">
                        No hay usuarios asignados a esta empresa.
                      </p>
                    ) : (
                      tenantUsers.map((u) => (
                        <div
                          key={u.id}
                          className="p-3 rounded-xl bg-white/[0.03] border border-white/10 flex items-center justify-between"
                        >
                          <div>
                            <p className="font-bold text-sm">{u.name || 'Sin nombre'}</p>
                            <p className="text-xs text-gray-400 font-mono">{u.id}</p>
                          </div>
                          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-purple-500/20 text-purple-300">
                            {u.role}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Modal Editar Empresa */}
        {editingTenant && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
            <div className="glass-card p-6 w-full max-w-md space-y-4">
              <h2 className="text-lg font-bold">Editar Empresa: {editingTenant.name}</h2>
              <form onSubmit={handleUpdateTenant} className="space-y-3">
                <div>
                  <label className="text-xs text-gray-400 block mb-1">Nombre</label>
                  <input
                    className="input text-sm w-full"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="text-xs text-gray-400 block mb-1">Slug</label>
                  <input
                    className="input text-sm w-full"
                    value={editSlug}
                    onChange={(e) => setEditSlug(e.target.value)}
                    required
                  />
                </div>
                <div className="flex gap-2 pt-2">
                  <button type="submit" disabled={saving} className="btn-primary text-sm flex-1">
                    {saving ? 'Guardando...' : 'Guardar'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingTenant(null)}
                    className="btn-outline text-sm flex-1"
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {toast && (
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 rounded-2xl bg-surface border border-white/10 px-6 py-3 text-sm font-semibold shadow-2xl text-white">
            {toast}
          </div>
        )}
      </div>
    </div>
  )
}
