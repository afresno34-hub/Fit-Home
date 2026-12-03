const https = require('https');

// ================= SUPABASE REST INTEGRATION (ZERO DEPENDENCIES) =================
function getSupabaseConfig(configObj = {}) {
  const url = (process.env.SUPABASE_URL || configObj.supabaseUrl || '').trim().replace(/\/+$/, '');
  const key = (process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_ANON_KEY || configObj.supabaseKey || '').trim();
  return { url, key, enabled: Boolean(url && key && url.startsWith('https://')) };
}

function supabaseRequest(configObj, table, method = 'GET', payload = null, query = '') {
  return new Promise((resolve) => {
    const cfg = getSupabaseConfig(configObj);
    if (!cfg.enabled) return resolve({ ok: false, skipped: true });

    try {
      const targetUrl = new URL(`${cfg.url}/rest/v1/${table}${query ? '?' + query : ''}`);
      const bodyStr = payload ? JSON.stringify(payload) : null;
      const headers = {
        'apikey': cfg.key,
        'Content-Type': 'application/json',
        'Prefer': 'return=representation,resolution=merge-duplicates'
      };
      if (cfg.key.startsWith('eyJ')) {
        headers['Authorization'] = `Bearer ${cfg.key}`;
      }
      if (bodyStr) {
        headers['Content-Length'] = Buffer.byteLength(bodyStr);
      }

      const req = https.request({
        hostname: targetUrl.hostname,
        port: 443,
        path: targetUrl.pathname + targetUrl.search,
        method,
        headers
      }, (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          const ok = res.statusCode >= 200 && res.statusCode < 300;
          try {
            resolve({ ok, status: res.statusCode, data: data ? JSON.parse(data) : null });
          } catch (e) {
            resolve({ ok, status: res.statusCode, data });
          }
        });
      });
      req.on('error', (err) => resolve({ ok: false, error: err.message }));
      req.setTimeout(6000, () => {
        req.destroy();
        resolve({ ok: false, error: 'Supabase timeout' });
      });
      if (bodyStr) req.write(bodyStr);
      req.end();
    } catch (err) {
      resolve({ ok: false, error: err.message });
    }
  });
}

// ================= SUPABASE AUTH (CORREOS DE CONFIRMACIÓN REALES) =================
function supabaseAuthRequest(configObj, endpoint, payload = null, query = '') {
  return new Promise((resolve) => {
    const cfg = getSupabaseConfig(configObj);
    if (!cfg.enabled) return resolve({ ok: false, skipped: true });

    try {
      const targetUrl = new URL(`${cfg.url}/auth/v1/${endpoint}${query ? '?' + query : ''}`);
      const bodyStr = payload ? JSON.stringify(payload) : null;
      const headers = {
        'apikey': cfg.key,
        'Content-Type': 'application/json'
      };
      if (cfg.key.startsWith('eyJ')) {
        headers['Authorization'] = `Bearer ${cfg.key}`;
      }
      if (bodyStr) {
        headers['Content-Length'] = Buffer.byteLength(bodyStr);
      }

      const req = https.request({
        hostname: targetUrl.hostname,
        port: 443,
        path: targetUrl.pathname + targetUrl.search,
        method: 'POST',
        headers
      }, (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          const ok = res.statusCode >= 200 && res.statusCode < 300;
          try {
            resolve({ ok, status: res.statusCode, data: data ? JSON.parse(data) : null });
          } catch (e) {
            resolve({ ok, status: res.statusCode, data });
          }
        });
      });
      req.on('error', (err) => resolve({ ok: false, error: err.message }));
      req.setTimeout(8000, () => {
        req.destroy();
        resolve({ ok: false, error: 'Supabase Auth timeout' });
      });
      if (bodyStr) req.write(bodyStr);
      req.end();
    } catch (err) {
      resolve({ ok: false, error: err.message });
    }
  });
}

// ================= NEQUI PARA NEGOCIOS (QR EMPRESARIAL COLOMBIA) =================
function getNequiConfig(configObj = {}) {
  const businessName = (process.env.NEQUI_BUSINESS_NAME || configObj.nequiBusinessName || 'FitHome IA · Nequi Negocios').trim();
  const phoneNumber = (process.env.NEQUI_PHONE || configObj.nequiPhone || '300 000 0000').trim();
  const qrImage = (process.env.NEQUI_QR_IMAGE || configObj.nequiQrImage || '').trim();
  const instructions = (configObj.nequiInstructions || 'Escanea el código QR desde tu app Nequi (Negocios), realiza el pago exacto en COP y adjunta el número de comprobante o captura.').trim();
  return {
    businessName,
    phoneNumber,
    qrImage,
    hasCustomQr: Boolean(qrImage),
    instructions
  };
}

function getPlanAmountCOP(plan) {
  if (plan === 'elite') return 80000;
  if (plan === 'pro') return 40000;
  return 0;
}

module.exports = {
  getSupabaseConfig,
  supabaseRequest,
  supabaseAuthRequest,
  getNequiConfig,
  getPlanAmountCOP
};
