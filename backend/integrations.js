const https = require('https');

function getSupabaseConfig() {
  const url = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const key = (process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_ANON_KEY || '').trim();
  return { url, key, enabled: Boolean(url && key && url.startsWith('https://')) };
}

function supabaseRequest(table, method = 'GET', payload = null, query = '', extraPrefer = '') {
  return new Promise((resolve) => {
    const cfg = getSupabaseConfig();
    if (!cfg.enabled) {
      return resolve({ ok: false, status: 500, error: 'Base de datos Supabase no configurada en variables de entorno.' });
    }

    try {
      const targetUrl = new URL(`${cfg.url}/rest/v1/${table}${query ? '?' + query : ''}`);
      const bodyStr = payload ? JSON.stringify(payload) : null;
      const headers = {
        'apikey': cfg.key,
        'Content-Type': 'application/json',
        'Prefer': extraPrefer || 'return=representation'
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
        res.on('data', chunk => { data += chunk; });
        res.on('end', () => {
          const ok = res.statusCode >= 200 && res.statusCode < 300;
          try {
            resolve({ ok, status: res.statusCode, data: data ? JSON.parse(data) : null });
          } catch (e) {
            resolve({ ok, status: res.statusCode, data });
          }
        });
      });

      req.on('error', (err) => resolve({ ok: false, status: 502, error: err.message }));
      req.setTimeout(8000, () => {
        req.destroy();
        resolve({ ok: false, status: 504, error: 'Supabase timeout' });
      });

      if (bodyStr) req.write(bodyStr);
      req.end();
    } catch (err) {
      resolve({ ok: false, status: 500, error: err.message });
    }
  });
}

function supabaseAuthRequest(endpoint, payload = null, query = '') {
  return new Promise((resolve) => {
    const cfg = getSupabaseConfig();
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
        res.on('data', chunk => { data += chunk; });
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

async function getAppSettings() {
  const res = await supabaseRequest('app_settings', 'GET', null, 'select=key,value');
  const map = {};
  if (res.ok && Array.isArray(res.data)) {
    res.data.forEach(row => { map[row.key] = row.value; });
  }
  return {
    nequi: {
      businessName: map.nequi_business_name || '',
      phoneNumber: map.nequi_phone || '',
      qrImage: map.nequi_qr_image || '',
      hasCustomQr: Boolean(map.nequi_qr_image),
      instructions: map.nequi_instructions || ''
    },
    prices: {
      pro: Number(map.plan_pro_cop) || 40000,
      elite: Number(map.plan_elite_cop) || 80000
    }
  };
}

async function upsertAppSetting(key, value) {
  return supabaseRequest(
    'app_settings',
    'POST',
    { key, value: String(value ?? ''), updated_at: new Date().toISOString() },
    'on_conflict=key',
    'return=representation,resolution=merge-duplicates'
  );
}

module.exports = {
  getSupabaseConfig,
  supabaseRequest,
  supabaseAuthRequest,
  getAppSettings,
  upsertAppSetting
};
