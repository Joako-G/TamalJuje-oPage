import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const jsonHeaders = { "Content-Type": "application/json", "Cache-Control": "no-store" };
const allowedOrigins = (Deno.env.get("ALLOWED_ORIGINS") ?? "")
  .split(",").map((origin) => origin.trim()).filter(Boolean);

function isAllowedOrigin(origin: string | null) {
  if (!origin) return true;
  try {
    const url = new URL(origin);
    return (url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)) ||
      (url.protocol === "https:" && (allowedOrigins.includes(origin) || url.hostname.endsWith(".vercel.app")));
  } catch { return false; }
}

function cors(origin: string | null) {
  return { ...jsonHeaders, "Access-Control-Allow-Origin": origin && isAllowedOrigin(origin) ? origin : "null", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS", Vary: "Origin" };
}

function response(status: number, body: unknown, origin: string | null) {
  return new Response(JSON.stringify(body), { status, headers: cors(origin) });
}

Deno.serve(async (request) => {
  const origin = request.headers.get("origin");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(origin) });
  if (request.method !== "POST") return response(405, { error: "Método no permitido" }, origin);
  if (!isAllowedOrigin(origin)) return response(403, { error: "Origen no permitido" }, origin);
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 50_000) return response(413, { error: "Solicitud demasiado grande" }, origin);

  try {
    const body = await request.json();
    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !serviceKey) throw new Error("Configuración del servidor incompleta");
    const client = createClient(url, serviceKey, { auth: { persistSession: false } });
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
    const bytes = new TextEncoder().encode(`${ip}:${serviceKey.slice(-24)}`);
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    const fingerprint = Array.from(new Uint8Array(digest)).map((value) => value.toString(16).padStart(2, "0")).join("");
    const { data: allowed, error: rateError } = await client.rpc("consume_public_reservation_rate_limit", { p_fingerprint: fingerprint, p_limit: 10 });
    if (rateError) throw rateError;
    if (!allowed) return response(429, { error: "Demasiados intentos. Esperá unos minutos." }, origin);
    const { data, error } = await client.rpc("create_web_reservation", {
      p_idempotency_key: body.idempotency_key,
      p_customer_name: body.customer_name,
      p_customer_lastname: body.customer_lastname,
      p_customer_phone_e164: body.customer_phone_e164,
      p_whatsapp_consent: body.whatsapp_consent,
      p_notes: body.notes ?? "",
      p_items: body.items,
    });
    if (error) return response(400, { error: error.message }, origin);
    return response(201, { order: data }, origin);
  } catch (error) {
    console.error("create-web-reservation failed", error instanceof Error ? error.message : "unknown");
    return response(500, { error: "No pudimos registrar la reserva. Intentá nuevamente." }, origin);
  }
});
