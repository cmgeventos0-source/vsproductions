"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import {
  redeemTicketAction,
  getAdmissionEventsAction,
  getAdmissionStatsAction,
  searchTicketsForAdmissionAction,
} from "../actions";

// Reproductor de tonos sintéticos y vibración háptica
function playFeedback(type: "valid" | "already_redeemed" | "invalid") {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (AudioCtx) {
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      if (type === "valid") {
        // Tono agudo de éxito agradable (880Hz -> 1320Hz)
        osc.type = "sine";
        osc.frequency.setValueAtTime(880, ctx.currentTime);
        osc.frequency.setValueAtTime(1320, ctx.currentTime + 0.08);
        gain.gain.setValueAtTime(0.35, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.3);
        osc.start(ctx.currentTime);
        osc.stop(ctx.currentTime + 0.3);
      } else {
        // Alarma grave de rechazo o duplicado (220Hz -> 140Hz)
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(220, ctx.currentTime);
        osc.frequency.setValueAtTime(140, ctx.currentTime + 0.12);
        gain.gain.setValueAtTime(0.5, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.45);
        osc.start(ctx.currentTime);
        osc.stop(ctx.currentTime + 0.45);
      }
    }
  } catch {
    // Si el navegador bloquea AudioContext sin interacción previa
  }

  // Vibración física en dispositivos móviles
  if (typeof navigator !== "undefined" && navigator.vibrate) {
    try {
      if (type === "valid") {
        navigator.vibrate(120);
      } else {
        navigator.vibrate([250, 100, 250]);
      }
    } catch {
      // Ignorar si no está soportado
    }
  }
}

type ScanResult = {
  status: "valid" | "already_redeemed" | "invalid";
  message: string;
  ticketDetails?: {
    code: string;
    holder: string;
    buyerDocument?: string;
    zone: string;
    zoneColor?: string;
    seat: string;
    event: string;
    functionName?: string;
    ticketType?: string;
    redeemedAt?: string | null;
  };
};

export default function ValidadorPage() {
  const [activeTab, setActiveTab] = useState<"camera" | "search" | "stats">("camera");

  // Funciones / Eventos
  const [functions, setFunctions] = useState<any[]>([]);
  const [selectedFunctionId, setSelectedFunctionId] = useState<string>("");
  const [isLoadingFunctions, setIsLoadingFunctions] = useState(true);

  // Cámara y Escáner
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameras, setCameras] = useState<Array<{ id: string; label: string }>>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>("");
  const [autoResume, setAutoResume] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [lastScannedCode, setLastScannedCode] = useState<string>("");

  // Resultado
  const [result, setResult] = useState<ScanResult | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);

  // Entrada Manual
  const [manualCode, setManualCode] = useState("");

  // Búsqueda de Contingencia
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  // Estadísticas de Aforo
  const [statsData, setStatsData] = useState<{
    stats: { total: number; redeemed: number; active: number; other: number; percentage: number };
    zonesStats: Array<{ id: string; name: string; color: string; total: number; redeemed: number; pending: number }>;
    recentAdmissions: any[];
  } | null>(null);
  const [isLoadingStats, setIsLoadingStats] = useState(false);

  // Referencias para escáner
  const html5QrCodeRef = useRef<any>(null);
  const isCooldownRef = useRef(false);
  const resumeTimerRef = useRef<any>(null);

  // Cargar lista de eventos y funciones
  const loadFunctions = useCallback(async () => {
    setIsLoadingFunctions(true);
    try {
      const res = await getAdmissionEventsAction();
      if (res.success && res.functions.length > 0) {
        setFunctions(res.functions);
        setSelectedFunctionId(res.functions[0].id);
      }
    } catch (err) {
      console.error("Error loading functions:", err);
    } finally {
      setIsLoadingFunctions(false);
    }
  }, []);

  useEffect(() => {
    loadFunctions();
  }, [loadFunctions]);

  // Cargar estadísticas cuando cambie la función o pestaña
  const loadStats = useCallback(async (fnId: string) => {
    setIsLoadingStats(true);
    try {
      const res = await getAdmissionStatsAction(fnId || undefined);
      if (res.success && res.stats) {
        setStatsData({
          stats: res.stats,
          zonesStats: res.zonesStats || [],
          recentAdmissions: res.recentAdmissions || [],
        });
      }
    } catch (err) {
      console.error("Error loading stats:", err);
    } finally {
      setIsLoadingStats(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === "stats" && selectedFunctionId) {
      loadStats(selectedFunctionId);
    }
  }, [activeTab, selectedFunctionId, loadStats]);

  // Validar código
  const handleValidateCode = useCallback(
    async (codeToValidate: string) => {
      const cleanCode = codeToValidate.trim().toUpperCase();
      if (!cleanCode || isProcessing || isCooldownRef.current) return;

      setIsProcessing(true);
      isCooldownRef.current = true;
      setLastScannedCode(cleanCode);

      try {
        const res = await redeemTicketAction(cleanCode, selectedFunctionId || undefined);
        const scanRes = res as ScanResult;
        setResult(scanRes);
        playFeedback(scanRes.status);

        // Si fue exitoso y estamos en la pestaña de stats o para refrescar
        if (selectedFunctionId) {
          loadStats(selectedFunctionId);
        }

        // Si autoResume está activo, programar cuenta regresiva para siguiente escaneo
        if (autoResume) {
          setCountdown(3);
          let timeLeft = 3;
          if (resumeTimerRef.current) clearInterval(resumeTimerRef.current);

          resumeTimerRef.current = setInterval(() => {
            timeLeft -= 1;
            setCountdown(timeLeft);
            if (timeLeft <= 0) {
              clearInterval(resumeTimerRef.current);
              setResult(null);
              setCountdown(null);
              isCooldownRef.current = false;
            }
          }, 1000);
        } else {
          isCooldownRef.current = false;
        }
      } catch (err: any) {
        setResult({
          status: "invalid",
          message: err?.message || "❌ Error de conexión al validar boleta",
        });
        playFeedback("invalid");
        isCooldownRef.current = false;
      } finally {
        setIsProcessing(false);
      }
    },
    [isProcessing, selectedFunctionId, autoResume, loadStats]
  );

  // Iniciar Cámara con Html5Qrcode
  const startCamera = useCallback(async (cameraIdToUse?: string) => {
    setCameraError(null);
    try {
      const { Html5Qrcode } = await import("html5-qrcode");

      // Detener escáner previo si existía
      if (html5QrCodeRef.current) {
        try {
          await html5QrCodeRef.current.stop();
        } catch {
          // Ignorar si ya estaba detenido
        }
      }

      // Obtener lista de cámaras
      const devices = await Html5Qrcode.getCameras();
      if (!devices || devices.length === 0) {
        setCameraError("No se encontraron cámaras disponibles en este dispositivo.");
        return;
      }

      setCameras(devices.map((d) => ({ id: d.id, label: d.label || `Cámara ${d.id.slice(0, 4)}` })));

      // Seleccionar cámara trasera por defecto si existe
      let chosenId = cameraIdToUse || selectedCameraId;
      if (!chosenId) {
        const backCamera = devices.find(
          (d) =>
            d.label.toLowerCase().includes("back") ||
            d.label.toLowerCase().includes("trasera") ||
            d.label.toLowerCase().includes("posterior") ||
            d.label.toLowerCase().includes("environment")
        );
        chosenId = backCamera ? backCamera.id : devices[0].id;
      }
      setSelectedCameraId(chosenId);

      const scanner = new Html5Qrcode("qr-reader-container");
      html5QrCodeRef.current = scanner;

      await scanner.start(
        chosenId,
        {
          fps: 15,
          qrbox: { width: 250, height: 250 },
          aspectRatio: 1.0,
        },
        (decodedText) => {
          handleValidateCode(decodedText);
        },
        () => {
          // Frame sin QR detectado
        }
      );

      setIsCameraActive(true);
    } catch (err: any) {
      console.error("Error al iniciar cámara:", err);
      setCameraError(
        err?.message?.includes("Permission") || err?.name === "NotAllowedError"
          ? "Permiso de cámara denegado. Concede permisos en tu navegador."
          : "Error al iniciar la cámara del dispositivo."
      );
      setIsCameraActive(false);
    }
  }, [selectedCameraId, handleValidateCode]);

  // Detener cámara
  const stopCamera = useCallback(async () => {
    if (html5QrCodeRef.current) {
      try {
        await html5QrCodeRef.current.stop();
        html5QrCodeRef.current.clear();
      } catch {
        // Ignorar
      }
      html5QrCodeRef.current = null;
    }
    setIsCameraActive(false);
  }, []);

  // Cleanup al desmontar
  useEffect(() => {
    return () => {
      if (resumeTimerRef.current) clearInterval(resumeTimerRef.current);
      if (html5QrCodeRef.current) {
        html5QrCodeRef.current.stop().catch(() => {});
      }
    };
  }, []);

  // Búsqueda de contingencia por cédula o nombre
  const handleSearch = async () => {
    if (!searchQuery.trim()) return;
    setIsSearching(true);
    try {
      const res = await searchTicketsForAdmissionAction(searchQuery, selectedFunctionId || undefined);
      if (res.success) {
        setSearchResults(res.tickets || []);
      }
    } catch (err) {
      console.error("Error searching tickets:", err);
    } finally {
      setIsSearching(false);
    }
  };

  const selectedFunction = functions.find((f) => f.id === selectedFunctionId);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-20">
      {/* Barra Superior con Selector de Evento */}
      <header className="border-b border-white/10 bg-slate-900/80 backdrop-blur sticky top-0 z-30 px-4 py-3">
        <div className="max-w-4xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/admin"
              className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-muted transition-colors text-xs flex items-center gap-1.5"
            >
              ⬅ Panel Admin
            </Link>
            <div>
              <h1 className="text-base font-black flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
                Control de Ingreso & Escáner
              </h1>
              <p className="text-[11px] text-slate-400">Validación antifraude y control de aforo en puerta</p>
            </div>
          </div>

          {/* Selector de Evento / Función */}
          <div className="w-full sm:w-auto flex items-center gap-2">
            <label className="text-xs text-slate-400 shrink-0 font-medium">Evento en Puerta:</label>
            <select
              value={selectedFunctionId}
              onChange={(e) => {
                setSelectedFunctionId(e.target.value);
                setResult(null);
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
                functions.map((fn) => (
                  <option key={fn.id} value={fn.id}>
                    {fn.events?.name} - {fn.name} (
                    {new Date(fn.starts_at).toLocaleDateString("es-CO", { day: "numeric", month: "short" })})
                  </option>
                ))
              )}
            </select>
          </div>
        </div>
      </header>

      {/* Navegación por Pestañas */}
      <div className="max-w-4xl mx-auto px-4 mt-4">
        <div className="flex rounded-2xl border border-white/10 bg-slate-900/60 p-1.5 gap-1.5">
          <button
            onClick={() => {
              setActiveTab("camera");
            }}
            className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 ${
              activeTab === "camera"
                ? "bg-purple-600 text-white shadow-lg shadow-purple-600/30"
                : "text-slate-400 hover:text-white hover:bg-white/5"
            }`}
          >
            📷 Escáner Cámara
          </button>
          <button
            onClick={() => {
              setActiveTab("search");
              stopCamera();
            }}
            className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 ${
              activeTab === "search"
                ? "bg-purple-600 text-white shadow-lg shadow-purple-600/30"
                : "text-slate-400 hover:text-white hover:bg-white/5"
            }`}
          >
            🔍 Búsqueda por Cédula / Nombre
          </button>
          <button
            onClick={() => {
              setActiveTab("stats");
              stopCamera();
            }}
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

      <main className="max-w-4xl mx-auto px-4 mt-6">
        {/* ======================================================== */}
        {/* PESTAÑA 1: ESCÁNER DE CÁMARA */}
        {/* ======================================================== */}
        {activeTab === "camera" && (
          <div className="space-y-6">
            {/* Contenedor de la Cámara */}
            <div className="card p-5 relative overflow-hidden bg-slate-900 border border-white/10 rounded-3xl">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-4">
                <div>
                  <h2 className="text-sm font-bold text-white flex items-center gap-2">
                    Lector QR en Tiempo Real
                    {isCameraActive && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-medium">
                        CÁMARA EN VIVO
                      </span>
                    )}
                  </h2>
                  <p className="text-xs text-slate-400">Apunte la cámara trasera hacia el código QR de la boleta</p>
                </div>

                {/* Controles de Cámara */}
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  {cameras.length > 1 && isCameraActive && (
                    <select
                      value={selectedCameraId}
                      onChange={(e) => {
                        setSelectedCameraId(e.target.value);
                        startCamera(e.target.value);
                      }}
                      className="bg-slate-800 text-xs border border-white/10 rounded-xl px-2.5 py-1.5 text-white"
                    >
                      {cameras.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  )}

                  {!isCameraActive ? (
                    <button
                      onClick={() => startCamera()}
                      className="btn-primary py-2 px-4 text-xs font-bold w-full sm:w-auto shadow-lg shadow-purple-600/30 flex items-center justify-center gap-1.5"
                    >
                      ▶ Iniciar Cámara
                    </button>
                  ) : (
                    <button
                      onClick={stopCamera}
                      className="btn-outline py-2 px-3 text-xs font-bold text-red-400 border-red-500/30 hover:bg-red-500/10 flex items-center gap-1"
                    >
                      ⏹ Detener Cámara
                    </button>
                  )}
                </div>
              </div>

              {/* Visor de Cámara */}
              <div className="relative w-full rounded-2xl overflow-hidden bg-black/60 border border-white/10 min-h-[300px] flex items-center justify-center">
                <div id="qr-reader-container" className="w-full max-w-sm mx-auto" />

                {!isCameraActive && (
                  <div className="text-center p-8 space-y-3">
                    <div className="inline-flex h-16 w-16 items-center justify-center rounded-3xl bg-white/5 border border-white/10 text-3xl">
                      📷
                    </div>
                    <p className="text-xs text-slate-300 font-medium max-w-xs mx-auto">
                      Cámara inactiva. Presiona &quot;Iniciar Cámara&quot; para comenzar el escaneo automático en puerta.
                    </p>
                    <button
                      onClick={() => startCamera()}
                      className="btn-primary py-2 px-5 text-xs font-bold shadow-lg shadow-purple-600/40 inline-flex items-center gap-2"
                    >
                      Activar Cámara Trasera 📸
                    </button>
                  </div>
                )}

                {cameraError && (
                  <div className="absolute inset-0 bg-red-950/90 flex flex-col items-center justify-center p-6 text-center text-red-200">
                    <span className="text-3xl mb-2">⚠️</span>
                    <p className="text-sm font-bold">{cameraError}</p>
                    <button
                      onClick={() => startCamera()}
                      className="mt-4 px-4 py-1.5 bg-red-600 text-white rounded-xl text-xs font-bold"
                    >
                      Reintentar
                    </button>
                  </div>
                )}
              </div>

              {/* Opciones de Escáner: Auto-Resume y Sonido */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/10 text-xs">
                <label className="flex items-center gap-2 cursor-pointer select-none text-slate-300">
                  <input
                    type="checkbox"
                    checked={autoResume}
                    onChange={(e) => setAutoResume(e.target.checked)}
                    className="rounded bg-slate-800 border-white/20 text-purple-600 focus:ring-purple-500 h-4 w-4"
                  />
                  <span>
                    <strong>Pase Rápido Continuo:</strong> Reiniciar automáticamente en 3s para filas ágiles
                  </span>
                </label>

                {isProcessing && (
                  <span className="text-purple-400 font-bold flex items-center gap-1.5 text-xs animate-pulse">
                    <span className="h-2 w-2 rounded-full bg-purple-400" />
                    Validando código en el servidor...
                  </span>
                )}
              </div>
            </div>

            {/* TARJETA DE RESULTADO GRANDE CON ALTO CONTRASTE */}
            {result && (
              <div
                className={`rounded-3xl p-6 text-center space-y-4 border-2 transition-all shadow-2xl ${
                  result.status === "valid"
                    ? "bg-emerald-950/80 border-emerald-500 text-emerald-200 shadow-emerald-900/40"
                    : result.status === "already_redeemed"
                    ? "bg-amber-950/90 border-amber-500 text-amber-200 shadow-amber-900/50"
                    : "bg-red-950/90 border-red-500 text-red-200 shadow-red-900/50"
                }`}
              >
                <div className="text-4xl">
                  {result.status === "valid" ? "✅" : result.status === "already_redeemed" ? "⚠️" : "❌"}
                </div>

                <div>
                  <h3 className="text-2xl font-black uppercase tracking-wide">{result.message}</h3>
                  {result.status === "already_redeemed" && (
                    <p className="text-xs text-amber-300 font-bold mt-1">
                      ESTE TICKET YA FUE INGRESADO. NO PERMITIR SEGUNDO ACCESO.
                    </p>
                  )}
                </div>

                {result.ticketDetails && (
                  <div className="rounded-2xl bg-black/60 border border-white/10 p-5 text-left text-xs space-y-2.5 text-white max-w-lg mx-auto">
                    <div className="grid grid-cols-2 gap-3 pb-3 border-b border-white/10">
                      <div>
                        <span className="text-slate-400 block text-[10px] uppercase font-bold">Titular</span>
                        <strong className="text-sm font-black text-white">{result.ticketDetails.holder}</strong>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px] uppercase font-bold">Documento / Cédula</span>
                        <strong className="text-sm font-mono text-purple-300">
                          {result.ticketDetails.buyerDocument || "No registrado"}
                        </strong>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 pb-3 border-b border-white/10">
                      <div>
                        <span className="text-slate-400 block text-[10px] uppercase font-bold">Localidad / Zona</span>
                        <span
                          className="inline-block px-2.5 py-0.5 rounded-lg text-xs font-black text-white mt-1"
                          style={{ backgroundColor: result.ticketDetails.zoneColor || "#7c3aed" }}
                        >
                          {result.ticketDetails.zone}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px] uppercase font-bold">Silla Asignada</span>
                        <strong className="text-sm font-semibold text-white">{result.ticketDetails.seat}</strong>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-[11px] text-slate-300">
                      <div>
                        <span className="text-slate-400 block text-[10px] uppercase font-bold">Código Entrada</span>
                        <span className="font-mono font-bold text-amber-300">{result.ticketDetails.code}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px] uppercase font-bold">Tipo de Boleta</span>
                        {result.ticketDetails.ticketType === "minor" ? (
                          <span className="text-amber-400 font-bold">👶 Menor de Edad</span>
                        ) : (
                          <span className="text-slate-200">👤 Adulto / Regular</span>
                        )}
                      </div>
                    </div>

                    {result.ticketDetails.redeemedAt && (
                      <div className="mt-2 pt-2 border-t border-white/10 text-center text-[11px] text-slate-400">
                        Hora de Canje:{" "}
                        <strong className="text-white">
                          {new Date(result.ticketDetails.redeemedAt).toLocaleString("es-CO", {
                            timeZone: "America/Bogota",
                            hour: "2-digit",
                            minute: "2-digit",
                            second: "2-digit",
                          })}
                        </strong>
                      </div>
                    )}
                  </div>
                )}

                {/* Botón de Siguiente Boleta con Contador */}
                <div className="pt-2">
                  <button
                    onClick={() => {
                      if (resumeTimerRef.current) clearInterval(resumeTimerRef.current);
                      setResult(null);
                      setCountdown(null);
                      isCooldownRef.current = false;
                    }}
                    className="w-full max-w-sm mx-auto py-3 px-6 bg-white/20 hover:bg-white/30 rounded-2xl text-xs font-black text-white transition-all shadow-lg"
                  >
                    {countdown !== null && countdown > 0
                      ? `Siguiente Boleta (${countdown}s)... o presiona aquí ➡️`
                      : "Listo para Siguiente Boleta ➡️"}
                  </button>
                </div>
              </div>
            )}

            {/* ENTRADA MANUAL RÁPIDA POR CÓDIGO */}
            <div className="card p-5 bg-slate-900 border border-white/10 rounded-3xl">
              <h3 className="text-xs font-bold text-slate-300 mb-2 uppercase tracking-wide">
                Ingreso Manual Rápido (Si el código QR está deteriorado)
              </h3>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Ej: TB-48A1-92D3"
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value.toUpperCase())}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      handleValidateCode(manualCode);
                      setManualCode("");
                    }
                  }}
                  className="input font-mono uppercase text-sm tracking-wider flex-1"
                />
                <button
                  onClick={() => {
                    handleValidateCode(manualCode);
                    setManualCode("");
                  }}
                  disabled={!manualCode.trim() || isProcessing}
                  className="btn-outline shrink-0 font-bold text-xs px-5"
                >
                  Validar Código
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* PESTAÑA 2: BÚSQUEDA DE CONTINGENCIA POR CÉDULA / NOMBRE */}
        {/* ======================================================== */}
        {activeTab === "search" && (
          <div className="space-y-6">
            <div className="card p-6 bg-slate-900 border border-white/10 rounded-3xl space-y-4">
              <div>
                <h2 className="text-base font-black text-white flex items-center gap-2">
                  🔍 Búsqueda de Contingencia
                </h2>
                <p className="text-xs text-slate-400">
                  Útil si el asistente perdió su celular, no tiene batería o la pantalla está rota. Busca por cédula,
                  nombre o correo.
                </p>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Escribe número de cédula, nombre o correo del comprador..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleSearch();
                  }}
                  className="input flex-1 text-sm"
                />
                <button
                  onClick={handleSearch}
                  disabled={isSearching || !searchQuery.trim()}
                  className="btn-primary shrink-0 px-6 font-bold text-xs"
                >
                  {isSearching ? "Buscando..." : "Buscar Asistente"}
                </button>
              </div>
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
                            {isRedeemed ? "Ya Ingresada" : isCancelled ? "Cancelada" : "Activa / Por Ingresar"}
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
                            onClick={() => handleValidateCode(t.code)}
                            disabled={isProcessing}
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
        {/* PESTAÑA 3: AFORO Y MONITOREO DE INGRESOS EN VIVO */}
        {/* ======================================================== */}
        {activeTab === "stats" && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-black text-white flex items-center gap-2">
                  📊 Monitoreo de Aforo en Tiempo Real
                </h2>
                <p className="text-xs text-slate-400">
                  Control de ingresos para: <strong>{selectedFunction?.events?.name}</strong> (
                  {selectedFunction?.name})
                </p>
              </div>

              <button
                onClick={() => loadStats(selectedFunctionId)}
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
