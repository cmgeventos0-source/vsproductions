import QRCode from "qrcode";

export interface TicketRenderData {
  id?: string;
  code: string;
  status?: string | null;
  holder_name?: string | null;
  eventName: string;
  functionName?: string | null;
  startsAt?: string | null;
  imageUrl?: string | null;
  zoneName?: string | null;
  seatLabel?: string | null;
  orderId?: string | null;
  customerName?: string | null;
}

export async function generateQrDataUrl(code: string): Promise<string> {
  return QRCode.toDataURL(code, {
    width: 240,
    margin: 1,
    color: {
      dark: "#000000",
      light: "#ffffff",
    },
  });
}

export async function getQrImageUrl(code: string, baseUrl?: string): Promise<string> {
  const origin = baseUrl || process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_SITE_URL || 'https://vsproductions.vercel.app';
  return `${origin}/api/ticket/qr?code=${encodeURIComponent(code)}`;
}

export async function renderTicketCardHtml(ticket: TicketRenderData, forEmail = false, baseUrl?: string): Promise<string> {
  let qrDataUrl: string;
  if (forEmail) {
    qrDataUrl = await getQrImageUrl(ticket.code, baseUrl);
  } else {
    qrDataUrl = await generateQrDataUrl(ticket.code);
  }

  const holder = ticket.holder_name || ticket.customerName || "Asistente";
  const zone = ticket.zoneName || "General";
  const seat = ticket.seatLabel || "Ingreso Libre";
  const statusText = ticket.status === "used" ? "Usada" : "Activa";
  const statusColor = ticket.status === "used" ? "#f59e0b" : "#10b981";
  const dateStr = ticket.startsAt
    ? new Date(ticket.startsAt).toLocaleString("es-CO", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "Fecha por confirmar";

  const bannerBg = ticket.imageUrl
    ? `background-image: linear-gradient(to bottom, rgba(19, 22, 36, 0.35), rgba(19, 22, 36, 0.96)), url('${ticket.imageUrl}'); background-size: cover; background-position: center;`
    : `background: linear-gradient(135deg, #2e1065 0%, #131624 100%);`;

  return `
    <div style="max-width: 380px; margin: 0 auto 24px auto; background-color: #131624; border-radius: 20px; overflow: hidden; border: 1px solid #262b40; font-family: Arial, Helvetica, sans-serif; color: #ffffff; box-shadow: 0 12px 30px rgba(0,0,0,0.45);">
      <!-- Banner -->
      <div style="${bannerBg} padding: 28px 20px 18px 20px; text-align: left;">
        <div style="margin-bottom: 10px;">
          <span style="display: inline-block; background-color: rgba(236, 72, 153, 0.25); color: #f472b6; border: 1px solid rgba(236, 72, 153, 0.45); font-size: 11px; font-weight: bold; padding: 3px 10px; border-radius: 999px; text-transform: uppercase; margin-right: 6px;">${zone}</span>
          <span style="display: inline-block; background-color: rgba(139, 92, 246, 0.25); color: #c4b5fd; border: 1px solid rgba(139, 92, 246, 0.45); font-size: 11px; font-weight: bold; padding: 3px 10px; border-radius: 999px; text-transform: uppercase;">BOLETA DIGITAL</span>
        </div>
        <h2 style="margin: 0 0 4px 0; font-size: 20px; font-weight: 800; letter-spacing: 0.4px; color: #ffffff; text-transform: uppercase;">${ticket.eventName}</h2>
        <p style="margin: 0; font-size: 12px; color: #cbd5e1;">${dateStr}</p>
      </div>

      <!-- Info Grid -->
      <div style="padding: 16px 20px;">
        <div style="background-color: #1a1e30; border: 1px solid #262b40; border-radius: 14px; padding: 14px 16px;">
          <table style="width: 100%; border-collapse: collapse;">
            <tr>
              <td style="width: 50%; padding-bottom: 12px; vertical-align: top;">
                <div style="font-size: 11px; color: #94a3b8; margin-bottom: 2px;">Titular</div>
                <div style="font-size: 13px; font-weight: bold; color: #ffffff;">${holder}</div>
              </td>
              <td style="width: 50%; padding-bottom: 12px; vertical-align: top;">
                <div style="font-size: 11px; color: #94a3b8; margin-bottom: 2px;">Ubicación / Silla</div>
                <div style="font-size: 13px; font-weight: bold; color: #ec4899;">${seat}</div>
              </td>
            </tr>
            <tr>
              <td style="width: 50%; vertical-align: top;">
                <div style="font-size: 11px; color: #94a3b8; margin-bottom: 2px;">Código Boleta</div>
                <div style="font-size: 12px; font-family: monospace; color: #cbd5e1;">${ticket.code}</div>
              </td>
              <td style="width: 50%; vertical-align: top;">
                <div style="font-size: 11px; color: #94a3b8; margin-bottom: 2px;">Estado</div>
                <div style="font-size: 13px; font-weight: bold; color: ${statusColor};">● ${statusText}</div>
              </td>
            </tr>
          </table>
        </div>
      </div>

      <!-- QR Box -->
      <div style="padding: 0 20px 22px 20px;">
        <div style="background-color: #ffffff; border-radius: 16px; padding: 18px; text-align: center;">
          <img src="${qrDataUrl}" alt="QR ${ticket.code}" style="width: 190px; height: 190px; display: block; margin: 0 auto;" />
          <p style="margin: 10px 0 0 0; font-size: 11px; color: #64748b;">Presenta este código QR en la entrada del evento</p>
        </div>
      </div>
      ${!forEmail && ticket.orderId ? `<div style="text-align: center; padding-bottom: 14px; font-size: 11px; color: #64748b;">Orden: ${ticket.orderId.substring(0, 8).toUpperCase()}</div>` : ""}
    </div>
  `;
}