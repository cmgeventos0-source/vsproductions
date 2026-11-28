"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { redeemTicketPublicAction } from "@/app/actions-admission";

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

type QRScannerProps = {
  selectedFunctionId?: string;
  onResult?: (result: ScanResult) => void;
  className?: string;
  hideHeader?: boolean;
};

export function QRScanner({
  selectedFunctionId,
  onResult,
  className = "",
  hideHeader = false,
}: QRScannerProps) {
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameras, setCameras] = useState<Array<{ id: string; label: string }>>(
    []
  );
  const [selectedCameraId, setSelectedCameraId] = useState<string>("");
  const [autoResume, setAutoResume] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [lastScannedCode, setLastScannedCode] = useState<string>("");
  const [result, setResult] = useState<ScanResult | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [manualCode, setManualCode] = useState("");
  const [showManual, setShowManual] = useState(false);

  const html5QrCodeRef = useRef<any>(null);
  const isCooldownRef = useRef(false);
  const resumeTimerRef = useRef<any>(null);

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
          osc.type = "sine";
          osc.frequency.setValueAtTime(880, ctx.currentTime);
          osc.frequency.setValueAtTime(1320, ctx.currentTime + 0.08);
          gain.gain.setValueAtTime(0.35, ctx.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.3);
          osc.start(ctx.currentTime);
          osc.stop(ctx.currentTime + 0.3);
        } else {
          osc.type = "sawtooth";
          osc.frequency.setValueAtTime(220, ctx.currentTime);
          osc.frequency.setValueAtTime(140, ctx.currentTime + 0.12);
          gain.gain.setValueAtTime(0.5, ctx.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.45);
          osc.start(ctx.currentTime);
          osc.stop(ctx.currentTime + 0.45);
        }
      }
    } catch {}

    if (typeof navigator !== "undefined" && navigator.vibrate) {
      try {
        if (type === "valid") {
          navigator.vibrate(120);
        } else {
          navigator.vibrate([250, 100, 250]);
        }
      } catch {}
    }
  }

  const handleValidateCode = useCallback(
    async (codeToValidate: string) => {
      const cleanCode = codeToValidate.trim().toUpperCase();
      if (!cleanCode || isProcessing || isCooldownRef.current) return;

      setIsProcessing(true);
      isCooldownRef.current = true;
      setLastScannedCode(cleanCode);

      try {
        const res = await redeemTicketPublicAction(
          cleanCode,
          selectedFunctionId || undefined
        );
        const scanRes = res as ScanResult;
        setResult(scanRes);
        onResult?.(scanRes);
        playFeedback(scanRes.status);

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
    [isProcessing, selectedFunctionId, autoResume, onResult]
  );

  const startCamera = useCallback(async (cameraIdToUse?: string) => {
    setCameraError(null);
    try {
      const { Html5Qrcode } = await import("html5-qrcode");

      if (html5QrCodeRef.current) {
        try {
          await html5QrCodeRef.current.stop();
        } catch {}
      }

      const devices = await Html5Qrcode.getCameras();
      if (!devices || devices.length === 0) {
        setCameraError(
          "No se encontraron cámaras disponibles en este dispositivo."
        );
        return;
      }

      setCameras(
        devices.map((d) => ({ id: d.id, label: d.label || `Cámara ${d.id.slice(0, 4)}` }))
      );

      let chosenId = cameraIdToUse || selectedCameraId;
      if (!chosenId) {
        const backCamera = devices.find((d) =>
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
        (decodedText: string) => {
          handleValidateCode(decodedText);
        },
        () => {}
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

  const stopCamera = useCallback(async () => {
    if (html5QrCodeRef.current) {
      try {
        await html5QrCodeRef.current.stop();
        html5QrCodeRef.current.clear();
      } catch {}
      html5QrCodeRef.current = null;
    }
    setIsCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      if (resumeTimerRef.current) clearInterval(resumeTimerRef.current);
      if (html5QrCodeRef.current) {
        html5QrCodeRef.current.stop().catch(() => {});
      }
    };
  }, []);

  return (
    <div
      className={`${hideHeader ? "" : "min-h-screen"} bg-slate-950 text-slate-100 pb-safe ${className}`}
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      {/* Header compacto para móvil */}
      {!hideHeader && (
        <header className="border-b border-white/10 bg-slate-900/80 backdrop-blur sticky top-0 z-30 px-4 py-3">
          <div className="max-w-4xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h1 className="text-base font-black flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
                Control de Ingreso
              </h1>
              <p className="text-[10px] text-slate-400 leading-tight">
                Escáner QR para ingreso en puerta
              </p>
            </div>
          </div>
        </header>
      )}

      <div className="max-w-4xl mx-auto px-4 mt-4 space-y-4">
        {/* ====================== CAMARA (PANEL PRINCIPAL) ====================== */}
        <div className="card relative overflow-hidden bg-slate-900 border border-white/10 rounded-2xl">
          {/* Header de la cámara */}
          <div className="absolute top-4 left-4 right-4 flex justify-between items-start z-10 px-2">
            <div>
              <h2 className="text-sm font-bold text-white flex items-center gap-1.5">
                Lector QR
                {isCameraActive && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-medium">
                    EN VIVO
                  </span>
                )}
              </h2>
              <p className="text-[10px] text-slate-400 mt-0.5">
                Apunta la cámara trasera al código QR de la boleta
              </p>
            </div>

            <div className="flex gap-1.5">
              {cameras.length > 1 && isCameraActive && (
                <select
                  value={selectedCameraId}
                  onChange={(e) => {
                    setSelectedCameraId(e.target.value);
                    startCamera(e.target.value);
                  }}
                  className="bg-slate-800 text-[10px] border border-white/10 rounded-lg px-2 py-1.5 text-white"
                >
                  {cameras.map((c) => (
                    <option key={c.id} value={c.id}>{c.label}</option>
                  ))}
                </select>
              )}

              {!isCameraActive ? (
                <button
                  onClick={() => startCamera()}
                  className="btn-primary py-2 px-3 text-xs font-bold shadow-lg shadow-purple-600/30 flex items-center justify-center gap-1.5"
                >
                  ▶ Cámara
                </button>
              ) : (
                <button
                  onClick={stopCamera}
                  className="btn-outline py-2 px-3 text-xs font-bold text-red-400 border-red-500/30 hover:bg-red-500/10 flex items-center gap-1"
                >
                  ⏹
                </button>
              )}
            </div>
          </div>

          {/* Visor de cámara */}
          <div className="relative w-full aspect-video bg-black/60 border border-white/10 min-h-[300px] flex items-center justify-center overflow-hidden">
            <div id="qr-reader-container" className="w-full max-w-md mx-auto" />

            {!isCameraActive && (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-4 space-y-3">
                <div className="inline-flex h-20 w-20 items-center justify-center rounded-2xl bg-white/5 border border-white/10 text-4xl">
                  📷
                </div>
                <p className="text-[11px] text-slate-300 font-medium max-w-xs mx-auto">
                  Cámara inactiva. Presiona "Cámara" para comenzar.
                </p>
                <button
                  onClick={() => startCamera()}
                  className="btn-primary py-2 px-6 text-xs font-bold shadow-lg shadow-purple-600/40 inline-flex items-center gap-2"
                >
                  Activar Cámara Trasera 📸
                </button>
              </div>
            )}

            {cameraError && (
              <div className="absolute inset-0 bg-red-950/90 flex flex-col items-center justify-center p-4 text-center text-red-200">
                <span className="text-4xl mb-2">⚠️</span>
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

          {/* Opciones de escáner */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 px-3 pb-2 border-t border-white/10 text-[10px]">
            <label className="flex items-center gap-1.5 cursor-pointer select-none text-slate-300">
              <input
                type="checkbox"
                checked={autoResume}
                onChange={(e) => setAutoResume(e.target.checked)}
                className="rounded bg-slate-800 border-white/20 text-purple-600 focus:ring-purple-500 h-4 w-4"
              />
              <span className="text-xs">
                <strong>Pase Rápido:</strong> 3s auto
              </span>
            </label>

            {isProcessing && (
              <span className="text-purple-400 font-bold flex items-center gap-1 text-[10px] animate-pulse">
                <span className="h-2 w-2 rounded-full bg-purple-400" />
                Validando...
              </span>
            )}
          </div>
        </div>

        {result && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:p-6"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                if (resumeTimerRef.current) clearInterval(resumeTimerRef.current);
                setResult(null);
                setCountdown(null);
                isCooldownRef.current = false;
              }
            }}
          >
            <div
              className={`w-full max-w-sm rounded-3xl p-5 text-center space-y-4 border-2 shadow-2xl ${
                result.status === "valid"
                  ? "bg-emerald-950/90 border-emerald-500 text-emerald-200 shadow-emerald-900/40"
                  : result.status === "already_redeemed"
                  ? "bg-amber-950/90 border-amber-500 text-amber-200 shadow-amber-900/50"
                  : "bg-red-950/90 border-red-500 text-red-200 shadow-red-900/50"
              }`}
            >
              <div className="text-5xl mb-1">
                {result.status === "valid" ? "✅" : result.status === "already_redeemed" ? "⚠️" : "❌"}
              </div>

              <h3 className="text-xl font-black uppercase tracking-wide mb-1">{result.message}</h3>
              {result.status === "already_redeemed" && (
                <p className="text-[10px] text-amber-300 font-bold">
                  ESTE TICKET YA FUE INGRESADO.
                </p>
              )}

              {result.ticketDetails && (
                <div className="rounded-xl bg-black/50 border border-white/10 p-3 text-left text-[10px] space-y-2 text-white">
                  <div className="grid grid-cols-2 gap-2 pb-2 border-b border-white/10">
                    <div>
                      <span className="text-slate-400 block text-[9px] uppercase font-bold">Titular</span>
                      <strong className="text-sm font-black text-white">{result.ticketDetails.holder}</strong>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[9px] uppercase font-bold">Documento</span>
                      <strong className="text-sm font-mono text-purple-300">
                        {result.ticketDetails.buyerDocument || "No registrado"}
                      </strong>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pb-2 border-b border-white/10">
                    <div>
                      <span className="text-slate-400 block text-[9px] uppercase font-bold">Zona</span>
                      <span
                        className="inline-block px-2 py-0.5 rounded text-[9px] font-black text-white mt-1"
                        style={{ backgroundColor: result.ticketDetails.zoneColor || "#7c3aed" }}
                      >
                        {result.ticketDetails.zone}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[9px] uppercase font-bold">Silla</span>
                      <strong className="text-sm font-semibold text-white">{result.ticketDetails.seat}</strong>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[9px] text-slate-300">
                    <div>
                      <span className="text-slate-400 block text-[9px] uppercase font-bold">Código</span>
                      <span className="font-mono font-bold text-amber-300">{result.ticketDetails.code}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[9px] uppercase font-bold">Tipo</span>
                      {result.ticketDetails.ticketType === "minor" ? (
                        <span className="text-amber-400 font-bold">👶 Menor</span>
                      ) : (
                        <span className="text-slate-200">👤 Adulto</span>
                      )}
                    </div>
                  </div>

                  {result.ticketDetails.redeemedAt && (
                    <div className="mt-1 pt-1 border-t border-white/10 text-center text-[9px] text-slate-400">
                      Canje:{" "}
                      <strong className="text-white">
                        {new Date(result.ticketDetails.redeemedAt).toLocaleString("es-CO", {
                          timeZone: "America/Bogota",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </strong>
                    </div>
                  )}
                </div>
              )}

              <div className="pt-2">
                <button
                  onClick={() => {
                    if (resumeTimerRef.current) clearInterval(resumeTimerRef.current);
                    setResult(null);
                    setCountdown(null);
                    isCooldownRef.current = false;
                  }}
                  className="w-full py-3 px-6 bg-white/20 hover:bg-white/30 rounded-2xl text-xs font-black text-white transition-all shadow-lg"
                >
                  {countdown !== null && countdown > 0
                    ? `Siguiente (${countdown}s)...`
                    : "Siguiente Boleta ➡️"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ====================== ENTRADA MANUAL (BOTTOM) ====================== */}
        <div
          className={`card p-3 bg-slate-900 border border-white/10 rounded-2xl ${
            showManual ? "" : "hidden sm:block"
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wide">
              Ingreso Manual
            </h3>
            <button
              onClick={() => setShowManual(!showManual)}
              className="text-[10px] text-purple-400 font-bold hover:text-purple-300"
            >
              {showManual ? "Ocultar" : "Mostrar"}
            </button>
          </div>
          {showManual && (
            <div className="flex gap-1.5">
              <input
                type="text"
                placeholder="TB-XXXX"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value.toUpperCase())}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    handleValidateCode(manualCode);
                    setManualCode("");
                  }
                }}
                className="input font-mono uppercase text-xs tracking-wider flex-1 px-3 py-2"
              />
              <button
                onClick={() => {
                  handleValidateCode(manualCode);
                  setManualCode("");
                }}
                disabled={!manualCode.trim() || isProcessing}
                className="btn-outline shrink-0 font-bold text-xs px-4 py-2"
              >
                Validar
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}