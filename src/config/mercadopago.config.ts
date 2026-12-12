/**
 * Mercado Pago Configuration Module
 *
 * Lee las credenciales desde:
 * 1. Variables de entorno (para producción/CI)
 * 2. Archivo de configuración local (para desarrollo)
 * 3. Defaults de prueba (fallback)
 *
 * Esto evita tener que editar .env cada vez.
 */

import fs from 'fs';
import path from 'path';

export interface MercadoPagoConfig {
  accessToken: string;
  publicKey?: string;
  env: 'sandbox' | 'production';
  webhookSecret: string;
  webhookUrl?: string;
}

const CONFIG_FILE = path.join(process.cwd(), 'config', 'mercadopago.json');
const SCHEMA_VERSION = 1;

/**
 * Carga la configuración desde archivo local (config/mercadopago.json)
 * Este archivo NO se sube a git (ver .gitignore)
 */
function loadFromFile(): Partial<MercadoPagoConfig> | null {
  try {
    if (!fs.existsSync(CONFIG_FILE)) {
      return null;
    }
    const content = fs.readFileSync(CONFIG_FILE, 'utf-8');
    const parsed = JSON.parse(content);

    // Validar versión del schema
    if (parsed.schemaVersion !== SCHEMA_VERSION) {
      console.warn(`[MP Config] Schema version mismatch. Expected ${SCHEMA_VERSION}, got ${parsed.schemaVersion}`);
      return null;
    }

    return parsed.config || null;
  } catch (error) {
    console.error('[MP Config] Error reading config file:', error);
    return null;
  }
}

/**
 * Obtiene la configuración final combinando:
 * 1. Archivo local (config/mercadopago.json) - prioridad alta para desarrollo
 * 2. Variables de entorno - prioridad para producción/CI
 * 3. Defaults de prueba
 */
export function getMercadoPagoConfig(): MercadoPagoConfig {
  const fileConfig = loadFromFile();
  const envConfig = {
    accessToken: process.env.MP_ACCESS_TOKEN,
    publicKey: process.env.MP_PUBLIC_KEY,
    env: (process.env.MP_ENV as 'sandbox' | 'production') || 'sandbox',
    webhookSecret: process.env.MP_WEBHOOK_SECRET,
    webhookUrl: process.env.MP_WEBHOOK_URL,
  };

  // Combinar: file config > env config > defaults
  const config: MercadoPagoConfig = {
    accessToken: fileConfig?.accessToken || envConfig.accessToken || '',
    publicKey: fileConfig?.publicKey || envConfig.publicKey,
    env: fileConfig?.env || envConfig.env || 'sandbox',
    webhookSecret: fileConfig?.webhookSecret || envConfig.webhookSecret || '',
    webhookUrl: fileConfig?.webhookUrl || envConfig.webhookUrl,
  };

  return config;
}

/**
 * Valida que la configuración tenga los campos requeridos
 */
export function validateMercadoPagoConfig(config: MercadoPagoConfig): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (!config.accessToken) {
    errors.push('MP_ACCESS_TOKEN (accessToken) es requerido');
  } else if (!config.accessToken.startsWith('APP_USR_') && !config.accessToken.startsWith('TEST-')) {
    errors.push('MP_ACCESS_TOKEN debe empezar con APP_USR_ o TEST-');
  }

  if (!config.webhookSecret) {
    errors.push('MP_WEBHOOK_SECRET (webhookSecret) es requerido');
  } else if (!config.webhookSecret.startsWith('whsec_')) {
    errors.push('MP_WEBHOOK_SECRET debe empezar con whsec_');
  }

  if (!['sandbox', 'production'].includes(config.env)) {
    errors.push('MP_ENV debe ser "sandbox" o "production"');
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Guarda la configuración en el archivo local (config/mercadopago.json)
 * Útil para un script de setup interactivo
 */
export function saveMercadoPagoConfig(config: MercadoPagoConfig): void {
  try {
    const dir = path.dirname(CONFIG_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    const data = {
      schemaVersion: SCHEMA_VERSION,
      config,
      updatedAt: new Date().toISOString(),
    };

    fs.writeFileSync(CONFIG_FILE, JSON.stringify(data, null, 2));
    console.log(`[MP Config] Configuración guardada en ${CONFIG_FILE}`);
  } catch (error) {
    console.error('[MP Config] Error guardando configuración:', error);
    throw error;
  }
}

/**
 * Configuración de prueba (para desarrollo rápido sin credenciales reales)
 */
export const TEST_CONFIG: MercadoPagoConfig = {
  accessToken: 'TEST-0000000000000000-000000-00000000-00000000-000000000000',
  publicKey: 'TEST-0000000000000000-000000-00000000-00000000-000000000000',
  env: 'sandbox',
  webhookSecret: 'whsec_0000000000000000000000000000000000000000',
  webhookUrl: 'http://localhost:3001/api/payments/mercadopago/webhook',
};

/**
 * Obtiene configuración con validación (lanza error si inválida en producción)
 */
export function getValidatedMercadoPagoConfig(): MercadoPagoConfig {
  const config = getMercadoPagoConfig();
  const { valid, errors } = validateMercadoPagoConfig(config);

  if (!valid) {
    const errorMsg = [
      '❌ Configuración de Mercado Pago inválida:',
      ...errors.map(e => `  - ${e}`),
      '',
      '💡 Opciones para configurar:',
      '  1. Edita config/mercadopago.json (desarrollo local)',
      '  2. Define variables de entorno MP_* en .env.local (producción)',
      '  3. Ejecuta: npm run config:mp (script interactivo)',
    ].join('\n');

    if (process.env.NODE_ENV === 'production') {
      throw new Error(errorMsg);
    }

    console.warn(errorMsg);
    console.warn('[MP Config] Usando configuración de TEST por defecto...');
    return TEST_CONFIG;
  }

  return config;
}

// Export singleton para uso fácil
export const mpConfig = getValidatedMercadoPagoConfig();