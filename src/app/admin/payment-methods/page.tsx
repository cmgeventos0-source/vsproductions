'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import {
  getMercadoPagoConfigAction,
  saveMercadoPagoConfigAction,
  getAppConfig,
  saveAppConfig,
} from '@/app/actions';

type WompiConfig = {
  publicKey: string;
  privateKey: string;
  integritySecret: string;
  eventSecret: string;
  environment: 'sandbox' | 'production';
  webhookUrl: string;
};

type MercadoPagoConfig = {
  accessToken: string;
  publicKey?: string;
  env: 'sandbox' | 'production';
  webhookSecret: string;
  webhookUrl?: string;
};

type PaymentMethod = {
  id: string;
  name: string;
  icon: string;
  enabled: boolean;
  requires_verification: boolean;
  verification_config: Record<string, any>;
  display_order: number;
  created_at?: string;
  updated_at?: string;
};

type Preset = {
  id: string;
  name: string;
  icon: string;
  hint: string;
  accountLabel: string;
  accountPlaceholder: string;
  typePlaceholder: string;
  requires_verification: boolean;
  description: string;
};

const PRESETS: Preset[] = [
  {
    id: 'mercadopago',
    name: 'Mercado Pago',
    icon: 'wallet',
    hint: 'Gateway online · redirect a checkout (MP_ACCESS_TOKEN / MP_ENV por entorno)',
    accountLabel: 'Moneda / Referencia',
    accountPlaceholder: 'COP',
    typePlaceholder: 'Checkout online',
    requires_verification: false,
    description:
      'Redirige al checkout de Mercado Pago (preferencias). Las credenciales van en MP_ACCESS_TOKEN, MP_ENV y MP_WEBHOOK_SECRET del entorno — nunca aquí.',
  },
  {
    id: 'wompi',
    name: 'Wompi (Colombia)',
    icon: 'credit-card',
    hint: 'Gateway online · Web Checkout (WOMPI_PUBLIC_KEY por entorno)',
    accountLabel: 'Moneda',
    accountPlaceholder: 'COP',
    typePlaceholder: 'Web Checkout',
    requires_verification: false,
    description:
      'Redirige al Web Checkout de Wompi. Las credenciales van en WOMPI_PUBLIC_KEY / WOMPI_PRIVATE_KEY / WOMPI_INTEGRITY_SECRET del entorno — nunca aquí.',
  },
  {
    id: 'nequi',
    name: 'Nequi',
    icon: 'smartphone',
    hint: 'Transferencia manual · verificación con comprobante',
    accountLabel: 'Número Nequi',
    accountPlaceholder: '310 987 6543',
    typePlaceholder: 'Nequi',
    requires_verification: true,
    description: 'El cliente transfiere a tu Nequi y sube el comprobante para verificación manual.',
  },
  {
    id: 'bancolombia',
    name: 'Bancolombia',
    icon: 'banknote',
    hint: 'Transferencia manual · verificación con comprobante',
    accountLabel: 'Número de cuenta',
    accountPlaceholder: '123-456789-01',
    typePlaceholder: 'Ahorros / Corriente',
    requires_verification: true,
    description: 'Transferencia bancaria manual con verificación de comprobante.',
  },
  {
    id: 'davivienda',
    name: 'Daviplata',
    icon: 'smartphone',
    hint: 'Transferencia manual · verificación con comprobante',
    accountLabel: 'Número Daviplata',
    accountPlaceholder: '320 123 4567',
    typePlaceholder: 'Daviplata',
    requires_verification: true,
    description: 'Transferencia manual con verificación de comprobante.',
  },
  {
    id: 'transferencia',
    name: 'Transferencia bancaria',
    icon: 'banknote',
    hint: 'PSE / transferencia manual',
    accountLabel: 'Número de cuenta',
    accountPlaceholder: '123456789',
    typePlaceholder: 'Banco / tipo de cuenta',
    requires_verification: true,
    description: 'Transferencia manual con verificación de comprobante.',
  },
];

const ICON_LABELS: Record<string, string> = {
  wallet: '💚 Wallet',
  'credit-card': '💳 Tarjeta',
  smartphone: '📱 Smartphone',
  banknote: '🏦 Banco',
  otro: '⚙️ Otro',
};

export default function AdminPaymentMethodsPage() {
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<PaymentMethod | null>(null);
  const [form, setForm] = useState({
    id: '',
    name: '',
    icon: 'wallet',
    enabled: true,
    requires_verification: false,
    account_number: '',
    account_type: '',
    account_owner: '',
    instructions: '',
  });
  const [saving, setSaving] = useState(false);
  const [mpConfig, setMpConfig] = useState<MercadoPagoConfig | null>(null);
  const [mpLoading, setMpLoading] = useState(false);
  const [showMpConfig, setShowMpConfig] = useState(false);
  const [mpSaving, setMpSaving] = useState(false);
  const [mpError, setMpError] = useState<string | null>(null);

  const [wompiConfig, setWompiConfig] = useState<WompiConfig>({
    publicKey: '',
    privateKey: '',
    integritySecret: '',
    eventSecret: '',
    environment: 'sandbox',
    webhookUrl: '',
  });
  const [wompiLoaded, setWompiLoaded] = useState(false);
  const [showWompiConfig, setShowWompiConfig] = useState(false);
  const [wompiSaving, setWompiSaving] = useState(false);
  const [wompiError, setWompiError] = useState<string | null>(null);

  async function loadWompiConfig() {
    setWompiError(null);
    try {
      const data = await getAppConfig('wompi_config');
      if (data) {
        setWompiConfig({
          publicKey: data.publicKey ?? '',
          privateKey: data.privateKey ?? '',
          integritySecret: data.integritySecret ?? '',
          eventSecret: data.eventSecret ?? '',
          environment: data.environment === 'production' || data.environment === 'prod' ? 'production' : 'sandbox',
          webhookUrl: data.webhookUrl ?? '',
        });
      }
      setWompiLoaded(true);
    } catch (e) {
      setWompiError(e instanceof Error ? e.message : 'Error cargando configuración de Wompi');
    }
  }

  async function saveWompiConfig() {
    setWompiSaving(true);
    setWompiError(null);
    try {
      await saveAppConfig('wompi_config', wompiConfig);
      setWompiLoaded(true);
      setNotice('✅ Configuración de Wompi guardada');
      setShowWompiConfig(false);
    } catch (e) {
      setWompiError(e instanceof Error ? e.message : 'Error guardando configuración de Wompi');
    } finally {
      setWompiSaving(false);
    }
  }

  async function loadMercadoPagoConfig() {
    setMpLoading(true);
    setMpError(null);
    try {
      const res = await getMercadoPagoConfigAction();
      if (!res.success) throw new Error(res.error || 'Error cargando configuración');
      if (res.config) {
        setMpConfig(res.config);
      }
    } catch (e) {
      setMpError(e instanceof Error ? e.message : 'Error cargando configuración');
    } finally {
      setMpLoading(false);
    }
  }

  async function saveMercadoPagoConfig() {
    if (!mpConfig) return;
    setMpSaving(true);
    setMpError(null);
    try {
      const res = await saveMercadoPagoConfigAction(mpConfig);
      if (!res.success) throw new Error(res.errors?.join(', ') || 'Error guardando');
      setNotice('✅ Configuración de Mercado Pago guardada');
      setShowMpConfig(false);
    } catch (e) {
      setMpError(e instanceof Error ? e.message : 'Error guardando configuración');
    } finally {
      setMpSaving(false);
    }
  }

  async function verifyAdmin() {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setError('Debes iniciar sesión como administrador para ver esta página.');
      return false;
    }
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single();
    if (profile?.role !== 'super_admin') {
      setError('Solo el Super Admin puede gestionar los métodos de pago desde el Panel SaaS.');
      return false;
    }
    return true;
  }

  const fetchMethods = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/payment-methods');
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || `HTTP ${res.status}`);
        setMethods([]);
        return;
      }
      setMethods(Array.isArray(data) ? data : []);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error de conexión');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const ok = await verifyAdmin();
      if (!cancelled && ok) {
        await fetchMethods();
      } else if (!cancelled) {
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  function openCreate(preset?: Preset) {
    const p = preset ?? PRESETS[0];
    setEditing(null);
    setForm({
      id: p.id,
      name: p.name,
      icon: p.icon,
      enabled: true,
      requires_verification: p.requires_verification,
      account_number: '',
      account_type: preset?.typePlaceholder ?? '',
      account_owner: '',
      instructions: preset?.description ?? '',
    });
    setShowForm(true);
    setError(null);
  }

  function openEdit(method: PaymentMethod) {
    setEditing(method);
    setForm({
      id: method.id,
      name: method.name,
      icon: method.icon || 'wallet',
      enabled: method.enabled,
      requires_verification: method.requires_verification,
      account_number: method.verification_config?.account_number ?? '',
      account_type: method.verification_config?.account_type ?? '',
      account_owner: method.verification_config?.account_owner ?? '',
      instructions: method.verification_config?.instructions ?? '',
    });
    setShowForm(true);
    setError(null);
  }

  function closeForm() {
    setShowForm(false);
    setEditing(null);
  }

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      const payload = {
        name: form.name,
        icon: form.icon,
        enabled: form.enabled,
        requires_verification: form.requires_verification,
        verification_config: {
          account_number: form.account_number,
          account_type: form.account_type,
          account_owner: form.account_owner,
          instructions: form.instructions,
        },
      };

      let res: Response;
      if (editing) {
        res = await fetch(`/api/admin/payment-methods/${encodeURIComponent(editing.id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
      } else {
        res = await fetch('/api/admin/payment-methods', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: form.id.trim(), ...payload }),
        });
      }

      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);

      setNotice(editing ? '✅ Método actualizado correctamente' : '✅ Método creado correctamente');
      closeForm();
      await fetchMethods();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error guardando el método');
    } finally {
      setSaving(false);
    }
  }

  async function toggleEnabled(method: PaymentMethod) {
    try {
      const res = await fetch(`/api/admin/payment-methods/${encodeURIComponent(method.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !method.enabled }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      setNotice(method.enabled ? `⛔ “${method.name}” desactivado` : `✅ “${method.name}” activado`);
      await fetchMethods();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error cambiando el estado');
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('¿Seguro que quieres eliminar este método de pago?')) return;
    try {
      const res = await fetch(`/api/admin/payment-methods/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      setNotice('🗑️ Método eliminado');
      await fetchMethods();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error eliminando el método');
    }
  }

  const presetById = (id: string) => PRESETS.find((p) => p.id === id);
  const missingPresets = PRESETS.filter((p) => !methods.some((m) => m.id === p.id));

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0B0C1A] p-8 flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-10 h-10 border-4 border-purple-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-gray-400">Cargando métodos de pago…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0B0C1A] py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Header */}
        <div className="card p-6 bg-[#0E0F1F]/80 border-white/10 backdrop-blur-xl">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <Link href="/admin" className="text-xs font-bold text-purple-300 hover:text-white transition-colors">
                ← Volver al panel
              </Link>
              <h1 className="text-2xl font-bold text-white mt-1">Métodos de Pago</h1>
              <p className="text-xs text-slate-400 mt-1">
                Activa Mercado Pago, Wompi o transferencias manuales. Las credenciales de los gateways van en
                variables de entorno del servidor (MP_*, WOMPI_*), nunca en esta pantalla.
              </p>
            </div>
            <button
              onClick={() => openCreate()}
              className="px-4 py-2 bg-gradient-to-r from-purple-600 to-pink-600 text-white font-bold text-xs rounded-xl shadow-lg hover:scale-105 transition-all shrink-0"
            >
              + Nuevo método
            </button>
          </div>
        </div>

        {/* Mensajes */}
        {error && (
          <div className="p-4 rounded-xl border-l-4 bg-red-500/10 border-red-500 text-red-300">
            <span className="font-medium text-sm">❌ {error}</span>
          </div>
        )}
        {notice && (
          <div className="p-4 rounded-xl border-l-4 bg-emerald-500/10 border-emerald-500 text-emerald-300">
            <span className="font-medium text-sm">{notice}</span>
          </div>
        )}

        {/* Presets rápidos */}
        {missingPresets.length > 0 && (
          <div className="card p-6 bg-[#0E0F1F]/80 border-white/10 backdrop-blur-xl">
            <h2 className="text-sm font-bold text-white uppercase tracking-wider mb-1">Agregar método rápido</h2>
            <p className="text-xs text-slate-400 mb-4">
              Un clic crea el método con valores por defecto editables. Los gateways (MP/Wompi) no guardan secretos aquí.
            </p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {missingPresets.map((preset) => (
                <button
                  key={preset.id}
                  onClick={() => openCreate(preset)}
                  className="text-left p-4 rounded-2xl border border-white/10 bg-white/[0.02] hover:bg-white/[0.05] hover:border-purple-500/40 transition-all"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-lg">{ICON_LABELS[preset.icon]?.split(' ')[0] ?? '⚙️'}</span>
                    <span className="font-bold text-white text-sm">{preset.name}</span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1.5">{preset.hint}</p>
                  <p className="text-[11px] text-purple-300 font-mono mt-2">id: {preset.id}</p>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Lista */}
        <div className="card p-6 bg-[#0E0F1F]/80 border-white/10 backdrop-blur-xl">
          <h2 className="text-sm font-bold text-white uppercase tracking-wider mb-4">Métodos configurados</h2>

          {methods.length === 0 ? (
            <div className="text-center py-10">
              <div className="text-5xl mb-3">💳</div>
              <p className="text-slate-300 font-semibold">No hay métodos de pago configurados</p>
              <p className="text-xs text-slate-500 mt-1 mb-5">Usa un preset rápido o crea uno personalizado.</p>
              <button
                onClick={() => openCreate(PRESETS[0])}
                className="px-5 py-2.5 bg-gradient-to-r from-purple-600 to-pink-600 text-white font-bold text-xs rounded-xl shadow-lg hover:scale-105 transition-all"
              >
                💚 Configurar Mercado Pago
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {methods.map((method) => {
                const preset = presetById(method.id);
                const isGateway = method.id === 'mercadopago' || method.id === 'wompi';
                return (
                  <div
                    key={method.id}
                    className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-4 rounded-2xl border border-white/10 bg-white/[0.02]"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-purple-500/20 border border-purple-500/30 flex items-center justify-center text-xl shrink-0">
                        {ICON_LABELS[method.icon]?.split(' ')[0] ?? '⚙️'}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-white text-sm">{method.name}</span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              method.id === 'mercadopago'
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                : method.id === 'wompi'
                                  ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                                  : 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                            }`}
                          >
                            {method.id === 'mercadopago'
                              ? 'Mercado Pago'
                              : method.id === 'wompi'
                                ? 'Wompi'
                                : isGateway
                                  ? method.id
                                  : 'Manual'}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              method.requires_verification
                                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            }`}
                          >
                            {method.requires_verification ? 'Requiere comprobante' : 'Automático'}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              method.enabled
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                : 'bg-gray-500/20 text-gray-400 border border-gray-500/30'
                            }`}
                          >
                            {method.enabled ? 'Activo' : 'Inactivo'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-1 font-mono">
                          id: {method.id} · orden: {method.display_order ?? 0}
                          {method.verification_config?.account_number
                            ? ` · 💳 ${method.verification_config.account_number}`
                            : ''}
                        </p>
                        {preset && <p className="text-[11px] text-slate-400 mt-0.5">{preset.description}</p>}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => toggleEnabled(method)}
                        title={method.enabled ? 'Desactivar' : 'Activar'}
                        className={`w-11 h-6 rounded-full transition-colors p-0.5 ${method.enabled ? 'bg-emerald-500' : 'bg-slate-700'}`}
                      >
                        <div
                          className={`w-5 h-5 rounded-full bg-white transition-transform ${method.enabled ? 'translate-x-5' : 'translate-x-0'}`}
                        />
                      </button>
                      <button
                        onClick={() => openEdit(method)}
                        className="px-3 py-1.5 text-xs font-semibold text-purple-300 hover:text-white hover:bg-purple-500/20 rounded-lg transition-all"
                      >
                        Editar
                      </button>
                      <button
                        onClick={() => handleDelete(method.id)}
                        className="px-3 py-1.5 text-xs font-semibold text-red-400 hover:text-red-200 hover:bg-red-500/20 rounded-lg transition-all"
                      >
                        Eliminar
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Mercado Pago Configuration Section */}
        <div className="card p-6 bg-[#0E0F1F]/80 border-white/10 backdrop-blur-xl">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-white uppercase tracking-wider">
              Configuración de Mercado Pago
            </h2>
            <button
              onClick={() => {
                setShowMpConfig(true);
                loadMercadoPagoConfig();
              }}
              className="px-4 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 text-white font-bold text-xs rounded-xl shadow-lg hover:scale-105 transition-all"
            >
              {mpConfig ? 'Editar Configuración' : 'Configurar'}
            </button>
          </div>

          {mpConfig && (
            <div className="space-y-2 text-xs text-slate-400 font-mono bg-[#0B0C1A]/50 p-3 rounded-xl">
              <div className="flex gap-4 flex-wrap">
                <span>Env: <strong className="text-emerald-300">{mpConfig.env}</strong></span>
                <span>Token: <strong>{mpConfig.accessToken.slice(0, 12)}…</strong></span>
                <span>Webhook: <strong>{mpConfig.webhookSecret.slice(0, 12)}…</strong></span>
                {mpConfig.webhookUrl && <span>URL: <strong>{mpConfig.webhookUrl}</strong></span>}
              </div>
            </div>
          )}

          {mpError && (
            <div className="mt-3 p-3 rounded-xl border-l-4 bg-red-500/10 border-red-500 text-red-300 text-xs">
              ❌ {mpError}
            </div>
          )}
        </div>

        {/* Wompi Configuration Section */}
        <div className="card p-6 bg-[#0E0F1F]/80 border-white/10 backdrop-blur-xl">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-bold text-white uppercase tracking-wider">
                Configuración de Wompi (Colombia)
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Configura el modo (sandbox/producción) y las llaves desde Desarrolladores → Llaves en tu Dashboard de Wompi.
              </p>
            </div>
            <button
              onClick={() => {
                setShowWompiConfig(true);
                void loadWompiConfig();
              }}
              className="px-4 py-2 bg-gradient-to-r from-purple-600 to-indigo-600 text-white font-bold text-xs rounded-xl shadow-lg hover:scale-105 transition-all shrink-0"
            >
              {wompiLoaded && wompiConfig.publicKey ? 'Editar Configuración' : 'Configurar'}
            </button>
          </div>

          {wompiLoaded && wompiConfig.publicKey && (
            <div className="space-y-2 text-xs text-slate-400 font-mono bg-[#0B0C1A]/50 p-3 rounded-xl">
              <div className="flex gap-4 flex-wrap">
                <span>Env: <strong className="text-purple-300">{wompiConfig.environment}</strong></span>
                <span>Public: <strong>{wompiConfig.publicKey.slice(0, 14)}…</strong></span>
                <span>Integrity: <strong>{wompiConfig.integritySecret ? 'Configurada' : 'Faltante'}</strong></span>
                <span>Events: <strong>{wompiConfig.eventSecret ? 'Configurada' : 'Faltante'}</strong></span>
              </div>
              <div className="text-[11px] text-slate-500">
                Webhook URL: <strong className="text-slate-300">{typeof window !== 'undefined' ? `${window.location.origin}/api/payments/webhook` : '/api/payments/webhook'}</strong>
              </div>
            </div>
          )}

          {wompiError && (
            <div className="mt-3 p-3 rounded-xl border-l-4 bg-red-500/10 border-red-500 text-red-300 text-xs">
              ❌ {wompiError}
            </div>
          )}
        </div>

        {/* Nota de seguridad */}
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4">
          <p className="text-xs text-amber-200">
            <strong>🔐 Seguridad:</strong> aquí solo se guardan datos visibles para el cliente (cuenta, titular,
            instrucciones). Los tokens de Mercado Pago (<code className="font-mono">MP_ACCESS_TOKEN</code>,{' '}
            <code className="font-mono">MP_WEBHOOK_SECRET</code>) y de Wompi se configuran en las variables de
            entorno del servidor y nunca se exponen en el navegador.
          </p>
        </div>
      </div>

      {/* Modal crear/editar */}
      {showForm && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4 backdrop-blur-sm overflow-y-auto">
          <div className="bg-[#0E0F1F] border border-white/10 rounded-3xl p-6 w-full max-w-md shadow-2xl space-y-4 my-8">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-white">
                {editing ? 'Editar Método' : 'Nuevo Método'}
              </h2>
              <button onClick={closeForm} className="text-gray-400 hover:text-white text-lg leading-none" aria-label="Cerrar">
                ✕
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSave();
              }}
              className="space-y-4"
            >
              {!editing && (
                <div>
                  <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">
                    ID <span className="text-red-400">*</span>
                  </label>
                  <input
                    type="text"
                    value={form.id}
                    onChange={(e) => setForm({ ...form, id: e.target.value })}
                    required
                    placeholder="mercadopago, wompi, nequi…"
                    className="input w-full"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Sin espacios. Para gateways usa <code className="font-mono">mercadopago</code> o{' '}
                    <code className="font-mono">wompi</code>.
                  </p>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">
                  Nombre <span className="text-red-400">*</span>
                </label>{' '}
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                  placeholder="Ej: Mercado Pago"
                  className="input w-full"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">Icono</label>
                <select
                  value={form.icon}
                  onChange={(e) => setForm({ ...form, icon: e.target.value })}
                  className="input w-full"
                >
                  {Object.entries(ICON_LABELS).map(([value, label]) => (
                    <option key={value} value={value} className="bg-[#0E0F1F]">
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">
                  Número de cuenta / referencia
                </label>
                <input
                  type="text"
                  value={form.account_number}
                  onChange={(e) => setForm({ ...form, account_number: e.target.value })}
                  placeholder="Ej: 310 987 6543 (manual) · vacío en gateways"
                  className="input w-full"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">
                  Tipo de cuenta / banco
                </label>
                <input
                  type="text"
                  value={form.account_type}
                  onChange={(e) => setForm({ ...form, account_type: e.target.value })}
                  placeholder="Ej: Ahorros Bancolombia · Nequi · Checkout online"
                  className="input w-full"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">
                  Titular de la cuenta
                </label>
                <input
                  type="text"
                  value={form.account_owner}
                  onChange={(e) => setForm({ ...form, account_owner: e.target.value })}
                  placeholder="Ej: VS PRODUCTIONS S.A.S. — NIT 901234567"
                  className="input w-full"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">
                  Instrucciones para el cliente
                </label>
                <textarea
                  rows={3}
                  value={form.instructions}
                  onChange={(e) => setForm({ ...form, instructions: e.target.value })}
                  placeholder="Ej: Transfiere el valor exacto y adjunta el comprobante."
                  className="input w-full"
                />
              </div>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.requires_verification}
                  onChange={(e) => setForm({ ...form, requires_verification: e.target.checked })}
                  className="rounded accent-purple-500"
                />
                <span className="text-xs font-medium text-slate-300">
                  Requiere verificación manual (comprobante)
                </span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.enabled}
                  onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
                  className="rounded accent-purple-500"
                />
                <span className="text-xs font-medium text-slate-300">Activo (visible en checkout)</span>
              </label>

              <div className="flex gap-2 justify-end pt-2">
                <button
                  type="button"
                  onClick={closeForm}
                  className="px-4 py-2 text-xs font-bold text-slate-300 border border-white/10 rounded-xl hover:bg-white/10"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 bg-gradient-to-r from-purple-600 to-pink-600 text-white font-bold text-xs rounded-xl shadow-lg disabled:opacity-50 flex items-center gap-2"
                >
                  {saving && (
                    <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  )}
                  {editing ? 'Guardar Cambios' : 'Crear Método'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Configuración Mercado Pago */}
      {showMpConfig && mpConfig && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4 backdrop-blur-sm overflow-y-auto">
          <div className="bg-[#0E0F1F] border border-white/10 rounded-3xl p-6 w-full max-w-md shadow-2xl space-y-4 my-8">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-white">Configuración de Mercado Pago</h2>
              <button onClick={() => setShowMpConfig(false)} className="text-gray-400 hover:text-white text-lg leading-none" aria-label="Cerrar">
                ✕
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void saveMercadoPagoConfig();
              }}
              className="space-y-4"
            >
              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">
                  Access Token <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  value={mpConfig.accessToken}
                  onChange={(e) => setMpConfig({ ...mpConfig!, accessToken: e.target.value })}
                  required
                  placeholder="APP_USR_xxx o TEST-xxx"
                  className="input w-full"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Obténlo en <a href="https://www.mercadopago.com.co/developers/panel" target="_blank" rel="noopener" className="text-purple-300 hover:underline">Mercado Pago Developers</a>
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">
                  Public Key
                </label>
                <input
                  type="text"
                  value={mpConfig.publicKey ?? ''}
                  onChange={(e) => setMpConfig({ ...mpConfig!, publicKey: e.target.value })}
                  placeholder="APP_USR_xxx o TEST-xxx"
                  className="input w-full"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">
                  Entorno <span className="text-red-400">*</span>
                </label>
                <select
                  value={mpConfig.env}
                  onChange={(e) => setMpConfig({ ...mpConfig!, env: e.target.value as 'sandbox' | 'production' })}
                  className="input w-full"
                >
                  <option value="sandbox">Sandbox (pruebas)</option>
                  <option value="production">Producción</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">
                  Webhook Secret <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  value={mpConfig.webhookSecret}
                  onChange={(e) => setMpConfig({ ...mpConfig!, webhookSecret: e.target.value })}
                  required
                  placeholder="whsec_xxx"
                  className="input w-full"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Configúralo en la sección de Webhooks del panel de desarrolladores
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">
                  Webhook URL
                </label>
                <input
                  type="text"
                  value={mpConfig.webhookUrl ?? ''}
                  onChange={(e) => setMpConfig({ ...mpConfig!, webhookUrl: e.target.value })}
                  placeholder="https://tudominio.com/api/payments/mercadopago/webhook"
                  className="input w-full"
                />
              </div>

              {mpError && (
                <div className="p-3 rounded-xl border-l-4 bg-red-500/10 border-red-500 text-red-300 text-xs">
                  ❌ {mpError}
                </div>
              )}

              <div className="flex gap-2 justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setShowMpConfig(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-300 border border-white/10 rounded-xl hover:bg-white/10"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={mpSaving}
                  className="px-4 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 text-white font-bold text-xs rounded-xl shadow-lg disabled:opacity-50 flex items-center gap-2"
                >
                  {mpSaving && (
                    <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  )}
                  Guardar Configuración
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Configuración Wompi */}
      {showWompiConfig && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4 backdrop-blur-sm overflow-y-auto">
          <div className="bg-[#0E0F1F] border border-white/10 rounded-3xl p-6 w-full max-w-md shadow-2xl space-y-4 my-8">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-white">Configuración de Wompi</h2>
              <button
                onClick={() => setShowWompiConfig(false)}
                className="text-gray-400 hover:text-white text-lg leading-none"
                aria-label="Cerrar"
              >
                ✕
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void saveWompiConfig();
              }}
              className="space-y-4"
            >
              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">
                  Entorno (WOMPI_ENV) <span className="text-red-400">*</span>
                </label>
                <select
                  value={wompiConfig.environment}
                  onChange={(e) =>
                    setWompiConfig({
                      ...wompiConfig,
                      environment: e.target.value as 'sandbox' | 'production',
                    })
                  }
                  className="input w-full"
                >
                  <option value="sandbox" className="bg-[#0E0F1F]">Sandbox (Pruebas)</option>
                  <option value="production" className="bg-[#0E0F1F]">Producción</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">
                  Llave Pública (WOMPI_PUBLIC_KEY) <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  value={wompiConfig.publicKey}
                  onChange={(e) => setWompiConfig({ ...wompiConfig, publicKey: e.target.value })}
                  required
                  placeholder="pub_test_... o pub_prod_..."
                  className="input w-full font-mono text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">
                  Llave Privada (WOMPI_PRIVATE_KEY) <span className="text-red-400">*</span>
                </label>
                <input
                  type="password"
                  value={wompiConfig.privateKey}
                  onChange={(e) => setWompiConfig({ ...wompiConfig, privateKey: e.target.value })}
                  required
                  placeholder="prv_test_... o prv_prod_..."
                  className="input w-full font-mono text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">
                  Secreto de Integridad (WOMPI_INTEGRITY_SECRET) <span className="text-red-400">*</span>
                </label>
                <input
                  type="password"
                  value={wompiConfig.integritySecret}
                  onChange={(e) => setWompiConfig({ ...wompiConfig, integritySecret: e.target.value })}
                  required
                  placeholder="test_integrity_... o prod_integrity_..."
                  className="input w-full font-mono text-xs"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Obligatorio para firmar el Web Checkout con SHA-256.
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">
                  Secreto de Eventos (WOMPI_EVENT_SECRET) <span className="text-red-400">*</span>
                </label>
                <input
                  type="password"
                  value={wompiConfig.eventSecret}
                  onChange={(e) => setWompiConfig({ ...wompiConfig, eventSecret: e.target.value })}
                  required
                  placeholder="test_events_... o prod_events_..."
                  className="input w-full font-mono text-xs"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Usado para validar la firma de los webhooks enviados por Wompi.
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">
                  URL de Eventos (Webhook)
                </label>
                <input
                  type="text"
                  value={wompiConfig.webhookUrl || (typeof window !== 'undefined' ? `${window.location.origin}/api/payments/webhook` : '')}
                  onChange={(e) => setWompiConfig({ ...wompiConfig, webhookUrl: e.target.value })}
                  placeholder="https://tudominio.com/api/payments/webhook"
                  className="input w-full font-mono text-xs text-slate-300"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Copia esta URL en el Dashboard de Wompi → Desarrolladores → URL de eventos.
                </p>
              </div>

              {wompiError && (
                <div className="p-3 rounded-xl border-l-4 bg-red-500/10 border-red-500 text-red-300 text-xs">
                  ❌ {wompiError}
                </div>
              )}

              <div className="flex gap-2 justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setShowWompiConfig(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-300 border border-white/10 rounded-xl hover:bg-white/10"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={wompiSaving}
                  className="px-4 py-2 bg-gradient-to-r from-purple-600 to-indigo-600 text-white font-bold text-xs rounded-xl shadow-lg disabled:opacity-50 flex items-center gap-2"
                >
                  {wompiSaving && (
                    <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  )}
                  Guardar Configuración
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
