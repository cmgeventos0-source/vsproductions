'use client'

import { useEffect, useMemo, useState } from 'react'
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
  Crown,
  TrendingUp,
  Percent,
  Palette,
  Globe,
  Mail,
  Phone,
  CheckCircle2,
  AlertTriangle,
  Layers,
  Activity,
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
  startImpersonationAction,
  createTenantInvoiceAction,
  markInvoicePaidAction,
  deleteInvoiceAction,
  setFeatureFlagAction,
  getAuditLogsAction,
  getUsageStatsAction,
  getAnnouncementsAction,
  createAnnouncementAction,
  deleteAnnouncementAction,
  getTicketsAction,
  updateTicketAction,
  getDunningOverviewAction,
  runDunningCheckAction,
  reactivateTenantAction,
  uploadImageAction,
} from '../actions'

export const dynamic = 'force-dynamic'

type TenantWithMetrics = {
  id: string
  name: string
  slug: string
  is_active: boolean
  created_at: string
  plan: string
  subscription_status: string
  max_events: number
  max_users: number
  commission_percent: number
  primary_color?: string | null
  custom_domain?: string | null
  support_email?: string | null
  support_phone?: string | null
  usersCount: number
  eventsCount: number
  ordersCount: number
  revenue: number
  platformCommission: number
}

type GlobalStats = {
  totalTenants: number
  activeTenants: number
  totalUsers: number
  totalEvents: number
  totalRevenue: number
  totalCommission: number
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

type TenantInvoice = {
  id: string
  amount: number
  status: string
  due_date?: string | null
  paid_at?: string | null
  description: string
  created_at: string
}

type FeatureFlag = {
  id: string
  feature_name: string
  is_enabled: boolean
}

type AuditLog = {
  id: string
  tenant_id?: string | null
  user_id?: string | null
  action: string
  table_name?: string | null
  record_id?: string | null
  old_data?: any
  new_data?: any
  created_at: string
}

type Announcement = {
  id: string
  title: string
  message: string
  type: 'info' | 'warning' | 'success' | 'error'
  is_active: boolean
  starts_at: string
  ends_at?: string | null
}

type SupportTicket = {
  id: string
  tenant_id: string
  subject: string
  status: 'open' | 'in_progress' | 'resolved' | 'closed'
  priority: 'low' | 'medium' | 'high' | 'urgent'
  category: 'bug' | 'feature' | 'billing' | 'general' | 'technical'
  created_at: string
}

const PLANS = [
  {
    id: 'free',
    name: 'Free',
    price: '$0',
    maxEvents: 2,
    maxUsers: 3,
    commission: 10,
    color: 'text-slate-300',
    bg: 'bg-slate-500/10 border-slate-500/30',
    features: ['2 eventos', '3 usuarios', 'Comisión 10%', 'Soporte por email'],
  },
  {
    id: 'pro',
    name: 'Pro',
    price: '$99.000',
    maxEvents: 10,
    maxUsers: 10,
    commission: 5,
    color: 'text-purple-300',
    bg: 'bg-purple-500/10 border-purple-500/30',
    features: ['10 eventos', '10 usuarios', 'Comisión 5%', 'Medios de pago propios'],
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    price: '$299.000',
    maxEvents: 100,
    maxUsers: 50,
    commission: 2,
    color: 'text-amber-300',
    bg: 'bg-amber-500/10 border-amber-500/30',
    features: ['100 eventos', '50 usuarios', 'Comisión 2%', 'Dominio personalizado'],
  },
]

const STATUS_LABELS: Record<string, { label: string; cls: string }> = {
  active: { label: 'Activa', cls: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30' },
  trial: { label: 'Prueba', cls: 'bg-blue-500/10 text-blue-400 border-blue-500/30' },
  past_due: { label: 'Vencida', cls: 'bg-amber-500/10 text-amber-400 border-amber-500/30' },
  suspended: { label: 'Suspendida', cls: 'bg-red-500/10 text-red-400 border-red-500/30' },
}

export default function SuperAdminPage() {
  const [tenants, setTenants] = useState<TenantWithMetrics[]>([])
  const [stats, setStats] = useState<GlobalStats>({
    totalTenants: 0,
    activeTenants: 0,
    totalUsers: 0,
    totalEvents: 0,
    totalRevenue: 0,
    totalCommission: 0,
  })
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [planFilter, setPlanFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [error, setError] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  // Crear empresa
  const [showCreate, setShowCreate] = useState(false)
  const [newName, setNewName] = useState('')
  const [newSlug, setNewSlug] = useState('')
  const [newPlan, setNewPlan] = useState('pro')
  const [newMaxEvents, setNewMaxEvents] = useState(10)
  const [newMaxUsers, setNewMaxUsers] = useState(10)
  const [newCommission, setNewCommission] = useState(5)
  const [newAdminEmail, setNewAdminEmail] = useState('')
  const [newAdminPassword, setNewAdminPassword] = useState('')
  const [newAdminName, setNewAdminName] = useState('')
  const [creating, setCreating] = useState(false)

  // Editar empresa (config completa)
  const [editingTenant, setEditingTenant] = useState<TenantWithMetrics | null>(null)
  const [editName, setEditName] = useState('')
  const [editSlug, setEditSlug] = useState('')
  const [editPlan, setEditPlan] = useState('pro')
  const [editStatus, setEditStatus] = useState('active')
  const [editMaxEvents, setEditMaxEvents] = useState(10)
  const [editMaxUsers, setEditMaxUsers] = useState(10)
  const [editCommission, setEditCommission] = useState(5)
  const [editColor, setEditColor] = useState('#9333ea')
  const [editDomain, setEditDomain] = useState('')
  const [editSupportEmail, setEditSupportEmail] = useState('')
  const [editSupportPhone, setEditSupportPhone] = useState('')
  const [saving, setSaving] = useState(false)

  // Panel de administración de empresa
  const [selectedTenant, setSelectedTenant] = useState<TenantWithMetrics | null>(null)
  const [activeTab, setActiveTab] = useState<'events' | 'payments' | 'users' | 'invoices' | 'features'>('events')
  const [activeMenu, setActiveMenu] = useState<'dashboard' | 'empresas' | 'cobros' | 'auditoria' | 'anuncios' | 'tickets'>('dashboard')
  const [detailsLoading, setDetailsLoading] = useState(false)
  const [tenantEvents, setTenantEvents] = useState<TenantEvent[]>([])
  const [tenantUsers, setTenantUsers] = useState<TenantUser[]>([])
  const [tenantPaymentMethods, setTenantPaymentMethods] = useState<TenantPaymentMethod[]>([])
  const [tenantInvoices, setTenantInvoices] = useState<TenantInvoice[]>([])
  const [tenantFeatureFlags, setTenantFeatureFlags] = useState<FeatureFlag[]>([])
  // Auditoría
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([])
  const [auditLoading, setAuditLoading] = useState(false)
  const [auditCount, setAuditCount] = useState(0)
  const [auditFilter, setAuditFilter] = useState({ action: '', tenant_id: '' })
  // Usage stats
  const [usageStats, setUsageStats] = useState<Record<string, Record<string, number>>>({})
  // Comunicación (Anuncios y Tickets)
  const [announcements, setAnnouncements] = useState<Announcement[]>([])
  const [annLoading, setAnnLoading] = useState(false)
  const [newAnnTitle, setNewAnnTitle] = useState('')
  const [newAnnMessage, setNewAnnMessage] = useState('')
  const [newAnnType, setNewAnnType] = useState<'info' | 'warning' | 'success' | 'error'>('info')
  const [creatingAnn, setCreatingAnn] = useState(false)

  const [tickets, setTickets] = useState<SupportTicket[]>([])
  const [ticketsLoading, setTicketsLoading] = useState(false)
  const [ticketStatusFilter, setTicketStatusFilter] = useState('')

  // Dunning / Cobros
  const [dunningLoading, setDunningLoading] = useState(false)
  const [runningDunning, setRunningDunning] = useState(false)
  const [dunningInvoices, setDunningInvoices] = useState<any[]>([])
  const [dunningTenants, setDunningTenants] = useState<any[]>([])
  const [dunningLogs, setDunningLogs] = useState<any[]>([])

  // Formulario de medio de pago por empresa
  const [pmName, setPmName] = useState('')
  const [pmType, setPmType] = useState('nequi')
  const [pmAccount, setPmAccount] = useState('')
  const [pmHolder, setPmHolder] = useState('')
  const [pmInstructions, setPmInstructions] = useState('')
  const [pmImageUrl, setPmImageUrl] = useState('')
  const [uploadingPmImage, setUploadingPmImage] = useState(false)
  const [editingPmId, setEditingPmId] = useState<string | null>(null)
  // Credenciales de pasarelas (Wompi / Mercado Pago)
  const [pmEnv, setPmEnv] = useState<'sandbox' | 'production'>('sandbox')
  const [pmPublicKey, setPmPublicKey] = useState('')
  const [pmPrivateKey, setPmPrivateKey] = useState('')
  const [pmIntegritySecret, setPmIntegritySecret] = useState('')
  const [pmEventsSecret, setPmEventsSecret] = useState('')
  const [pmAccessToken, setPmAccessToken] = useState('')
  const [pmWebhookSecret, setPmWebhookSecret] = useState('')
  const [pmWebhookUrl, setPmWebhookUrl] = useState('')
  const [savingPm, setSavingPm] = useState(false)

  // Formulario de factura manual
  const [invAmount, setInvAmount] = useState('')
  const [invDesc, setInvDesc] = useState('')
  const [invDueDate, setInvDueDate] = useState('')
  const [savingInv, setSavingInv] = useState(false)

  useEffect(() => {
    loadDashboard()
    loadUsageStats()
  }, [])
  useEffect(() => {
    if (activeMenu === 'auditoria') {
      loadAuditLogs()
    } else if (activeMenu === 'anuncios') {
      loadAnnouncements()
    } else if (activeMenu === 'tickets') {
      loadTickets()
    } else if (activeMenu === 'cobros') {
      loadDunning()
    }
  }, [activeMenu])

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

  async function loadTenantDetails(tenantId: string) {
    setDetailsLoading(true)
    const res = await getTenantDetailsAction(tenantId)
    if (res.success) {
      setTenantEvents(res.events || [])
      setTenantUsers(res.users || [])
      setTenantPaymentMethods(res.paymentMethods || [])
      setTenantInvoices(res.invoices || [])
      setTenantFeatureFlags(res.featureFlags || [])
    } else {
      showToast('Error cargando detalles: ' + res.error)
    }
    setDetailsLoading(false)
  }

  async function loadAuditLogs() {
    setAuditLoading(true)
    const res = await getAuditLogsAction({
      action: auditFilter.action || undefined,
      tenant_id: auditFilter.tenant_id || undefined,
      limit: 50,
    })
    if (res.success) {
      setAuditLogs(res.data || [])
      setAuditCount(res.count || 0)
    } else {
      showToast('Error cargando auditoría: ' + res.error)
    }
    setAuditLoading(false)
  }

  async function loadAnnouncements() {
    setAnnLoading(true)
    const res = await getAnnouncementsAction()
    if (res.success) {
      setAnnouncements(res.data || [])
    } else {
      showToast('Error cargando anuncios: ' + res.error)
    }
    setAnnLoading(false)
  }

  async function handleCreateAnnouncement(e: React.FormEvent) {
    e.preventDefault()
    setCreatingAnn(true)
    const res = await createAnnouncementAction({
      title: newAnnTitle,
      message: newAnnMessage,
      type: newAnnType,
    })
    if (!res.success) {
      showToast('Error al crear anuncio: ' + res.error)
    } else {
      showToast('Anuncio publicado exitosamente')
      setNewAnnTitle('')
      setNewAnnMessage('')
      await loadAnnouncements()
    }
    setCreatingAnn(false)
  }

  async function handleDeleteAnnouncement(id: string) {
    if (!confirm('¿Eliminar este anuncio?')) return
    const res = await deleteAnnouncementAction(id)
    if (!res.success) {
      showToast('Error al eliminar: ' + res.error)
    } else {
      showToast('Anuncio eliminado')
      await loadAnnouncements()
    }
  }

  async function loadTickets() {
    setTicketsLoading(true)
    const res = await getTicketsAction({
      status: ticketStatusFilter || undefined,
      limit: 50,
    })
    if (res.success) {
      setTickets(res.data || [])
    } else {
      showToast('Error cargando tickets: ' + res.error)
    }
    setTicketsLoading(false)
  }

  async function handleUpdateTicketStatus(id: string, newStatus: 'open' | 'in_progress' | 'resolved' | 'closed') {
    const res = await updateTicketAction(id, { status: newStatus })
    if (!res.success) {
      showToast('Error actualizando ticket: ' + res.error)
    } else {
      showToast('Estado del ticket actualizado')
      await loadTickets()
    }
  }

  async function loadUsageStats() {
    const res = await getUsageStatsAction()
    if (res.success) {
      setUsageStats(res.stats || {})
    } else {
      showToast('Error cargando estadísticas de uso: ' + res.error)
    }
  }

  async function loadDunning() {
    setDunningLoading(true)
    const res = await getDunningOverviewAction()
    if (res.success) {
      setDunningInvoices(res.overdueInvoices || [])
      setDunningTenants(res.atRiskTenants || [])
      setDunningLogs(res.logs || [])
    } else {
      showToast('Error cargando cobros: ' + res.error)
    }
    setDunningLoading(false)
  }

  async function handleRunDunning() {
    setRunningDunning(true)
    const res = await runDunningCheckAction(7)
    if (!res.success) {
      showToast('Error ejecutando revisión: ' + res.error)
    } else {
      showToast(`Revisión lista: ${res.markedOverdue} vencidas, ${res.graceStarted} en gracia, ${res.suspendedCount} suspendidas`)
      await loadDunning()
      await loadDashboard()
    }
    setRunningDunning(false)
  }

  async function handleReactivateTenant(tenantId: string) {
    const res = await reactivateTenantAction(tenantId)
    if (!res.success) {
      showToast('Error al reactivar: ' + res.error)
    } else {
      showToast('Empresa reactivada')
      await loadDunning()
      await loadDashboard()
    }
  }

  async function openTenantManager(
    tenant: TenantWithMetrics,
    tab: 'events' | 'payments' | 'users' | 'features' | 'invoices' = 'events'
  ) {
    setSelectedTenant(tenant)
    setActiveTab(tab)
    await loadTenantDetails(tenant.id)
  }

  function applyPlanPreset(planId: string, setEvents: (n: number) => void, setUsers: (n: number) => void, setComm: (n: number) => void) {
    const p = PLANS.find((x) => x.id === planId)
    if (!p) return
    setEvents(p.maxEvents)
    setUsers(p.maxUsers)
    setComm(p.commission)
  }

  async function handleCreateTenant(e: React.FormEvent) {
    e.preventDefault()
    setCreating(true)
    setError(null)

    const res = await createTenantAction({
      name: newName,
      slug: newSlug,
      plan: newPlan,
      max_events: newMaxEvents,
      max_users: newMaxUsers,
      commission_percent: newCommission,
      adminEmail: newAdminEmail,
      adminPassword: newAdminPassword,
      adminName: newAdminName,
    })

    if (!res.success) {
      setError(res.error || 'Error al crear empresa')
    } else {
      if ((res as any).warning) showToast((res as any).warning)
      else showToast('Empresa creada exitosamente')
      setShowCreate(false)
      setNewName('')
      setNewSlug('')
      setNewPlan('pro')
      setNewMaxEvents(10)
      setNewMaxUsers(10)
      setNewCommission(5)
      setNewAdminEmail('')
      setNewAdminPassword('')
      setNewAdminName('')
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
    setEditPlan(tenant.plan || 'pro')
    setEditStatus(tenant.subscription_status || 'active')
    setEditMaxEvents(tenant.max_events ?? 10)
    setEditMaxUsers(tenant.max_users ?? 10)
    setEditCommission(tenant.commission_percent ?? 5)
    setEditColor(tenant.primary_color || '#9333ea')
    setEditDomain(tenant.custom_domain || '')
    setEditSupportEmail(tenant.support_email || '')
    setEditSupportPhone(tenant.support_phone || '')
  }

  async function handleUpdateTenant(e: React.FormEvent) {
    e.preventDefault()
    if (!editingTenant) return
    setSaving(true)
    const res = await updateTenantAction(editingTenant.id, {
      name: editName,
      slug: editSlug,
      plan: editPlan,
      subscription_status: editStatus,
      max_events: editMaxEvents,
      max_users: editMaxUsers,
      commission_percent: editCommission,
      primary_color: editColor,
      custom_domain: editDomain,
      support_email: editSupportEmail,
      support_phone: editSupportPhone,
    })
    if (!res.success) {
      showToast('Error: ' + res.error)
    } else {
      showToast('Configuración de empresa actualizada')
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

  function resetPmForm() {
    setEditingPmId(null)
    setPmName('')
    setPmType('nequi')
    setPmAccount('')
    setPmHolder('')
    setPmInstructions('')
    setPmImageUrl('')
    setPmEnv('sandbox')
    setPmPublicKey('')
    setPmPrivateKey('')
    setPmIntegritySecret('')
    setPmEventsSecret('')
    setPmAccessToken('')
    setPmWebhookSecret('')
    setPmWebhookUrl('')
  }

  function startEditPaymentMethod(pm: any) {
    const cfg = pm.verification_config || {}
    setEditingPmId(pm.id)
    setPmName(pm.name || '')
    setPmType(cfg.type || pm.type || 'other')
    setPmImageUrl(cfg.image_url || '')
    setPmAccount(cfg.account_number || '')
    setPmHolder(cfg.account_owner || '')
    setPmInstructions(cfg.instructions || '')
    setPmEnv(cfg.env === 'production' ? 'production' : 'sandbox')
    setPmPublicKey(cfg.publicKey || '')
    setPmPrivateKey(cfg.privateKey || '')
    setPmIntegritySecret(cfg.integritySecret || '')
    setPmEventsSecret(cfg.eventsSecret || '')
    setPmAccessToken(cfg.accessToken || '')
    setPmWebhookSecret(cfg.webhookSecret || '')
    setPmWebhookUrl(cfg.webhookUrl || '')
  }

  async function handleAddPaymentMethod(e: React.FormEvent) {
    e.preventDefault()
    if (!selectedTenant) return
    setSavingPm(true)

    const existingPm = editingPmId
      ? (tenantPaymentMethods as any[]).find((p) => p.id === editingPmId)
      : null
    const existingEnabled = existingPm
      ? (typeof existingPm.enabled === 'boolean' ? existingPm.enabled : Boolean(existingPm.is_active))
      : true

    const verificationConfig: Record<string, any> = pmType === 'wompi'
      ? {
          env: pmEnv,
          publicKey: pmPublicKey.trim(),
          privateKey: pmPrivateKey.trim(),
          integritySecret: pmIntegritySecret.trim(),
          eventsSecret: pmEventsSecret.trim(),
          ...(pmImageUrl.trim() ? { image_url: pmImageUrl.trim() } : {}),
        }
      : pmType === 'mercadopago'
      ? {
          env: pmEnv,
          accessToken: pmAccessToken.trim(),
          publicKey: pmPublicKey.trim(),
          webhookSecret: pmWebhookSecret.trim(),
          webhookUrl: pmWebhookUrl.trim(),
          ...(pmImageUrl.trim() ? { image_url: pmImageUrl.trim() } : {}),
        }
      : {
          ...(pmImageUrl.trim() ? { image_url: pmImageUrl.trim() } : {}),
        }

    const res = await saveTenantPaymentMethodAction(selectedTenant.id, {
      id: editingPmId || undefined,
      name: pmName,
      type: pmType,
      account_number: pmAccount,
      account_holder: pmHolder,
      instructions: pmInstructions,
      is_active: existingEnabled,
      verification_config: verificationConfig,
    })
    if (!res.success) {
      showToast('Error: ' + res.error)
    } else {
      showToast(editingPmId ? 'Medio de pago actualizado' : 'Medio de pago agregado a ' + selectedTenant.name)
      resetPmForm()
      await loadTenantDetails(selectedTenant.id)
    }
    setSavingPm(false)
  }

  async function handleTogglePaymentMethod(pm: any) {
    if (!selectedTenant) return
    const cfg = pm.verification_config || {}
    const currentEnabled = typeof pm.enabled === 'boolean' ? pm.enabled : Boolean(pm.is_active)
    const res = await saveTenantPaymentMethodAction(selectedTenant.id, {
      id: pm.id,
      name: pm.name,
      type: cfg.type || pm.type || 'other',
      account_number: cfg.account_number || pm.account_number || undefined,
      account_holder: cfg.account_owner || pm.account_holder || undefined,
      instructions: cfg.instructions || pm.instructions || undefined,
      is_active: !currentEnabled,
      verification_config: cfg,
    })
    if (!res.success) {
      showToast('Error: ' + res.error)
    } else {
      showToast(currentEnabled ? 'Medio de pago desactivado' : 'Medio de pago activado')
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

  async function handleCreateInvoice(e: React.FormEvent) {
    e.preventDefault()
    if (!selectedTenant) return
    setSavingInv(true)
    const res = await createTenantInvoiceAction({
      tenantId: selectedTenant.id,
      amount: Number(invAmount),
      description: invDesc,
      dueDate: invDueDate || undefined,
    })
    if (!res.success) {
      showToast('Error: ' + res.error)
    } else {
      showToast('Factura creada exitosamente')
      setInvAmount('')
      setInvDesc('')
      setInvDueDate('')
      await loadTenantDetails(selectedTenant.id)
    }
    setSavingInv(false)
  }

  async function handleMarkInvoicePaid(invoiceId: string) {
    if (!selectedTenant) return
    const res = await markInvoicePaidAction(invoiceId)
    if (!res.success) {
      showToast('Error: ' + res.error)
    } else {
      showToast('Factura marcada como pagada')
      await loadTenantDetails(selectedTenant.id)
      await loadDashboard()
    }
  }

  async function handleDeleteInvoice(invoiceId: string) {
    if (!selectedTenant) return
    if (!confirm('¿Eliminar esta factura?')) return
    const res = await deleteInvoiceAction(invoiceId)
    if (!res.success) {
      showToast('Error: ' + res.error)
    } else {
      showToast('Factura eliminada')
      await loadTenantDetails(selectedTenant.id)
    }
  }

  async function handleToggleFeatureFlag(featureName: string, isEnabled: boolean) {
    if (!selectedTenant) return
    const res = await setFeatureFlagAction(selectedTenant.id, featureName, !isEnabled)
    if (!res.success) {
      showToast('Error: ' + res.error)
    } else {
      showToast(isEnabled ? 'Función desactivada' : 'Función activada')
      await loadTenantDetails(selectedTenant.id)
    }
  }

  async function handleImpersonate(tenant: TenantWithMetrics) {
    const res = await startImpersonationAction(tenant.id)
    if (res.success) {
      showToast(`Iniciando sesión como ${tenant.name}...`)
      window.location.href = `/admin/${tenant.slug}`
    } else {
      showToast('Error al suplantar identidad')
    }
  }

  const formatCOP = (val: number) =>
    new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      maximumFractionDigits: 0,
    }).format(val)

  function handleExportCSV() {
    const headers = ['ID', 'Nombre', 'Slug', 'Plan', 'Estado', 'Activo', 'Usuarios', 'Eventos', 'Ordenes', 'Ingresos', 'Comision']
    const rows = filteredTenants.map((t) => [
      t.id,
      `"${t.name.replace(/"/g, '""')}"`,
      t.slug,
      t.plan,
      t.subscription_status,
      t.is_active ? 'Si' : 'No',
      t.usersCount,
      t.eventsCount,
      t.ordersCount,
      t.revenue,
      t.platformCommission,
    ])
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `empresas-boleteria-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
    showToast('CSV exportado')
  }

  const filteredTenants = useMemo(() => {
    return tenants.filter((t) => {
      const matchSearch =
        t.name.toLowerCase().includes(search.toLowerCase()) ||
        t.slug.toLowerCase().includes(search.toLowerCase())
      const matchPlan = planFilter === 'all' || (t.plan || 'pro') === planFilter
      const matchStatus =
        statusFilter === 'all' ||
        (statusFilter === 'inactive' ? !t.is_active : (t.subscription_status || 'active') === statusFilter)
      return matchSearch && matchPlan && matchStatus
    })
  }, [tenants, search, planFilter, statusFilter])

  const planMeta = (planId: string) => PLANS.find((p) => p.id === planId) || PLANS[1]

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0b0d17] flex items-center justify-center text-white">
        <Loader2 className="w-8 h-8 animate-spin text-purple-500" />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#080a12] text-white flex flex-col lg:flex-row">
      {/* Left Sidebar */}
      <aside className="w-full lg:w-64 shrink-0 bg-[#0c0f1a] border-b lg:border-b-0 lg:border-r border-white/10 flex flex-col justify-between p-4">
        <div className="space-y-6">
          {/* Brand */}
          <div className="flex items-center gap-3 px-2 pt-1">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-purple-600 to-indigo-600 flex items-center justify-center shadow-lg shadow-purple-500/20">
              <Crown className="w-5 h-5 text-white" />
            </div>
            <div>
              <p className="font-black text-sm tracking-tight">Boletería.CO</p>
              <p className="text-[10px] font-bold text-purple-400 tracking-wider uppercase">
                Super Admin · Backoffice
              </p>
            </div>
          </div>

          {/* Nav */}
          <div className="space-y-1">
            <p className="px-3 text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-2">
              Administración
            </p>
            {[
              { id: 'dashboard', label: 'Dashboard Global', icon: Activity },
              { id: 'empresas', label: 'Empresas (Tenants)', icon: Building2, badge: tenants.length },
              { id: 'cobros', label: 'Cobros / Dunning', icon: AlertTriangle },
              { id: 'auditoria', label: 'Historial de Auditoría', icon: ShieldAlert },
              { id: 'anuncios', label: 'Anuncios del Sistema', icon: Mail },
              { id: 'tickets', label: 'Tickets & Soporte', icon: Layers },
            ].map((item) => {
              const Icon = item.icon
              const active = activeMenu === item.id
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveMenu(item.id as any)}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition-all ${
                    active
                      ? 'bg-purple-600/20 text-purple-300 border border-purple-500/30 shadow-sm'
                      : 'text-gray-400 hover:text-white hover:bg-white/[0.04] border border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    {item.label}
                  </span>
                  {item.badge !== undefined && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/10 text-gray-300">
                      {item.badge}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </div>

        {/* Sidebar Footer */}
        <div className="hidden lg:block pt-4 border-t border-white/10 space-y-2">
          <div className="flex items-center gap-2 px-2 text-[11px] text-gray-400">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>System Health: Good</span>
          </div>
          <div className="flex items-center justify-between px-2 text-[10px] text-gray-500">
            <span>v2.4.0</span>
            <Link href="/admin" className="hover:text-white flex items-center gap-1">
              <ArrowLeft className="w-3 h-3" /> Panel Admin
            </Link>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-16 border-b border-white/10 bg-[#0b0e18]/80 backdrop-blur-md px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="hidden md:flex items-center gap-2 text-xs text-gray-400">
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            <span>Server Status: <strong className="text-emerald-400">Operational (99.98%)</strong></span>
            <span className="text-gray-600">·</span>
            <span>LATAM Region</span>
          </div>

          <div className="flex items-center gap-3 flex-1 md:flex-initial justify-end">
            <div className="relative w-full max-w-xs hidden sm:block">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Buscar empresa, ID, slug..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value)
                  if (activeMenu !== 'empresas') setActiveMenu('empresas')
                }}
                className="input text-xs pl-8 py-1.5 w-full bg-white/5 border-white/10"
              />
            </div>

            <Link
              href="/admin/usuarios"
              className="btn-outline text-xs py-1.5 px-3 flex items-center gap-1.5 whitespace-nowrap"
            >
              <Users className="w-3.5 h-3.5" /> Usuarios
            </Link>

            <div className="flex items-center gap-2 pl-2 border-l border-white/10">
              <div className="w-7 h-7 rounded-full bg-purple-600/30 border border-purple-500/40 flex items-center justify-center text-xs font-bold text-purple-300">
                SA
              </div>
              <div className="hidden sm:block leading-tight">
                <p className="text-xs font-bold">Operator</p>
                <p className="text-[10px] text-gray-400">Super Admin</p>
              </div>
            </div>
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto space-y-6">
          {/* Page Title & Quick Actions */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-black tracking-tight">
                {activeMenu === 'dashboard' && 'Dashboard Global'}
                {activeMenu === 'empresas' && 'Gestión de Empresas (Tenants)'}
                {activeMenu === 'cobros' && 'Cobros y Dunning'}
                {activeMenu === 'auditoria' && 'Historial de Auditoría'}
                {activeMenu === 'anuncios' && 'Anuncios del Sistema'}
                {activeMenu === 'tickets' && 'Tickets & Soporte'}
              </h1>
              <p className="text-xs text-gray-400 mt-0.5">
                Monitoreo, control de consumo, facturación y soporte por empresa cliente.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  setActiveMenu('empresas')
                  setShowCreate(true)
                }}
                className="btn-primary text-xs py-2 px-4 flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" /> Registrar Empresa
              </button>
              <button
                onClick={handleExportCSV}
                className="btn-outline text-xs py-2 px-3 flex items-center gap-1.5"
              >
                Exportar CSV
              </button>
            </div>
          </div>

        {/* KPIs Globales */}
        {activeMenu === 'dashboard' && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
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
          <div className="glass-card p-5 space-y-1">
            <div className="flex items-center justify-between text-xs text-gray-400">
              <span>Comisión Plataforma</span>
              <Percent className="w-4 h-4 text-pink-400" />
            </div>
            <p className="text-2xl font-black text-pink-400">{formatCOP(stats.totalCommission)}</p>
          </div>
        </div>
        )}

        {/* Planes */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {PLANS.map((plan) => {
            const count = tenants.filter((t) => (t.plan || 'pro') === plan.id).length
            return (
              <div key={plan.id} className={`glass-card p-5 border ${plan.bg}`}>
                <div className="flex items-center justify-between">
                  <span className={`text-xs font-black uppercase tracking-wider ${plan.color}`}>
                    Plan {plan.name}
                  </span>
                  <span className="text-xs text-gray-400">{count} empresas</span>
                </div>
                <p className="text-2xl font-black mt-1">
                  {plan.price}
                  <span className="text-xs font-normal text-gray-400"> /mes</span>
                </p>
                <ul className="mt-3 space-y-1 text-xs text-gray-300">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" /> {f}
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}
        </div>

        {/* Cobros / Dunning */}
        {activeMenu === 'cobros' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 glass-card p-5">
              <div>
                <h2 className="text-lg font-bold flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5 text-amber-400" /> Cobros Vencidos y Suspensión Automática
                </h2>
                <p className="text-xs text-gray-400">
                  Revisa facturas vencidas, aplica período de gracia (7 días) y suspende empresas morosas automáticamente.
                </p>
              </div>
              <button
                onClick={handleRunDunning}
                disabled={runningDunning}
                className="btn-primary text-xs py-2.5 px-5 flex items-center gap-2"
              >
                {runningDunning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Activity className="w-4 h-4" />}
                Ejecutar Revisión de Cobros
              </button>
            </div>

            {dunningLoading ? (
              <div className="py-12 flex justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-purple-400" />
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Empresas en riesgo / suspendidas */}
                <div className="glass-card p-5 space-y-4">
                  <h3 className="font-bold text-sm text-gray-200">
                    Empresas en Mora o Suspendidas ({dunningTenants.length})
                  </h3>
                  {dunningTenants.length === 0 ? (
                    <p className="text-xs text-gray-400 py-6 text-center">
                      No hay empresas en período de gracia ni suspendidas.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {dunningTenants.map((t) => (
                        <div key={t.id} className="p-3 rounded-xl bg-white/[0.03] border border-white/10 flex items-center justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-sm">{t.name}</span>
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                t.dunning_status === 'suspended'
                                  ? 'bg-red-500/20 text-red-400'
                                  : 'bg-amber-500/20 text-amber-400'
                              }`}>
                                {t.dunning_status === 'suspended' ? 'Suspendida' : 'En Gracia'}
                              </span>
                            </div>
                            {t.grace_period_until && (
                              <p className="text-[11px] text-gray-400">
                                Gracia hasta: {new Date(t.grace_period_until).toLocaleDateString()}
                              </p>
                            )}
                            {t.suspended_reason && (
                              <p className="text-[11px] text-red-300">{t.suspended_reason}</p>
                            )}
                          </div>
                          <button
                            onClick={() => handleReactivateTenant(t.id)}
                            className="px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/20"
                          >
                            Reactivar
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Facturas pendientes / vencidas */}
                <div className="glass-card p-5 space-y-4">
                  <h3 className="font-bold text-sm text-gray-200">
                    Facturas Pendientes / Vencidas ({dunningInvoices.length})
                  </h3>
                  {dunningInvoices.length === 0 ? (
                    <p className="text-xs text-gray-400 py-6 text-center">
                      No hay facturas pendientes ni vencidas.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {dunningInvoices.map((inv) => (
                        <div key={inv.id} className="p-3 rounded-xl bg-white/[0.03] border border-white/10 flex items-center justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-sm">{inv.tenant?.name || 'Empresa'}</span>
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                inv.status === 'overdue'
                                  ? 'bg-red-500/20 text-red-400'
                                  : 'bg-amber-500/20 text-amber-400'
                              }`}>
                                {inv.status}
                              </span>
                            </div>
                            <p className="text-xs text-gray-300">{inv.description}</p>
                            <p className="text-[11px] text-gray-400">
                              Monto: {formatCOP(inv.amount)} · Vence: {inv.due_date ? new Date(inv.due_date).toLocaleDateString() : '—'}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Logs recientes de dunning */}
            <div className="glass-card p-5 space-y-3">
              <h3 className="font-bold text-sm text-gray-200">Historial de Cobros ({dunningLogs.length})</h3>
              {dunningLogs.length === 0 ? (
                <p className="text-xs text-gray-400 py-4 text-center">Sin eventos de cobro registrados.</p>
              ) : (
                <div className="space-y-2 max-h-72 overflow-y-auto">
                  {dunningLogs.map((log) => (
                    <div key={log.id} className="text-xs p-2.5 rounded-lg bg-white/[0.02] border border-white/5 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-500/20 text-purple-300">
                          {log.action}
                        </span>
                        <span className="font-semibold text-white">{log.tenant?.name || log.tenant_id}</span>
                        <span className="text-gray-400">{log.details}</span>
                      </div>
                      <span className="text-[10px] text-gray-500">{new Date(log.created_at).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Auditoría */}
        {activeMenu === 'auditoria' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="text"
                placeholder="Filtrar por acción..."
                value={auditFilter.action}
                onChange={(e) => setAuditFilter((f) => ({ ...f, action: e.target.value }))}
                className="input text-xs py-2 w-48"
              />
              <select
                value={auditFilter.tenant_id}
                onChange={(e) => setAuditFilter((f) => ({ ...f, tenant_id: e.target.value }))}
                className="input text-xs py-2"
              >
                <option value="">Todos los tenants</option>
                {tenants.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
              <button
                onClick={loadAuditLogs}
                className="btn-primary text-xs py-2 px-4"
              >
                Buscar
              </button>
              <span className="text-xs text-gray-400 ml-auto">
                {auditCount} registros
              </span>
            </div>

            {auditLoading ? (
              <div className="py-12 flex justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-purple-400" />
              </div>
            ) : auditLogs.length === 0 ? (
              <div className="glass-card p-8 text-center">
                <ShieldAlert className="w-8 h-8 mx-auto mb-4 text-purple-400" />
                <p className="text-gray-400">No hay registros de auditoría.</p>
              </div>
            ) : (
              <div className="glass-card overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-white/10 text-xs text-gray-400">
                        <th className="text-left p-3">Fecha</th>
                        <th className="text-left p-3">Acción</th>
                        <th className="text-left p-3">Tabla</th>
                        <th className="text-left p-3">Registro</th>
                        <th className="text-left p-3">Usuario</th>
                        <th className="text-left p-3">Tenant</th>
                      </tr>
                    </thead>
                    <tbody>
                      {auditLogs.map((log) => (
                        <tr key={log.id} className="border-b border-white/5 hover:bg-white/[0.02]">
                          <td className="p-3 text-xs text-gray-400 whitespace-nowrap">
                            {new Date(log.created_at).toLocaleString()}
                          </td>
                          <td className="p-3">
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-500/20 text-purple-300">
                              {log.action}
                            </span>
                          </td>
                          <td className="p-3 text-xs text-gray-300">{log.table_name || '—'}</td>
                          <td className="p-3 text-xs text-gray-400 font-mono truncate max-w-[120px]">
                            {log.record_id || '—'}
                          </td>
                          <td className="p-3 text-xs text-gray-400 font-mono truncate max-w-[120px]">
                            {log.user_id || '—'}
                          </td>
                          <td className="p-3 text-xs text-gray-400 font-mono truncate max-w-[120px]">
                            {log.tenant_id || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {activeMenu === 'anuncios' && (
          <div className="space-y-6">
            <form onSubmit={handleCreateAnnouncement} className="glass-card p-5 space-y-4">
              <h3 className="font-bold text-base flex items-center gap-2">
                <Mail className="w-4 h-4 text-purple-400" /> Publicar Anuncio Global (In-App Banner)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs text-gray-400 block mb-1">Título del anuncio</label>
                  <input
                    type="text"
                    required
                    value={newAnnTitle}
                    onChange={(e) => setNewAnnTitle(e.target.value)}
                    className="input text-xs w-full"
                    placeholder="Ej. Mantenimiento programado"
                  />
                </div>
                <div>
                  <label className="text-xs text-gray-400 block mb-1">Tipo de banner</label>
                  <select
                    value={newAnnType}
                    onChange={(e) => setNewAnnType(e.target.value as any)}
                    className="input text-xs w-full"
                  >
                    <option value="info">Información (Azul)</option>
                    <option value="success">Éxito (Verde)</option>
                    <option value="warning">Advertencia (Amarillo)</option>
                    <option value="error">Crítico (Rojo)</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="text-xs text-gray-400 block mb-1">Mensaje</label>
                <textarea
                  required
                  rows={3}
                  value={newAnnMessage}
                  onChange={(e) => setNewAnnMessage(e.target.value)}
                  className="input text-xs w-full"
                  placeholder="Detalles del aviso que verán los usuarios en su panel..."
                />
              </div>
              <button
                type="submit"
                disabled={creatingAnn}
                className="btn-primary text-xs py-2.5 px-6 flex items-center gap-2"
              >
                {creatingAnn ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                Publicar Anuncio
              </button>
            </form>

            <div className="space-y-3">
              <h3 className="font-bold text-sm text-gray-300">Anuncios Activos / Historial</h3>
              {annLoading ? (
                <div className="py-12 flex justify-center">
                  <Loader2 className="w-6 h-6 animate-spin text-purple-400" />
                </div>
              ) : announcements.length === 0 ? (
                <div className="glass-card p-8 text-center text-gray-400 text-xs">
                  No hay anuncios publicados.
                </div>
              ) : (
                announcements.map((ann) => (
                  <div key={ann.id} className="glass-card p-4 flex items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          ann.type === 'error' ? 'bg-red-500/20 text-red-400' :
                          ann.type === 'warning' ? 'bg-amber-500/20 text-amber-400' :
                          ann.type === 'success' ? 'bg-emerald-500/20 text-emerald-400' :
                          'bg-blue-500/20 text-blue-300'
                        }`}>
                          {ann.type}
                        </span>
                        <span className="font-bold text-sm">{ann.title}</span>
                      </div>
                      <p className="text-xs text-gray-300">{ann.message}</p>
                      <p className="text-[10px] text-gray-500">Publicado: {new Date(ann.starts_at).toLocaleString()}</p>
                    </div>
                    <button
                      onClick={() => handleDeleteAnnouncement(ann.id)}
                      className="p-2 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 text-xs"
                      title="Eliminar anuncio"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {activeMenu === 'tickets' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <select
                  value={ticketStatusFilter}
                  onChange={(e) => { setTicketStatusFilter(e.target.value); loadTickets(); }}
                  className="input text-xs py-2"
                >
                  <option value="">Todos los estados</option>
                  <option value="open">Abiertos</option>
                  <option value="in_progress">En progreso</option>
                  <option value="resolved">Resueltos</option>
                  <option value="closed">Cerrados</option>
                </select>
                <button onClick={loadTickets} className="btn-outline text-xs py-2 px-3">
                  Actualizar
                </button>
              </div>
              <span className="text-xs text-gray-400">Total: {tickets.length} tickets</span>
            </div>

            {ticketsLoading ? (
              <div className="py-12 flex justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-purple-400" />
              </div>
            ) : tickets.length === 0 ? (
              <div className="glass-card p-8 text-center text-gray-400 text-xs">
                No hay tickets de soporte registrados.
              </div>
            ) : (
              <div className="space-y-3">
                {tickets.map((t) => (
                  <div key={t.id} className="glass-card p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm">{t.subject}</span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          t.status === 'open' ? 'bg-amber-500/20 text-amber-400' :
                          t.status === 'in_progress' ? 'bg-blue-500/20 text-blue-300' :
                          'bg-emerald-500/20 text-emerald-400'
                        }`}>
                          {t.status}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/5 text-gray-300">
                          Prioridad: {t.priority}
                        </span>
                      </div>
                      <p className="text-xs text-gray-400">Categoría: <span className="text-purple-300">{t.category}</span> · Creado: {new Date(t.created_at).toLocaleString()}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={t.status}
                        onChange={(e) => handleUpdateTicketStatus(t.id, e.target.value as any)}
                        className="input text-xs py-1 px-2"
                      >
                        <option value="open">Abierto</option>
                        <option value="in_progress">En progreso</option>
                        <option value="resolved">Resuelto</option>
                        <option value="closed">Cerrado</option>
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {error && (
          <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-xl text-sm text-red-300 flex items-center gap-3">
            <ShieldAlert className="w-5 h-5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {activeMenu === 'empresas' && (
          <>
          {/* Crear nueva empresa (onboarding completo) */}
          <div className="glass-card overflow-hidden">
          <button
            onClick={() => setShowCreate(!showCreate)}
            className="w-full p-5 flex items-center justify-between hover:bg-white/[0.02] transition-colors"
          >
            <span className="font-bold flex items-center gap-2">
              <Plus className="w-4 h-4 text-purple-400" /> Registrar Nueva Empresa (Tenant)
            </span>
            <span className="text-xs text-gray-400">{showCreate ? 'Cerrar' : 'Abrir'}</span>
          </button>

          {showCreate && (
            <form onSubmit={handleCreateTenant} className="p-5 border-t border-white/10 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-gray-400 block mb-1">Nombre de la Empresa *</label>
                  <input
                    type="text"
                    placeholder="Ej: Productora XYZ"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    required
                    className="input text-sm py-2.5 w-full"
                  />
                </div>
                <div>
                  <label className="text-xs text-gray-400 block mb-1">Slug único</label>
                  <input
                    type="text"
                    placeholder="Ej: productora-xyz"
                    value={newSlug}
                    onChange={(e) => setNewSlug(e.target.value)}
                    className="input text-sm py-2.5 w-full"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="text-xs text-gray-400 block mb-1">Plan</label>
                  <select
                    className="input text-sm py-2.5 w-full"
                    value={newPlan}
                    onChange={(e) => {
                      setNewPlan(e.target.value)
                      applyPlanPreset(e.target.value, setNewMaxEvents, setNewMaxUsers, setNewCommission)
                    }}
                  >
                    {PLANS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-gray-400 block mb-1">Máx. Eventos</label>
                  <input
                    type="number"
                    className="input text-sm py-2.5 w-full"
                    value={newMaxEvents}
                    onChange={(e) => setNewMaxEvents(Number(e.target.value))}
                    min={1}
                  />
                </div>
                <div>
                  <label className="text-xs text-gray-400 block mb-1">Máx. Usuarios</label>
                  <input
                    type="number"
                    className="input text-sm py-2.5 w-full"
                    value={newMaxUsers}
                    onChange={(e) => setNewMaxUsers(Number(e.target.value))}
                    min={1}
                  />
                </div>
                <div>
                  <label className="text-xs text-gray-400 block mb-1">Comisión (%)</label>
                  <input
                    type="number"
                    className="input text-sm py-2.5 w-full"
                    value={newCommission}
                    onChange={(e) => setNewCommission(Number(e.target.value))}
                    min={0}
                    max={100}
                    step="0.5"
                  />
                </div>
              </div>

              <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10 space-y-3">
                <p className="text-xs font-bold text-purple-300 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5" /> Usuario Administrador Inicial (opcional)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    placeholder="Nombre del admin"
                    value={newAdminName}
                    onChange={(e) => setNewAdminName(e.target.value)}
                    className="input text-xs py-2"
                  />
                  <input
                    type="email"
                    placeholder="Email del admin"
                    value={newAdminEmail}
                    onChange={(e) => setNewAdminEmail(e.target.value)}
                    className="input text-xs py-2"
                  />
                  <input
                    type="password"
                    placeholder="Contraseña (mín. 6)"
                    value={newAdminPassword}
                    onChange={(e) => setNewAdminPassword(e.target.value)}
                    className="input text-xs py-2"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={creating}
                className="btn-primary py-2.5 px-6 text-sm font-bold flex items-center justify-center gap-2"
              >
                {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                Crear Empresa
              </button>
            </form>
          )}
        </div>

        {/* Listado de Empresas con Métricas */}
        <div className="glass-card overflow-hidden">
          <div className="p-5 border-b border-white/10 flex flex-wrap items-center justify-between gap-4">
            <span className="font-bold">
              Empresas de la Plataforma ({filteredTenants.length})
            </span>
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:w-56">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Buscar por nombre o slug..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="input text-xs pl-9 py-2 w-full"
                />
              </div>
              <select
                className="input text-xs py-2"
                value={planFilter}
                onChange={(e) => setPlanFilter(e.target.value)}
              >
                <option value="all">Todos los planes</option>
                {PLANS.map((p) => (
                  <option key={p.id} value={p.id}>
                    Plan {p.name}
                  </option>
                ))}
              </select>
              <select
                className="input text-xs py-2"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">Todos los estados</option>
                <option value="active">Activa</option>
                <option value="trial">Prueba</option>
                <option value="past_due">Vencida</option>
                <option value="suspended">Suspendida</option>
                <option value="inactive">Deshabilitada</option>
              </select>
            </div>
          </div>

          <div className="divide-y divide-white/5">
            {filteredTenants.length === 0 ? (
              <p className="text-sm text-gray-400 text-center py-10">
                No hay empresas que coincidan con los filtros.
              </p>
            ) : (
              filteredTenants.map((tenant) => {
                const plan = planMeta(tenant.plan)
                const st = STATUS_LABELS[tenant.subscription_status] || STATUS_LABELS.active
                const eventsUsage = tenant.max_events > 0 ? Math.min(100, Math.round((tenant.eventsCount / tenant.max_events) * 100)) : 0
                const usersUsage = tenant.max_users > 0 ? Math.min(100, Math.round((tenant.usersCount / tenant.max_users) * 100)) : 0
                const tenantUsage = usageStats[tenant.id] || {}
                const ordersUsed = tenantUsage.ordenes || 0

                return (
                  <div
                    key={tenant.id}
                    className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-white/[0.02] transition-colors"
                  >
                    <div className="space-y-2 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-base">{tenant.name}</span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase border ${plan.bg} ${plan.color}`}>
                          {plan.name}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase border ${st.cls}`}>
                          {st.label}
                        </span>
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
                        Slug: <code className="text-purple-300 font-mono">{tenant.slug}</code> · Comisión:{' '}
                        <span className="text-pink-300 font-bold">{tenant.commission_percent}%</span>
                      </p>

                      <div className="flex flex-wrap items-center gap-4 text-xs text-gray-300">
                        <span className="flex items-center gap-1">
                          <Users className="w-3.5 h-3.5 text-blue-400" /> {tenant.usersCount}/{tenant.max_users} usuarios
                        </span>
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-amber-400" /> {tenant.eventsCount}/{tenant.max_events} eventos
                        </span>
                        <span className="flex items-center gap-1">
                          <DollarSign className="w-3.5 h-3.5 text-emerald-400" /> {tenant.ordersCount} ventas (
                          {formatCOP(tenant.revenue)})
                        </span>
                        <span className="flex items-center gap-1">
                          <TrendingUp className="w-3.5 h-3.5 text-pink-400" /> Comisión:{' '}
                          {formatCOP(tenant.platformCommission)}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 md:grid-cols-3 gap-3 max-w-md pt-1">
                        <div>
                          <div className="flex justify-between text-[10px] text-gray-400 mb-1">
                            <span>Eventos</span>
                            <span>{eventsUsage}%</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${eventsUsage >= 90 ? 'bg-red-500' : 'bg-amber-400'}`}
                              style={{ width: `${eventsUsage}%` }}
                            />
                          </div>
                          <p className="text-[10px] text-gray-500 mt-1">{tenant.eventsCount}/{tenant.max_events}</p>
                        </div>
                        <div>
                          <div className="flex justify-between text-[10px] text-gray-400 mb-1">
                            <span>Usuarios</span>
                            <span>{usersUsage}%</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${usersUsage >= 90 ? 'bg-red-500' : 'bg-blue-400'}`}
                              style={{ width: `${usersUsage}%` }}
                            />
                          </div>
                          <p className="text-[10px] text-gray-500 mt-1">{tenant.usersCount}/{tenant.max_users}</p>
                        </div>
                        <div>
                          <div className="flex justify-between text-[10px] text-gray-400 mb-1">
                            <span>Órdenes</span>
                            <span>{ordersUsed}</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                            <div className="h-full rounded-full bg-emerald-400" style={{ width: '100%' }} />
                          </div>
                          <p className="text-[10px] text-gray-500 mt-1">uso real este mes</p>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        onClick={() => handleImpersonate(tenant)}
                        className="px-3 py-1.5 rounded-xl text-xs font-bold bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 border border-blue-500/30 flex items-center gap-1.5"
                        title="Entrar como esta empresa"
                      >
                        🔑 Suplantar
                      </button>
                      <button
                        onClick={() => openTenantManager(tenant, 'payments')}
                        className="px-3 py-1.5 rounded-xl text-xs font-bold bg-purple-600/20 hover:bg-purple-600/30 text-purple-300 border border-purple-500/30 flex items-center gap-1.5"
                        title="Gestionar eventos, usuarios y medios de pago"
                      >
                        <CreditCard className="w-3.5 h-3.5" /> Medios de Pago
                      </button>
                      <button
                        onClick={() => openEdit(tenant)}
                        className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white/5 hover:bg-white/10 border border-white/10 flex items-center gap-1.5"
                      >
                        <Pencil className="w-3.5 h-3.5" /> Configurar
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
                )
              })
            )}
          </div>
        </div>
          </>
        )}

        {/* Panel de Administración de Empresa Seleccionada */}
        {selectedTenant && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 sm:p-6">
            <div className="glass-card w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden rounded-3xl border border-white/15">
              <div className="px-6 py-5 border-b border-white/10 flex items-center justify-between">
                <div>
                  <h2 className="text-2xl font-black flex items-center gap-2.5">
                    <Building2 className="w-6 h-6 text-purple-400" />
                    {selectedTenant.name}
                  </h2>
                  <p className="text-sm text-gray-400 mt-0.5">
                    Configuración exclusiva de Super Admin · Slug: <code className="text-purple-300">{selectedTenant.slug}</code>
                  </p>
                </div>
                <button
                  onClick={() => setSelectedTenant(null)}
                  className="p-2.5 rounded-xl hover:bg-white/10 text-gray-400 hover:text-white"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>

              {/* Tabs */}
              <div className="flex border-b border-white/10 px-5 gap-4 bg-white/[0.02] overflow-x-auto">
                <button
                  onClick={() => setActiveTab('events')}
                  className={`py-3 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    activeTab === 'events'
                      ? 'border-purple-500 text-purple-300'
                      : 'border-transparent text-gray-400 hover:text-white'
                  }`}
                >
                  <Calendar className="w-4 h-4" /> Eventos ({tenantEvents.length})
                </button>
                <button
                  onClick={() => setActiveTab('payments')}
                  className={`py-3 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    activeTab === 'payments'
                      ? 'border-purple-500 text-purple-300'
                      : 'border-transparent text-gray-400 hover:text-white'
                  }`}
                >
                  <CreditCard className="w-4 h-4" /> Medios de Pago ({tenantPaymentMethods.length})
                </button>
                <button
                  onClick={() => setActiveTab('users')}
                  className={`py-3 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    activeTab === 'users'
                      ? 'border-purple-500 text-purple-300'
                      : 'border-transparent text-gray-400 hover:text-white'
                  }`}
                >
                  <Users className="w-4 h-4" /> Usuarios ({tenantUsers.length})
                </button>
                <button
                  onClick={() => setActiveTab('features')}
                  className={`py-3 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    activeTab === 'features'
                      ? 'border-purple-500 text-purple-300'
                      : 'border-transparent text-gray-400 hover:text-white'
                  }`}
                >
                  <Settings className="w-4 h-4" /> Funciones ({tenantFeatureFlags.length})
                </button>
                <button
                  onClick={() => setActiveTab('invoices')}
                  className={`py-3 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    activeTab === 'invoices'
                      ? 'border-purple-500 text-purple-300'
                      : 'border-transparent text-gray-400 hover:text-white'
                  }`}
                >
                  <DollarSign className="w-4 h-4" /> Facturación ({tenantInvoices.length})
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
                  <div className="space-y-6">
                    <form
                      onSubmit={handleAddPaymentMethod}
                      className="p-6 rounded-2xl bg-white/[0.03] border border-white/10 space-y-5"
                    >
                      <div>
                        <h3 className="text-lg font-black text-white">
                          {editingPmId ? `Editar Medio de Pago` : `Agregar Medio de Pago para ${selectedTenant.name}`}
                        </h3>
                        <p className="text-sm text-gray-400 mt-0.5">
                          Elige el tipo de medio de pago: el formulario cambia automáticamente según si es transferencia manual, Wompi o Mercado Pago.
                        </p>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <label className="text-xs font-bold uppercase tracking-wider text-gray-300">
                            Nombre visible *
                          </label>
                          <input
                            className="input text-sm py-3 w-full"
                            placeholder="Ej: Nequi Principal / Wompi / Mercado Pago"
                            value={pmName}
                            onChange={(e) => setPmName(e.target.value)}
                            required
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-xs font-bold uppercase tracking-wider text-gray-300">
                            Tipo de medio *
                          </label>
                          <select
                            className="input text-sm py-3 w-full"
                            value={pmType}
                            onChange={(e) => setPmType(e.target.value)}
                          >
                            <option value="nequi">Nequi (Transferencia)</option>
                            <option value="daviplata">Daviplata (Transferencia)</option>
                            <option value="bancolombia">Bancolombia (Transferencia)</option>
                            <option value="wompi">Wompi (Pasarela automática)</option>
                            <option value="mercadopago">Mercado Pago (Pasarela automática)</option>
                            <option value="other">Otro (Transferencia / Efectivo)</option>
                          </select>
                        </div>
                        <div className="space-y-1.5 md:col-span-2">
                          <label className="text-xs font-bold uppercase tracking-wider text-gray-300">
                            Imagen del medio de pago (opcional)
                          </label>
                          {pmImageUrl ? (
                            <div className="flex items-center gap-3 p-3 rounded-xl border border-white/10 bg-black/30">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={pmImageUrl}
                                alt="Vista previa"
                                className="h-14 w-14 rounded-lg object-contain bg-white/5 p-1 border border-white/10"
                              />
                              <span className="text-xs text-gray-400 truncate flex-1">{pmImageUrl}</span>
                              <button
                                type="button"
                                onClick={() => setPmImageUrl('')}
                                className="px-3 py-1.5 rounded-lg bg-red-500/20 text-red-300 hover:bg-red-500/30 text-xs font-bold"
                              >
                                Quitar
                              </button>
                            </div>
                          ) : (
                            <div className="flex flex-wrap items-center gap-3">
                              <label className="cursor-pointer rounded-xl border border-purple-500/40 bg-purple-500/15 hover:bg-purple-500/25 px-4 py-3 text-xs font-bold text-purple-200 transition-colors shrink-0">
                                {uploadingPmImage ? 'Subiendo...' : '📁 Subir imagen'}
                                <input
                                  type="file"
                                  accept="image/*"
                                  disabled={uploadingPmImage}
                                  className="hidden"
                                  onChange={async (e) => {
                                    const file = e.target.files?.[0]
                                    if (!file) return
                                    setUploadingPmImage(true)
                                    const res = await uploadImageAction(file)
                                    setUploadingPmImage(false)
                                    if (res.success && res.url) {
                                      setPmImageUrl(res.url)
                                      showToast('Imagen subida correctamente')
                                    } else {
                                      showToast('Error al subir imagen: ' + (res.error || 'Desconocido'))
                                    }
                                  }}
                                />
                              </label>
                              <span className="text-xs text-gray-500">o</span>
                              <input
                                className="input text-sm py-3 flex-1 min-w-[200px]"
                                placeholder="Pega una URL de imagen (opcional)"
                                value={pmImageUrl}
                                onChange={(e) => setPmImageUrl(e.target.value)}
                              />
                            </div>
                          )}
                        </div>
                      </div>

                      {pmType === 'wompi' ? (
                        <div className="p-5 rounded-2xl border border-indigo-500/30 bg-indigo-950/20 space-y-4">
                          <h4 className="text-sm font-black text-indigo-300">💳 Credenciales de Wompi</h4>
                          <div className="rounded-xl border border-indigo-400/20 bg-black/30 p-3 text-xs">
                            <span className="text-indigo-200 font-bold block mb-1">URL de Eventos (pegar en Wompi → Programadores):</span>
                            <code className="text-emerald-300 break-all select-all">
                              {`${typeof window !== 'undefined' ? window.location.origin : 'https://vsproductions.vercel.app'}/api/payments/webhook?tenant=${selectedTenant.slug}`}
                            </code>
                          </div>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                              <label className="text-xs font-bold text-gray-300">Entorno</label>
                              <select
                                className="input text-sm py-3 w-full"
                                value={pmEnv}
                                onChange={(e) => setPmEnv(e.target.value as 'sandbox' | 'production')}
                              >
                                <option value="sandbox">Sandbox (Pruebas)</option>
                                <option value="production">Producción (Real)</option>
                              </select>
                            </div>
                            <div className="space-y-1.5">
                              <label className="text-xs font-bold text-gray-300">Public Key (pub_...)</label>
                              <input
                                className="input text-sm py-3 w-full font-mono"
                                placeholder="pub_test_... o pub_prod_..."
                                value={pmPublicKey}
                                onChange={(e) => setPmPublicKey(e.target.value)}
                              />
                            </div>
                            <div className="space-y-1.5">
                              <label className="text-xs font-bold text-gray-300">Private Key (prv_...)</label>
                              <input
                                className="input text-sm py-3 w-full font-mono"
                                placeholder="prv_test_... o prv_prod_..."
                                value={pmPrivateKey}
                                onChange={(e) => setPmPrivateKey(e.target.value)}
                              />
                            </div>
                            <div className="space-y-1.5">
                              <label className="text-xs font-bold text-gray-300">Integrity Secret</label>
                              <input
                                className="input text-sm py-3 w-full font-mono"
                                placeholder="test_integrity_... o prod_integrity_..."
                                value={pmIntegritySecret}
                                onChange={(e) => setPmIntegritySecret(e.target.value)}
                              />
                            </div>
                            <div className="space-y-1.5 md:col-span-2">
                              <label className="text-xs font-bold text-gray-300">Events Secret (Webhook)</label>
                              <input
                                className="input text-sm py-3 w-full font-mono"
                                placeholder="test_events_... o prod_events_..."
                                value={pmEventsSecret}
                                onChange={(e) => setPmEventsSecret(e.target.value)}
                              />
                            </div>
                          </div>
                        </div>
                      ) : pmType === 'mercadopago' ? (
                        <div className="p-5 rounded-2xl border border-emerald-500/30 bg-emerald-950/20 space-y-4">
                          <h4 className="text-sm font-black text-emerald-300">💚 Credenciales de Mercado Pago</h4>
                          <div className="rounded-xl border border-emerald-400/20 bg-black/30 p-3 text-xs">
                            <span className="text-emerald-200 font-bold block mb-1">URL de Webhook (pegar en Mercado Pago Developers):</span>
                            <code className="text-emerald-300 break-all select-all">
                              {`${typeof window !== 'undefined' ? window.location.origin : 'https://vsproductions.vercel.app'}/api/payments/mercadopago/webhook?tenant=${selectedTenant.slug}`}
                            </code>
                          </div>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                              <label className="text-xs font-bold text-gray-300">Entorno</label>
                              <select
                                className="input text-sm py-3 w-full"
                                value={pmEnv}
                                onChange={(e) => setPmEnv(e.target.value as 'sandbox' | 'production')}
                              >
                                <option value="sandbox">Sandbox (Pruebas)</option>
                                <option value="production">Producción (Real)</option>
                              </select>
                            </div>
                            <div className="space-y-1.5">
                              <label className="text-xs font-bold text-gray-300">Public Key</label>
                              <input
                                className="input text-sm py-3 w-full font-mono"
                                placeholder="TEST-... o APP_USR-..."
                                value={pmPublicKey}
                                onChange={(e) => setPmPublicKey(e.target.value)}
                              />
                            </div>
                            <div className="space-y-1.5 md:col-span-2">
                              <label className="text-xs font-bold text-gray-300">Access Token *</label>
                              <input
                                className="input text-sm py-3 w-full font-mono"
                                placeholder="TEST-... o APP_USR-..."
                                value={pmAccessToken}
                                onChange={(e) => setPmAccessToken(e.target.value)}
                                required
                              />
                            </div>
                            <div className="space-y-1.5">
                              <label className="text-xs font-bold text-gray-300">Webhook Secret</label>
                              <input
                                className="input text-sm py-3 w-full font-mono"
                                placeholder="whsec_..."
                                value={pmWebhookSecret}
                                onChange={(e) => setPmWebhookSecret(e.target.value)}
                              />
                            </div>
                            <div className="space-y-1.5">
                              <label className="text-xs font-bold text-gray-300">Webhook URL</label>
                              <input
                                className="input text-sm py-3 w-full font-mono"
                                placeholder="https://tudominio.com/api/payments/mercadopago/webhook"
                                value={pmWebhookUrl}
                                onChange={(e) => setPmWebhookUrl(e.target.value)}
                              />
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="space-y-1.5">
                            <label className="text-xs font-bold text-gray-300">Número de cuenta / teléfono</label>
                            <input
                              className="input text-sm py-3 w-full"
                              placeholder="Ej: 300 123 4567"
                              value={pmAccount}
                              onChange={(e) => setPmAccount(e.target.value)}
                            />
                          </div>
                          <div className="space-y-1.5">
                            <label className="text-xs font-bold text-gray-300">Titular de la cuenta</label>
                            <input
                              className="input text-sm py-3 w-full"
                              placeholder="Nombre completo o empresa"
                              value={pmHolder}
                              onChange={(e) => setPmHolder(e.target.value)}
                            />
                          </div>
                          <div className="space-y-1.5 md:col-span-2">
                            <label className="text-xs font-bold text-gray-300">Instrucciones para el comprador (opcional)</label>
                            <input
                              className="input text-sm py-3 w-full"
                              placeholder="Ej: Envía el comprobante después de transferir"
                              value={pmInstructions}
                              onChange={(e) => setPmInstructions(e.target.value)}
                            />
                          </div>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="submit"
                          disabled={savingPm}
                          className="btn-primary text-sm py-3 px-6 flex items-center gap-2 font-bold"
                        >
                          {editingPmId ? <Pencil className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                          {savingPm
                            ? 'Guardando...'
                            : editingPmId
                            ? 'Guardar Cambios'
                            : 'Agregar Medio de Pago'}
                        </button>
                        {editingPmId && (
                          <button
                            type="button"
                            onClick={resetPmForm}
                            className="px-5 py-3 rounded-xl text-sm font-bold bg-white/5 hover:bg-white/10 border border-white/10 text-gray-300"
                          >
                            Cancelar
                          </button>
                        )}
                      </div>
                    </form>

                    <div className="space-y-3">
                      {tenantPaymentMethods.length === 0 ? (
                        <p className="text-sm text-gray-400 text-center py-6">
                          No hay medios de pago configurados para esta empresa.
                        </p>
                      ) : (
                        tenantPaymentMethods.map((pm: any) => {
                          const cfg = pm.verification_config || {}
                          const type = cfg.type || pm.type || 'other'
                          const isEnabled = typeof pm.enabled === 'boolean' ? pm.enabled : Boolean(pm.is_active)
                          const isGateway = type === 'wompi' || type === 'mercadopago'
                          return (
                            <div
                              key={pm.id}
                              className="p-5 rounded-2xl bg-white/[0.03] border border-white/10 flex flex-wrap items-center justify-between gap-4"
                            >
                              <div>
                                <div className="flex items-center gap-2.5">
                                  {cfg.image_url ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img src={cfg.image_url} alt={pm.name} className="h-7 w-7 rounded object-contain bg-white/5 p-0.5" />
                                  ) : (
                                    <span className="text-lg">{pm.icon || (isGateway ? '💳' : '🏦')}</span>
                                  )}
                                  <span className="font-bold text-base text-white">{pm.name}</span>
                                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold uppercase bg-purple-500/20 text-purple-300">
                                    {type}
                                  </span>
                                  <span
                                    className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                                      isEnabled
                                        ? 'bg-emerald-500/10 text-emerald-400'
                                        : 'bg-red-500/10 text-red-400'
                                    }`}
                                  >
                                    {isEnabled ? 'Activo' : 'Inactivo'}
                                  </span>
                                </div>
                                <p className="text-sm text-gray-400 mt-1.5">
                                  {isGateway
                                    ? `Entorno: ${cfg.env || 'sandbox'} · Public Key: ${cfg.publicKey ? cfg.publicKey.slice(0, 14) + '...' : 'No configurada'}`
                                    : `Cuenta: ${cfg.account_number || '—'} · Titular: ${cfg.account_owner || '—'}`}
                                </p>
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => startEditPaymentMethod(pm)}
                                  className="px-3.5 py-2 rounded-xl text-xs font-bold bg-purple-500/15 hover:bg-purple-500/25 text-purple-200 border border-purple-500/30 flex items-center gap-1.5"
                                >
                                  <Pencil className="w-3.5 h-3.5" /> Editar
                                </button>
                                <button
                                  onClick={() => handleTogglePaymentMethod(pm)}
                                  className="px-4 py-2 rounded-xl text-xs font-bold bg-white/5 hover:bg-white/10 border border-white/10"
                                >
                                  {isEnabled ? 'Desactivar' : 'Activar'}
                                </button>
                                <button
                                  onClick={() => handleDeletePaymentMethod(pm.id)}
                                  className="px-3 py-2 rounded-xl text-xs font-bold bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          )
                        })
                      )}
                    </div>
                  </div>
                ) : activeTab === 'invoices' ? (
                  <div className="space-y-5">
                    <form
                      onSubmit={handleCreateInvoice}
                      className="p-4 rounded-xl bg-white/[0.03] border border-white/10 space-y-3"
                    >
                      <h3 className="text-sm font-bold">Crear Factura Manual</h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input
                          className="input text-xs"
                          type="number"
                          placeholder="Monto (COP)"
                          value={invAmount}
                          onChange={(e) => setInvAmount(e.target.value)}
                          required
                        />
                        <input
                          className="input text-xs"
                          type="date"
                          value={invDueDate}
                          onChange={(e) => setInvDueDate(e.target.value)}
                        />
                      </div>
                      <input
                        className="input text-xs w-full"
                        placeholder="Descripción de la factura"
                        value={invDesc}
                        onChange={(e) => setInvDesc(e.target.value)}
                        required
                      />
                      <button
                        type="submit"
                        disabled={savingInv}
                        className="btn-primary text-xs py-2 px-4 flex items-center gap-1.5"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        {savingInv ? 'Creando...' : 'Crear Factura'}
                      </button>
                    </form>

                    <div className="space-y-2">
                      {tenantInvoices.length === 0 ? (
                        <p className="text-sm text-gray-400 text-center py-6">
                          No hay facturas registradas.
                        </p>
                      ) : (
                        tenantInvoices.map((inv) => (
                          <div
                            key={inv.id}
                            className="p-4 rounded-xl bg-white/[0.03] border border-white/10 flex flex-wrap items-center justify-between gap-3"
                          >
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-sm">{formatCOP(inv.amount)}</span>
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                  inv.status === 'paid' ? 'bg-emerald-500/10 text-emerald-400' : 'bg-amber-500/10 text-amber-400'
                                }`}>
                                  {inv.status}
                                </span>
                              </div>
                              <p className="text-xs text-gray-400 mt-1">{inv.description}</p>
                              <p className="text-[10px] text-gray-500">Vence: {inv.due_date ? new Date(inv.due_date).toLocaleDateString() : '—'}</p>
                            </div>
                            <div className="flex items-center gap-2">
                              {inv.status === 'pending' && (
                                <button
                                  onClick={() => handleMarkInvoicePaid(inv.id)}
                                  className="px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/20"
                                >
                                  Pagar
                                </button>
                              )}
                              <button
                                onClick={() => handleDeleteInvoice(inv.id)}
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
                ) : activeTab === 'features' ? (
                  <div className="space-y-3">
                    {tenantFeatureFlags.length === 0 ? (
                      <p className="text-sm text-gray-400 text-center py-8">
                        No hay funciones configuradas para esta empresa.
                      </p>
                    ) : (
                      tenantFeatureFlags.map((ff) => (
                        <div
                          key={ff.id}
                          className="p-4 rounded-xl bg-white/[0.03] border border-white/10 flex items-center justify-between"
                        >
                          <div>
                            <p className="font-bold text-sm">{ff.feature_name}</p>
                            <p className="text-xs text-gray-400">
                              {ff.is_enabled ? 'Activada' : 'Desactivada'}
                            </p>
                          </div>
                          <button
                            onClick={() => handleToggleFeatureFlag(ff.feature_name, ff.is_enabled)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                              ff.is_enabled
                                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                                : 'bg-gray-500/10 text-gray-400 border-gray-500/20'
                            }`}
                          >
                            {ff.is_enabled ? 'Desactivar' : 'Activar'}
                          </button>
                        </div>
                      ))
                    )}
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

        {/* Modal Configurar Empresa (completo) */}
        {editingTenant && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
            <div className="glass-card p-6 w-full max-w-2xl max-h-[90vh] overflow-y-auto space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold">Configurar Empresa: {editingTenant.name}</h2>
                <button
                  onClick={() => setEditingTenant(null)}
                  className="p-1.5 rounded-lg hover:bg-white/10 text-gray-400"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleUpdateTenant} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                </div>

                <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10 space-y-3">
                  <p className="text-xs font-bold text-purple-300 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5" /> Plan y Suscripción
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs text-gray-400 block mb-1">Plan</label>
                      <select
                        className="input text-sm w-full"
                        value={editPlan}
                        onChange={(e) => {
                          setEditPlan(e.target.value)
                          applyPlanPreset(e.target.value, setEditMaxEvents, setEditMaxUsers, setEditCommission)
                        }}
                      >
                        {PLANS.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-xs text-gray-400 block mb-1">Estado suscripción</label>
                      <select
                        className="input text-sm w-full"
                        value={editStatus}
                        onChange={(e) => setEditStatus(e.target.value)}
                      >
                        <option value="active">Activa</option>
                        <option value="trial">Prueba</option>
                        <option value="past_due">Vencida</option>
                        <option value="suspended">Suspendida</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="text-xs text-gray-400 block mb-1">Máx. Eventos</label>
                      <input
                        type="number"
                        className="input text-sm w-full"
                        value={editMaxEvents}
                        onChange={(e) => setEditMaxEvents(Number(e.target.value))}
                        min={1}
                      />
                    </div>
                    <div>
                      <label className="text-xs text-gray-400 block mb-1">Máx. Usuarios</label>
                      <input
                        type="number"
                        className="input text-sm w-full"
                        value={editMaxUsers}
                        onChange={(e) => setEditMaxUsers(Number(e.target.value))}
                        min={1}
                      />
                    </div>
                    <div>
                      <label className="text-xs text-gray-400 block mb-1">Comisión (%)</label>
                      <input
                        type="number"
                        className="input text-sm w-full"
                        value={editCommission}
                        onChange={(e) => setEditCommission(Number(e.target.value))}
                        min={0}
                        max={100}
                        step="0.5"
                      />
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10 space-y-3">
                  <p className="text-xs font-bold text-purple-300 flex items-center gap-1.5">
                    <Palette className="w-3.5 h-3.5" /> Branding y Soporte
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs text-gray-400 block mb-1">Color primario</label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={editColor}
                          onChange={(e) => setEditColor(e.target.value)}
                          className="h-9 w-12 rounded cursor-pointer bg-transparent"
                        />
                        <input
                          className="input text-xs flex-1"
                          value={editColor}
                          onChange={(e) => setEditColor(e.target.value)}
                        />
                      </div>
                    </div>
                    <div>
                      <label className="text-xs text-gray-400 block mb-1 flex items-center gap-1">
                        <Globe className="w-3 h-3" /> Dominio personalizado
                      </label>
                      <input
                        className="input text-xs w-full"
                        placeholder="eventos.miempresa.com"
                        value={editDomain}
                        onChange={(e) => setEditDomain(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="text-xs text-gray-400 block mb-1 flex items-center gap-1">
                        <Mail className="w-3 h-3" /> Email de soporte
                      </label>
                      <input
                        className="input text-xs w-full"
                        placeholder="soporte@miempresa.com"
                        value={editSupportEmail}
                        onChange={(e) => setEditSupportEmail(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="text-xs text-gray-400 block mb-1 flex items-center gap-1">
                        <Phone className="w-3 h-3" /> Teléfono de soporte
                      </label>
                      <input
                        className="input text-xs w-full"
                        placeholder="+57 300 000 0000"
                        value={editSupportPhone}
                        onChange={(e) => setEditSupportPhone(e.target.value)}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex gap-2 pt-1">
                  <button type="submit" disabled={saving} className="btn-primary text-sm flex-1">
                    {saving ? 'Guardando...' : 'Guardar Configuración'}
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
        </main>
      </div>
    </div>
  )
}
