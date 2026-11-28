"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { QRScanner } from "@/components/admission/QRScanner";
import {
  getAdmissionEventsPublicAction,
  getAdmissionStatsPublicAction,
  searchTicketsForAdmissionPublicAction,
  redeemTicketPublicAction,
  type AdmissionFunction,
  type AdmissionScanResult,
} from "../actions-admission";

export default function IngresoPage() {
  const [activeTab, setActiveTab] = useState<"camera" | "search" | "stats">("camera");

  // Funciones / Eventos
  const [functions, setFunctions] = useState<AdmissionFunction[]>([]);
  const [selectedFunctionId, setSelectedFunctionId] = useState<string>("");
  const [isLoadingFunctions, setIsLoadingFunctions] = useState(true);

  // Búsqueda de contingencia por cédula o nombre
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  // Estadísticas de aforo en vivo
  const [statsData, setStatsData] = useState<{
    stats: { total: number; redeemed: number; active: number; other: number; percentage: number };
    zonesStats: Array<{ id: string; name: string; color: string; total: number; redeemed: number; pending: number }>;
    recentAdmissions: any[];
  } | null>(null);
  const [isLoadingStats, setIsLoadingStats] = useState(false);

  // Cargar lista de eventos públicos
  const loadFunctions = useCallback(async () => {
    setIsLoadingFunctions(true);
    try {
      const res = await getAdmissionEventsPublicAction();
      if (res.success && res.functions.length > 0) {
        setFunctions(res.functions);
        setSelectedFunctionId(res.functions[0].id);
      }
    } catch (err) {
      console.error("Error cargando eventos:", err);
    } finally {
      setIsLoadingFunctions(false);
    }
  }, []);

  useEffect(() => {
    loadFunctions();
  }, [loadFunctions]);

  // Cargar estadísticas de aforo
  const loadStats = useCallback(async (fnId: string) => {
    setIsLoadingStats(true);
    try {
      const res = await getAdmissionStatsPublicAction(fnId || undefined);
      if (res.success && res.stats) {
        setStatsData({
          stats: res.stats,
          zonesStats: res.zonesStats || [],
          recentAdmissions: res.recentAdmissions || [],
        });
      }
    } catch (err) {
      console.error("Error cargando aforo:", err);
    } finally {
      setIsLoadingStats(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === "stats" && selectedFunctionId) {
      loadStats(selectedFunctionId);
    }
  }, [activeTab, selectedFunctionId, loadStats]);

  // Búsqueda manual de contingencia
  const handleSearch = async () => {
    if (!searchQuery.trim()) return;
    setIsSearching(true);
    setActionMessage(null);
    try {
      const res = await searchTicketsForAdmissionPublicAction(
        searchQuery,
        selectedFunctionId || undefined
      );
      if (res.success) {
        setSearchResults(res.tickets || []);
      }
    } catch (err) {
      console.error("Error buscando boletas:", err);
    } finally {
      setIsSearching(false);
    }
  };

  // Autorizar ingreso manual desde la búsqueda
  const handleManualRedeem = async (code: string) => {
    try {
      const res = await redeemTicketPublicAction(code, selectedFunctionId || undefined);
      if (res.status === "valid") {
        setActionMessage(`✅ Ingreso autorizado con éxito: ${code}`);
        // Actualizar estado local en la lista
        setSearchResults((prev) =>
          prev.map((t) =>
            t.code === code ? { ...t, status: "redeemed", redeemed_at: new Date().toISOString() } : t
          )
        );
      } else {
        setActionMessage(res.message);
      }
      if (selectedFunctionId) loadStats(selectedFunctionId);
    } catch (err: any) {
      setActionMessage(err?.message || "Error al autorizar ingreso.");
    }
  };

  const selectedFunction = functions.find((f) => f.id === selectedFunctionId);
  const selectedEvent = Array.isArray(selectedFunction?.events)
    ? selectedFunction?.events[0]
    : selectedFunction?.events;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-20">
      {/* Barra Superior con Selector de Evento */}
      <header className="border-b border-white/10 bg-slate-900/90 backdrop-blur sticky top-0 z-30 px-4 py-3">
        <div className="max-w-4xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition-colors text-xs flex items-center gap-1.5"
            >
              ⬅ Inicio
            </Link>
            <div>
              <h1 className="text-base font-black flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
                Control de Ingreso & Puerta
              </h1>
              <p className="text-[11px] text-slate-400">Escáner de boletas y verificación de acceso en vivo</p>
            </div>
          </div>

          {/* Selector de Evento / Función */}
          <div className="w-full sm:w-auto flex items-center gap-2">
            <label className="text-xs text-slate-400 shrink-0 font-medium">Evento en Puerta:</label>
            <select
              value={selectedFunctionId}
              onChange={(e) => {
                setSelectedFunctionId(e.target.value);
                setSearchResults([]);
                setActionMessage(null);
                if (activeTab === "stats") loadStats(e.target.value);
              }}
              disabled={isLoadingFunctions}
              className="w-full sm:w-64 bg-slate-800 text-xs border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-purple-500 font-semibold"
            >
              {isLoadingFunctions ? (
                <option>Cargando eventos...</option>
              ) : functions.length === 0 ? (
                <option value="">Sin eventos activos</option>
              ) : (
                functions.map((fn) => {
                  const ev = Array.isArray(fn.events) ? fn.events[0] : fn.events;
                  return (
                    <option key={fn.id} value={fn.id}>
                      {ev?.name || "Evento"} - {fn.name} (
                      {new Date(fn.starts_at).toLocaleDateString("es-CO", { day: "numeric", month: "short" })})
                    </option>
                  );
                })
              )}
            </select>
          </div>
        </div>
      </header>

      {/* Navegación por Pestañas */}
      <div className="max-w-4xl mx-auto px-4 mt-4">
        <div className="flex rounded-2xl border border-white/10 bg-slate-900/60 p-1.5 gap-1.5">
          <button
            onClick={() => setActiveTab("camera")}
            className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 ${
              activeTab === "camera"
                ? "bg-purple-600 text-white shadow-lg shadow-purple-600/30"
                : "text-slate-400 hover:text-white hover:bg-white/5"
            }`}
          >
            📷 Escáner Cámara
          </button>
          <button
            onClick={() => setActiveTab("search")}
            className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 ${
              activeTab === "search"
                ? "bg-purple-600 text-white shadow-lg shadow-purple-600/30"
                : "text-slate-400 hover:text-white hover:bg-white/5"
            }`}
          >
            🔍 Búsqueda por Cédula / Nombre
          </button>
          <button
            onClick={() => setActiveTab("stats")}
            className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 ${
              activeTab === "stats"
                ? "bg-purple-600 text-white shadow-lg shadow-purple-600/30"
                : "text-slate-400 hover:text-white hover:bg-white/5"
            }`}
          >
            📊 Aforo en Vivo
          </button>
        </div>
      </div>

      <main className="max-w-4xl mx-auto px-4 mt-4">
        {/* ======================================================== */}
        {/* PESTAÑA 1: ESCÁNER QR CON CÁMARA */}
        {/* ======================================================== */}
        {activeTab === "camera" && (
          <QRScanner
            selectedFunctionId={selectedFunctionId}
            hideHeader={true}
            onResult={() => {
              if (selectedFunctionId) loadStats(selectedFunctionId);
            }}
          />
        )}

        {/* ======================================================== */}
        {/* PESTAÑA 2: BÚSQUEDA DE CONTINGENCIA */}
        {/* ======================================================== */}
        {activeTab === "search" && (
          <div className="space-y-6">
            <div className="card p-6 bg-slate-900 border border-white/10 rounded-3xl space-y-4">
              <div>
                <h2 className="text-base font-black text-white flex items-center gap-2">
                  🔍 Búsqueda de Contingencia
                </h2>
                <p className="text-xs text-slate-400">
                  Busca por número de cédula/documento, nombre del comprador o código de boleta.
                </p>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Número de cédula, nombre o correo..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleSearch();
                  }}
                  className="input flex-1 text-sm bg-slate-800 border-white/10 rounded-xl px-4 py-2.5 text-white"
                />
                <button
                  onClick={handleSearch}
                  disabled={isSearching || !searchQuery.trim()}
                  className="btn-primary shrink-0 px-6 font-bold text-xs"
                >
                  {isSearching ? "Buscando..." : "Buscar"}
                </button>
              </div>

              {actionMessage && (
                <div className="p-3 rounded-xl bg-purple-950/60 border border-purple-500/40 text-purple-200 text-xs font-semibold">
                  {actionMessage}
                </div>
              )}
            </div>

            {/* Resultados de la Búsqueda */}
            {searchResults.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wide">
                  Boletas Encontradas ({searchResults.length})
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {searchResults.map((t) => {
                    const isRedeemed = t.status === "redeemed";
                    const isCancelled = t.status === "cancelled";
                    return (
                      <div
                        key={t.id}
                        className={`p-4 rounded-2xl border transition-all ${
                          isRedeemed
                            ? "bg-slate-900/60 border-amber-500/30 opacity-75"
                            : isCancelled
                            ? "bg-red-950/30 border-red-500/30 opacity-60"
                            : "bg-slate-900 border-white/10 hover:border-purple-500/50"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="font-mono text-xs font-bold text-purple-300">{t.code}</span>
                            <h4 className="font-black text-sm text-white mt-0.5">{t.holder_name || "Asistente"}</h4>
                          </div>

                          <span
                            className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase ${
                              isRedeemed
                                ? "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                                : isCancelled
                                ? "bg-red-500/20 text-red-300 border border-red-500/30"
                                : "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                            }`}
                          >
                            {isRedeemed ? "Ya Ingresada" : isCancelled ? "Cancelada" : "Activa"}
                          </span>
                        </div>

                        <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-slate-300 border-t border-white/5 pt-2">
                          <div>
                            <span className="text-[10px] text-slate-500 block">Localidad</span>
                            <strong className="text-white">{t.zones?.name || "General"}</strong>
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-500 block">Ubicación</span>
                            <span className="text-white">
                              {t.seats ? `Fila ${t.seats.row_name} - Silla ${t.seats.number}` : "General"}
                            </span>
                          </div>
                        </div>

                        {isRedeemed ? (
                          <div className="mt-3 text-[11px] text-amber-300 bg-amber-500/10 p-2 rounded-xl text-center">
                            Ingresó a las{" "}
                            {new Date(t.redeemed_at).toLocaleTimeString("es-CO", {
                              timeZone: "America/Bogota",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </div>
                        ) : !isCancelled ? (
                          <button
                            onClick={() => handleManualRedeem(t.code)}
                            className="mt-3 w-full py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition-colors shadow-lg shadow-emerald-900/30"
                          >
                            Autorizar Ingreso Manual ✅
                          </button>
                        ) : (
                          <div className="mt-3 text-[11px] text-red-400 text-center">Boleta anulada o no válida</div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ======================================================== */}
        {/* PESTAÑA 3: AFORO EN VIVO */}
        {/* ======================================================== */}
        {activeTab === "stats" && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-black text-white flex items-center gap-2">
                  📊 Monitoreo de Aforo en Tiempo Real
                </h2>
                <p className="text-xs text-slate-400">
                  Control de ingresos para: <strong>{selectedEvent?.name || "Evento"}</strong> (
                  {selectedFunction?.name || "Función"})
                </p>
              </div>

              <button
                onClick={() => selectedFunctionId && loadStats(selectedFunctionId)}
                disabled={isLoadingStats}
                className="btn-outline py-1.5 px-3 text-xs font-bold flex items-center gap-1.5"
              >
                🔄 {isLoadingStats ? "Actualizando..." : "Refrescar Aforo"}
              </button>
            </div>

            {statsData && (
              <>
                {/* Métricas Principales */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="card p-4 bg-slate-900 border border-white/10 rounded-2xl">
                    <span className="text-[11px] text-slate-400 block font-medium">Total Boletas Emitidas</span>
                    <strong className="text-2xl font-black text-white mt-1 block">
                      {statsData.stats.total}
                    </strong>
                  </div>

                  <div className="card p-4 bg-slate-900 border border-emerald-500/20 rounded-2xl">
                    <span className="text-[11px] text-emerald-400 block font-medium">Asistentes Ingresados</span>
                    <strong className="text-2xl font-black text-emerald-400 mt-1 block">
                      {statsData.stats.redeemed}
                    </strong>
                  </div>

                  <div className="card p-4 bg-slate-900 border border-purple-500/20 rounded-2xl">
                    <span className="text-[11px] text-purple-400 block font-medium">Por Ingresar (Afuera)</span>
                    <strong className="text-2xl font-black text-purple-300 mt-1 block">
                      {statsData.stats.active}
                    </strong>
                  </div>

                  <div className="card p-4 bg-slate-900 border border-white/10 rounded-2xl">
                    <span className="text-[11px] text-slate-400 block font-medium">% Ocupación del Aforo</span>
                    <strong className="text-2xl font-black text-white mt-1 block">
                      {statsData.stats.percentage}%
                    </strong>
                  </div>
                </div>

                {/* Barra de Progreso Global */}
                <div className="card p-5 bg-slate-900 border border-white/10 rounded-3xl space-y-2">
                  <div className="flex justify-between text-xs font-bold text-slate-300">
                    <span>Avance de Ingreso en Puerta</span>
                    <span>
                      {statsData.stats.redeemed} de {statsData.stats.total} ingresados ({statsData.stats.percentage}%)
                    </span>
                  </div>
                  <div className="h-4 w-full bg-slate-800 rounded-full overflow-hidden p-0.5 border border-white/10">
                    <div
                      className="h-full bg-gradient-to-r from-purple-500 via-indigo-500 to-emerald-500 rounded-full transition-all duration-500"
                      style={{ width: `${Math.min(statsData.stats.percentage, 100)}%` }}
                    />
                  </div>
                </div>

                {/* Desglose por Localidad / Zona */}
                {statsData.zonesStats.length > 0 && (
                  <div className="card p-5 bg-slate-900 border border-white/10 rounded-3xl space-y-4">
                    <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wide">
                      Aforo por Localidad / Zona
                    </h3>
                    <div className="space-y-3">
                      {statsData.zonesStats.map((z) => {
                        const pct = z.total > 0 ? Math.round((z.redeemed / z.total) * 100) : 0;
                        return (
                          <div key={z.id} className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-bold flex items-center gap-2 text-white">
                                <span
                                  className="h-3 w-3 rounded-full inline-block"
                                  style={{ backgroundColor: z.color || "#7c3aed" }}
                                />
                                {z.name}
                              </span>
                              <span className="text-slate-400 font-mono text-[11px]">
                                <strong className="text-emerald-400">{z.redeemed}</strong> / {z.total} ({pct}%)
                              </span>
                            </div>
                            <div className="h-2 w-full bg-slate-800 rounded-full overflow-hidden">
                              <div
                                className="h-full rounded-full transition-all duration-500"
                                style={{
                                  width: `${Math.min(pct, 100)}%`,
                                  backgroundColor: z.color || "#7c3aed",
                                }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Últimos Ingresos Registrados */}
                {statsData.recentAdmissions.length > 0 && (
                  <div className="card p-5 bg-slate-900 border border-white/10 rounded-3xl space-y-3">
                    <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wide">
                      Últimos Ingresos Registrados en Puerta ({statsData.recentAdmissions.length})
                    </h3>
                    <div className="divide-y divide-white/5 max-h-72 overflow-y-auto">
                      {statsData.recentAdmissions.map((ad, idx) => (
                        <div key={ad.id || idx} className="py-2.5 flex items-center justify-between text-xs">
                          <div>
                            <strong className="text-white block">{ad.holder_name || "Asistente"}</strong>
                            <span className="font-mono text-[10px] text-slate-400">{ad.code}</span>
                          </div>
                          <div className="text-right">
                            <span className="text-emerald-400 font-bold block">Ingreso Autorizado</span>
                            <span className="text-[10px] text-slate-500">
                              {new Date(ad.redeemed_at).toLocaleTimeString("es-CO", {
                                timeZone: "America/Bogota",
                                hour: "2-digit",
                                minute: "2-digit",
                                second: "2-digit",
                              })}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
