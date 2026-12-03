const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {
  getSupabaseConfig,
  supabaseRequest,
  supabaseAuthRequest,
  getNequiConfig,
  getPlanAmountCOP
} = require('./backend/integrations');

const ADMIN_ACCOUNT = {
  id: 'adm_001',
  name: 'Administrador FitHome IA',
  email: 'admin@fithome.ia',
  password: process.env.FITHOME_ADMIN_PASSWORD || 'admin123',
  role: 'admin',
  plan: 'elite'
};

const PORT = parseInt(process.env.PORT, 10) || 8080;
const PUBLIC_DIR = __dirname;
const DATA_DIR = path.join(__dirname, 'backend', 'data');
const AUDIO_CACHE_DIR = path.join(__dirname, 'assets', 'audio_cache');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(AUDIO_CACHE_DIR)) {
  fs.mkdirSync(AUDIO_CACHE_DIR, { recursive: true });
}

function getRequestOrigin(req) {
  if (req.headers.origin) return req.headers.origin;
  const proto = (req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
  const host = req.headers['x-forwarded-host'] || req.headers.host || ('localhost:' + PORT);
  return `${proto}://${host}`;
}

// Configuración de Voces Oficiales ElevenLabs
const ELEVENLABS_VOICES = {
  alex: {
    id: 'ojGau167OE7nUATM1xDa',
    name: 'Marto',
    gender: 'male',
    role: 'Entrenador de Fuerza & Biomecánica',
    url: 'https://elevenlabs.io/voices/ojGau167OE7nUATM1xDa',
    description: 'Voz masculina mexicana cálida, profesional y motivadora (ElevenLabs)'
  },
  elena: {
    id: 'lfqEVcJajtKrb24tqe31',
    name: 'Marilyn',
    gender: 'female',
    role: 'Especialista en Fisioterapia & Rehabilitación',
    url: 'https://elevenlabs.io/voices/lfqEVcJajtKrb24tqe31',
    description: 'Voz femenina mexicana tranquila, empática y natural (ElevenLabs)'
  }
};

function getElevenLabsKey() {
  let key = process.env.ELEVENLABS_API_KEY ? process.env.ELEVENLABS_API_KEY.trim() : '';
  if (!key) {
    const config = readJsonFile('config.json', {});
    key = config.elevenlabsApiKey ? config.elevenlabsApiKey.trim() : '';
  }
  // Ignorar URLs pegadas por error en lugar de API keys
  if (key.startsWith('http://') || key.startsWith('https://')) {
    return '';
  }
  return key;
}

const MIME_TYPES = {
  '.html': 'text/html; charset=UTF-8',
  '.js': 'application/javascript; charset=UTF-8',
  '.css': 'text/css; charset=UTF-8',
  '.json': 'application/json; charset=UTF-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.pdf': 'application/pdf'
};

function readJsonFile(filename, defaultValue = []) {
  const filePath = path.join(DATA_DIR, filename);
  try {
    if (!fs.existsSync(filePath)) return defaultValue;
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    console.error('Error reading ' + filename + ':', err.message);
    return defaultValue;
  }
}

function writeJsonFile(filename, data) {
  const filePath = path.join(DATA_DIR, filename);
  try {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
    return true;
  } catch (err) {
    console.error('Error writing ' + filename + ':', err.message);
    return false;
  }
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
      if (body.length > 5 * 1024 * 1024) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch (e) {
        resolve({});
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, data, extraHeaders = {}) {
  res.writeHead(statusCode, Object.assign({
    'Content-Type': 'application/json; charset=UTF-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization'
  }, extraHeaders));
  res.end(JSON.stringify(data));
}

// ================= SISTEMA DE COOKIES FIRMADAS (HttpOnly · HMAC-SHA256) =================
const SESSION_COOKIE_NAME = 'fithome_session';
const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 7; // 7 días
const SESSION_SECRET = process.env.SESSION_SECRET ||
  crypto.createHash('sha256').update('fithome-ia-cookie-secret-' + ADMIN_ACCOUNT.password).digest('hex');

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  header.split(';').forEach(pair => {
    const idx = pair.indexOf('=');
    if (idx > 0) {
      const k = pair.slice(0, idx).trim();
      const v = pair.slice(idx + 1).trim();
      out[k] = decodeURIComponent(v);
    }
  });
  return out;
}

function signSessionToken(user) {
  const payload = {
    id: user.id,
    name: user.name || 'Atleta FitHome',
    email: (user.email || '').toLowerCase(),
    role: user.role || 'athlete',
    plan: user.plan || 'free',
    verified: Boolean(user.verified),
    exp: Date.now() + SESSION_MAX_AGE_SEC * 1000
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!payload.exp || payload.exp < Date.now()) return null;
    return payload;
  } catch (e) {
    return null;
  }
}

function isHttpsRequest(req) {
  const proto = (req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return proto === 'https';
}

function buildSessionCookieHeader(req, user) {
  const token = signSessionToken(user);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${SESSION_MAX_AGE_SEC}`
  ];
  if (isHttpsRequest(req)) parts.push('Secure');
  return parts.join('; ');
}

function buildClearCookieHeader(req) {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0'
  ];
  if (isHttpsRequest(req)) parts.push('Secure');
  return parts.join('; ');
}

function sanitizeUser(u) {
  if (!u) return null;
  const { password, ...safe } = u;
  return safe;
}

function getSessionUser(req) {
  const cookies = parseCookies(req);
  const payload = verifySessionToken(cookies[SESSION_COOKIE_NAME]);
  if (!payload) return null;

  if (payload.role === 'admin' && payload.email === ADMIN_ACCOUNT.email) {
    return { id: ADMIN_ACCOUNT.id, name: ADMIN_ACCOUNT.name, email: ADMIN_ACCOUNT.email, role: 'admin', plan: 'elite' };
  }
  if (payload.role === 'physio') {
    const physios = readJsonFile('physios.json', []);
    const p = physios.find(x => x.email.toLowerCase() === payload.email);
    if (p) {
      if ((p.status || 'pending') !== 'approved') return null;
      return sanitizeUser(p);
    }
    return payload.verified ? { id: payload.id, name: payload.name, email: payload.email, role: 'physio', status: 'approved', verified: true } : null;
  }
  const users = readJsonFile('users.json', []);
  const u = users.find(x => x.email.toLowerCase() === payload.email);
  if (u) return sanitizeUser(u);
  return { id: payload.id, name: payload.name || 'Atleta FitHome', email: payload.email, role: 'athlete', plan: payload.plan || 'free' };
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url, 'http://' + req.headers.host);
  const pathname = parsedUrl.pathname;

  // CORS Preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization'
    });
    return res.end();
  }

  // ==========================================
  // API ENDPOINTS
  // ==========================================
  if (pathname.startsWith('/api/')) {
    try {
      // 1. REGISTRO DE USUARIO / FISIOTERAPEUTA
      if (pathname === '/api/auth/register' && req.method === 'POST') {
        const body = await parseBody(req);
        const { name, email, password, role = 'athlete', plan = 'free', licenseNumber, specialty, clinic } = body;

        if (!name || !email || !password) {
          return sendJson(res, 400, { success: false, error: 'Faltan campos obligatorios (nombre, correo, contraseña).' });
        }

        const cleanEmail = email.trim().toLowerCase();
        const users = readJsonFile('users.json', []);
        const physios = readJsonFile('physios.json', []);

        const existsInUsers = users.some(u => u.email.toLowerCase() === cleanEmail);
        const existsInPhysios = physios.some(p => p.email.toLowerCase() === cleanEmail);

        if (existsInUsers || existsInPhysios) {
          return sendJson(res, 409, { success: false, error: 'Este correo electrónico ya está registrado.' });
        }

        const cfgAuth = readJsonFile('config.json', {});
        const sbAuthEnabled = getSupabaseConfig(cfgAuth).enabled;
        const originUrl = getRequestOrigin(req);
        const redirectTo = `${originUrl}/?email_confirmed=1`;

        // Disparar envío real de correo de confirmación en Supabase Auth
        let emailConfirmationSent = false;
        let authWarning = '';
        if (sbAuthEnabled) {
          if (password.length < 6) {
            return sendJson(res, 400, { success: false, error: 'La contraseña debe tener al menos 6 caracteres para activar la verificación por correo.' });
          }
          const authRes = await supabaseAuthRequest(
            cfgAuth,
            'signup',
            {
              email: cleanEmail,
              password,
              data: {
                name: name.trim(),
                role,
                plan,
                age: Number(body.age) || 19,
                weight: Number(body.weight) || 70,
                height: Number(body.height) || 175
              }
            },
            `redirect_to=${encodeURIComponent(redirectTo)}`
          );

          if (authRes.ok && authRes.data) {
            // Si no devuelve access_token inmediato, significa que Supabase envió el correo de confirmación
            emailConfirmationSent = !authRes.data.access_token;
          } else if (authRes.status === 429) {
            authWarning = 'Límite temporal del correo gratuito de Supabase (máx. 2 correos/hora). Tu cuenta quedó registrada localmente.';
          } else if (authRes.data && /already registered/i.test(authRes.data.msg || authRes.data.message || '')) {
            return sendJson(res, 409, { success: false, error: 'Este correo ya está registrado en Supabase Auth. Intenta iniciar sesión o reenviar el correo de confirmación.' });
          } else {
            authWarning = (authRes.data && (authRes.data.msg || authRes.data.error_description || authRes.data.message)) || authRes.error || '';
          }
        }

        if (role === 'physio') {
          const uploadedDocs = Array.isArray(body.documents) && body.documents.length > 0
            ? body.documents
            : [
                { key: 'idCard', label: 'Cédula / Documento de Identidad', fileName: body.docIdName || 'cedula_profesional.pdf', uploadedAt: new Date().toISOString().split('T')[0] },
                { key: 'license', label: 'Tarjeta Profesional (COLFI / ReTHUS)', fileName: body.docLicenseName || 'tarjeta_profesional.pdf', uploadedAt: new Date().toISOString().split('T')[0] },
                { key: 'diploma', label: 'Diploma Universitario Fisioterapia', fileName: body.docDiplomaName || 'diploma_fisioterapia.pdf', uploadedAt: new Date().toISOString().split('T')[0] }
              ];
          const newPhysio = {
            id: 'phy_' + Date.now(),
            name: name.trim(),
            email: cleanEmail,
            password: password,
            role: 'physio',
            licenseNumber: licenseNumber || 'En trámite',
            specialty: specialty || 'Fisioterapia General',
            clinic: clinic || 'Consulta Particular',
            experienceYears: Number(body.experienceYears) || 1,
            patientsCount: 0,
            status: 'pending',
            verified: false,
            supabaseAuth: emailConfirmationSent,
            emailConfirmed: !emailConfirmationSent,
            documents: uploadedDocs,
            reviewedDocs: { idCard: false, license: false, diploma: false },
            createdAt: new Date().toISOString()
          };
          physios.push(newPhysio);
          writeJsonFile('physios.json', physios);
          supabaseRequest(cfgAuth, 'physios', 'POST', {
            id: newPhysio.id,
            name: newPhysio.name,
            email: newPhysio.email,
            password_hash: newPhysio.password,
            license_number: newPhysio.licenseNumber,
            specialty: newPhysio.specialty,
            clinic: newPhysio.clinic,
            status: 'pending',
            verified: false,
            documents: newPhysio.documents,
            reviewed_docs: newPhysio.reviewedDocs
          }).catch(() => {});
          return sendJson(res, 201, {
            success: true,
            requiresApproval: true,
            requiresEmailConfirmation: emailConfirmationSent,
            authWarning,
            message: emailConfirmationSent
              ? 'Te enviamos un correo de confirmación y recibimos tus 3 papeles. Confirma tu correo y espera la aprobación del Administrador para ingresar.'
              : 'Documentos recibidos. Un Administrador debe revisar todos tus papeles antes de aprobar tu acceso al Panel de Fisioterapeuta.',
            user: newPhysio
          });
        } else {
          const newUser = {
            id: 'usr_' + Date.now(),
            name: name.trim(),
            email: cleanEmail,
            password: password,
            role: 'athlete',
            plan: ['principiante', 'free', 'pro', 'elite'].includes(plan) ? plan : 'principiante',
            age: Number(body.age) || 19,
            weight: Number(body.weight) || 70,
            height: Number(body.height) || 175,
            level: body.level || 'Principiante',
            injury: body.injury || 'Ninguna',
            supabaseAuth: emailConfirmationSent,
            emailConfirmed: !emailConfirmationSent,
            createdAt: new Date().toISOString()
          };
          users.push(newUser);
          writeJsonFile('users.json', users);
          supabaseRequest(cfgAuth, 'users', 'POST', {
            id: newUser.id,
            name: newUser.name,
            email: newUser.email,
            password_hash: newUser.password,
            role: 'athlete',
            plan: newUser.plan,
            age: newUser.age,
            weight: newUser.weight,
            height: newUser.height,
            level: newUser.level,
            injury: newUser.injury
          }).catch(() => {});
          const regHeaders = emailConfirmationSent ? {} : { 'Set-Cookie': buildSessionCookieHeader(req, newUser) };
          return sendJson(res, 201, {
            success: true,
            requiresEmailConfirmation: emailConfirmationSent,
            authWarning,
            message: emailConfirmationSent
              ? `¡Cuenta creada! Revisa tu bandeja de entrada (${cleanEmail}) y haz clic en el enlace de confirmación de Supabase para activar tu cuenta.`
              : 'Atleta registrado con éxito.',
            user: sanitizeUser(newUser)
          }, regHeaders);
        }
      }

      // 1A. VALIDAR COOKIE DE SESIÓN ACTIVA
      if (pathname === '/api/auth/me' && req.method === 'GET') {
        const sessionUser = getSessionUser(req);
        if (!sessionUser) {
          return sendJson(res, 401, { authenticated: false, user: null });
        }
        return sendJson(res, 200, { authenticated: true, user: sessionUser });
      }

      // 1C. CERRAR SESIÓN (ELIMINAR COOKIE SEGURA)
      if (pathname === '/api/auth/logout' && req.method === 'POST') {
        return sendJson(res, 200, { success: true, message: 'Sesión cerrada y cookie eliminada.' }, {
          'Set-Cookie': buildClearCookieHeader(req)
        });
      }

      // 1B. REENVIAR CORREO DE CONFIRMACIÓN (SUPABASE AUTH)
      if (pathname === '/api/auth/resend-confirmation' && req.method === 'POST') {
        const body = await parseBody(req);
        const cleanEmail = (body.email || '').trim().toLowerCase();
        if (!cleanEmail) {
          return sendJson(res, 400, { success: false, error: 'Indica tu correo electrónico para reenviar la confirmación.' });
        }
        const cfgAuth = readJsonFile('config.json', {});
        const originUrl = getRequestOrigin(req);
        const resendRes = await supabaseAuthRequest(cfgAuth, 'resend', {
          type: 'signup',
          email: cleanEmail,
          options: { emailRedirectTo: `${originUrl}/?email_confirmed=1` }
        });
        if (resendRes.ok) {
          return sendJson(res, 200, { success: true, message: `Correo de confirmación reenviado a ${cleanEmail}. Revisa también tu carpeta de Spam.` });
        }
        const errMsg = (resendRes.data && (resendRes.data.msg || resendRes.data.message || resendRes.data.error_description)) || 'No se pudo reenviar el correo (verifica el límite de envíos por hora en Supabase).';
        return sendJson(res, resendRes.status || 400, { success: false, error: errMsg });
      }

      // 2. INICIO DE SESIÓN (ATLETA, FISIOTERAPEUTA VERIFICADO O ADMINISTRADOR)
      if (pathname === '/api/auth/login' && req.method === 'POST') {
        const body = await parseBody(req);
        const { email, password } = body;

        if (!email || !password) {
          return sendJson(res, 400, { success: false, error: 'Ingresa correo y contraseña.' });
        }

        const cleanEmail = email.trim().toLowerCase();

        // 2A. Verificar cuenta de Administrador
        if (cleanEmail === ADMIN_ACCOUNT.email && password === ADMIN_ACCOUNT.password) {
          const adminSafe = {
            id: ADMIN_ACCOUNT.id,
            name: ADMIN_ACCOUNT.name,
            email: ADMIN_ACCOUNT.email,
            role: 'admin',
            plan: 'elite'
          };
          return sendJson(res, 200, { success: true, user: adminSafe }, {
            'Set-Cookie': buildSessionCookieHeader(req, adminSafe)
          });
        }

        const users = readJsonFile('users.json', []);
        const physios = readJsonFile('physios.json', []);
        const cfgAuth = readJsonFile('config.json', {});

        // 2B. Buscar en atletas
        const athlete = users.find(u => u.email.toLowerCase() === cleanEmail && u.password === password);
        if (athlete) {
          // Si se registró con Supabase Auth y aún no ha confirmado el correo, verificar estado real en Supabase
          if (athlete.supabaseAuth && !athlete.emailConfirmed) {
            const sbLogin = await supabaseAuthRequest(cfgAuth, 'token', { email: cleanEmail, password }, 'grant_type=password');
            if (!sbLogin.ok) {
              const errCode = sbLogin.data && (sbLogin.data.error_code || sbLogin.data.error);
              const errMsg = (sbLogin.data && (sbLogin.data.msg || sbLogin.data.error_description)) || '';
              if (errCode === 'email_not_confirmed' || /not confirmed/i.test(errMsg)) {
                return sendJson(res, 403, {
                  success: false,
                  emailNotConfirmed: true,
                  email: cleanEmail,
                  error: '📧 Debes confirmar tu correo electrónico antes de iniciar sesión. Revisa tu bandeja de entrada o haz clic en "Reenviar correo".'
                });
              }
            } else {
              athlete.emailConfirmed = true;
              writeJsonFile('users.json', users);
            }
          }
          const safeAthlete = sanitizeUser(athlete);
          return sendJson(res, 200, { success: true, user: safeAthlete }, {
            'Set-Cookie': buildSessionCookieHeader(req, safeAthlete)
          });
        }

        // 2C. Buscar en fisioterapeutas (BLOQUEO ESTRICTO SI NO ESTÁ APROBADO POR ADMIN)
        const physio = physios.find(p => p.email.toLowerCase() === cleanEmail && p.password === password);
        if (physio) {
          if (physio.supabaseAuth && !physio.emailConfirmed) {
            const sbLogin = await supabaseAuthRequest(cfgAuth, 'token', { email: cleanEmail, password }, 'grant_type=password');
            if (!sbLogin.ok && sbLogin.data && (sbLogin.data.error_code === 'email_not_confirmed' || /not confirmed/i.test(sbLogin.data.msg || ''))) {
              return sendJson(res, 403, {
                success: false,
                emailNotConfirmed: true,
                email: cleanEmail,
                error: '📧 Primero confirma tu correo electrónico desde el enlace que te envió Supabase.'
              });
            } else if (sbLogin.ok) {
              physio.emailConfirmed = true;
              writeJsonFile('physios.json', physios);
            }
          }
          const st = physio.status || (physio.verified ? 'approved' : 'pending');
          if (st === 'pending') {
            return sendJson(res, 403, {
              success: false,
              pendingApproval: true,
              error: '⛔ Acceso bloqueado: Tu solicitud de Fisioterapeuta está en revisión. Un Administrador debe verificar todos tus papeles (Cédula, Tarjeta Profesional y Diploma) antes de que puedas ingresar.'
            });
          }
          if (st === 'rejected') {
            return sendJson(res, 403, {
              success: false,
              rejected: true,
              error: '❌ Tu solicitud de Fisioterapeuta fue rechazada por administración: ' + (physio.rejectionReason || 'Documentación incompleta.')
            });
          }
          const safePhysio = sanitizeUser(physio);
          return sendJson(res, 200, { success: true, user: safePhysio }, {
            'Set-Cookie': buildSessionCookieHeader(req, safePhysio)
          });
        }

        return sendJson(res, 401, { success: false, error: 'Credenciales inválidas. Verifica correo y contraseña.' });
      }

      // 3. CAMBIO / UPGRADE DE MEMBRESÍA
      if (pathname === '/api/auth/upgrade' && req.method === 'POST') {
        const sessUser = getSessionUser(req);
        if (!sessUser) {
          return sendJson(res, 401, { success: false, error: 'Inicia sesión para cambiar tu membresía.' });
        }
        const body = await parseBody(req);
        const email = body.email || sessUser.email;
        const plan = body.plan || body.newPlan;

        if (!email || !plan) {
          return sendJson(res, 400, { success: false, error: 'Faltan parámetros (email, plan/newPlan).' });
        }

        const users = readJsonFile('users.json', []);
        const user = users.find(u => u.email.toLowerCase() === email.trim().toLowerCase());
        if (!user) {
          return sendJson(res, 404, { success: false, error: 'Usuario no encontrado.' });
        }

        user.plan = plan;
        writeJsonFile('users.json', users);
        const cfgUpg = readJsonFile('config.json', {});
        supabaseRequest(cfgUpg, 'users', 'PATCH', { plan }, `email=eq.${encodeURIComponent(user.email.toLowerCase())}`).catch(() => {});
        const safeUpgraded = sanitizeUser(user);
        return sendJson(res, 200, { success: true, message: 'Plan actualizado a ' + plan, user: safeUpgraded }, {
          'Set-Cookie': buildSessionCookieHeader(req, safeUpgraded)
        });
      }

      // 4. LISTADO DE PACIENTES PARA EL FISIOTERAPEUTA
      if (pathname === '/api/physio/patients' && req.method === 'GET') {
        const sessClinician = getSessionUser(req);
        if (!sessClinician || !['physio', 'admin'].includes(sessClinician.role)) {
          return sendJson(res, 403, { success: false, error: 'Acceso restringido a Fisioterapeutas aprobados o Administradores.' });
        }
        const users = readJsonFile('users.json', []);
        const prescriptions = readJsonFile('prescriptions.json', []);
        return sendJson(res, 200, { success: true, patients: users.map(sanitizeUser), prescriptions });
      }

      // 5. NUEVA PRESCRIPCIÓN CLÍNICA
      if (pathname === '/api/physio/prescribe' && req.method === 'POST') {
        const sessClinician = getSessionUser(req);
        if (!sessClinician || !['physio', 'admin'].includes(sessClinician.role)) {
          return sendJson(res, 403, { success: false, error: 'Solo Fisioterapeutas aprobados o Administradores pueden emitir prescripciones.' });
        }
        const body = await parseBody(req);
        const { patientEmail, patientName, physioName, diagnosis, exercises } = body;

        if (!patientEmail || !diagnosis) {
          return sendJson(res, 400, { success: false, error: 'Faltan datos de la prescripción.' });
        }

        const prescriptions = readJsonFile('prescriptions.json', []);
        const newRx = {
          id: 'rx_' + Date.now(),
          patientEmail,
          patientName: patientName || 'Paciente FitHome',
          physioName: physioName || 'Fisioterapeuta Certificado',
          diagnosis,
          exercises: exercises || [],
          date: new Date().toISOString().split('T')[0],
          status: 'Activa'
        };
        prescriptions.unshift(newRx);
        writeJsonFile('prescriptions.json', prescriptions);
        const cfgRx = readJsonFile('config.json', {});
        supabaseRequest(cfgRx, 'prescriptions', 'POST', {
          id: newRx.id,
          patient_email: newRx.patientEmail,
          patient_name: newRx.patientName,
          physio_name: newRx.physioName,
          diagnosis: newRx.diagnosis,
          exercises: newRx.exercises,
          status: newRx.status,
          date: newRx.date
        }).catch(() => {});
        return sendJson(res, 201, { success: true, prescription: newRx });
      }

      // 5B. HISTORIAL DE ENTRENAMIENTOS Y PROGRESO DEL ATLETA
      if (pathname === '/api/workouts' && req.method === 'GET') {
        const sessUser = getSessionUser(req);
        if (!sessUser) {
          return sendJson(res, 401, { success: false, error: 'Sesión requerida para consultar historial.' });
        }
        const emailFilter = (parsedUrl.searchParams.get('email') || '').trim().toLowerCase();
        const workouts = readJsonFile('workouts.json', []);
        const filtered = emailFilter
          ? workouts.filter(w => (w.email || '').toLowerCase() === emailFilter)
          : workouts;
        return sendJson(res, 200, { success: true, workouts: filtered });
      }

      if (pathname === '/api/workouts' && req.method === 'POST') {
        const sessUser = getSessionUser(req);
        if (!sessUser) {
          return sendJson(res, 401, { success: false, error: 'Sesión requerida para guardar entrenamientos.' });
        }
        const body = await parseBody(req);
        const { email, userName, exerciseName, muscle, series, reps, tempo, rpe, eva, durationSec } = body;
        if (!exerciseName) {
          return sendJson(res, 400, { success: false, error: 'Nombre del ejercicio requerido.' });
        }
        const workouts = readJsonFile('workouts.json', []);
        const entry = {
          id: 'wrk_' + Date.now(),
          email: (email || 'invitado@fithome.ia').trim().toLowerCase(),
          userName: userName || 'Atleta FitHome',
          exerciseName,
          muscle: muscle || 'General',
          series: Number(series) || 3,
          reps: reps || '10-12',
          tempo: tempo || '3-1-2-0',
          rpe: Number(rpe) || 7,
          eva: Number(eva) || 0,
          durationSec: Number(durationSec) || 45,
          date: new Date().toISOString().split('T')[0],
          createdAt: new Date().toISOString()
        };
        workouts.unshift(entry);
        writeJsonFile('workouts.json', workouts.slice(0, 500));
        const cfgWrk = readJsonFile('config.json', {});
        supabaseRequest(cfgWrk, 'workouts', 'POST', {
          id: entry.id,
          email: entry.email,
          user_name: entry.userName,
          exercise_name: entry.exerciseName,
          muscle: entry.muscle,
          series: entry.series,
          reps: entry.reps,
          tempo: entry.tempo,
          rpe: entry.rpe,
          eva: entry.eva,
          calories_burned: Math.round(entry.series * 28 + 120),
          duration_sec: entry.durationSec,
          date: entry.date
        }).catch(() => {});
        return sendJson(res, 201, { success: true, workout: entry });
      }

      // 5C. PANEL DE ADMINISTRADOR: RESUMEN GENERAL Y REVISIÓN DE FISIOTERAPEUTAS
      if (pathname === '/api/admin/overview' && req.method === 'GET') {
        const sessAdmin = getSessionUser(req);
        if (!sessAdmin || sessAdmin.role !== 'admin') {
          return sendJson(res, 403, { success: false, error: 'Acceso restringido: requiere sesión de Administrador.' });
        }
        const users = readJsonFile('users.json', []);
        const physios = readJsonFile('physios.json', []);
        const prescriptions = readJsonFile('prescriptions.json', []);
        const workouts = readJsonFile('workouts.json', []);
        const transactions = readJsonFile('transactions.json', []);
        const cfg = readJsonFile('config.json', {});
        const sb = getSupabaseConfig(cfg);
        const nequi = getNequiConfig(cfg);

        const totalRevenueCOP = transactions
          .filter(t => t.status === 'APPROVED')
          .reduce((sum, t) => sum + (Number(t.amountCOP) || 0), 0);

        return sendJson(res, 200, {
          success: true,
          stats: {
            totalUsers: users.length,
            pendingPhysios: physios.filter(p => (p.status || 'pending') === 'pending').length,
            approvedPhysios: physios.filter(p => p.status === 'approved').length,
            totalWorkouts: workouts.length,
            totalPrescriptions: prescriptions.length,
            totalRevenueCOP
          },
          users: users.map(({ password, ...u }) => u),
          physios: physios.map(({ password, ...p }) => p),
          transactions,
          integrations: {
            supabase: { enabled: sb.enabled, url: sb.url || '' },
            nequi: { businessName: nequi.businessName, phoneNumber: nequi.phoneNumber, hasCustomQr: nequi.hasCustomQr }
          }
        });
      }

      if (pathname === '/api/admin/physios/review' && req.method === 'POST') {
        const sessAdmin = getSessionUser(req);
        if (!sessAdmin || sessAdmin.role !== 'admin') {
          return sendJson(res, 403, { success: false, error: 'Solo un Administrador autenticado puede revisar documentos de fisioterapeutas.' });
        }
        const body = await parseBody(req);
        const { physioId, decision, reviewedDocs, rejectionReason, adminName } = body;
        if (!physioId || !['approved', 'rejected'].includes(decision)) {
          return sendJson(res, 400, { success: false, error: 'Parámetros de revisión inválidos.' });
        }

        const physios = readJsonFile('physios.json', []);
        const target = physios.find(p => p.id === physioId);
        if (!target) {
          return sendJson(res, 404, { success: false, error: 'Fisioterapeuta no encontrado.' });
        }

        if (decision === 'approved') {
          const rd = reviewedDocs || {};
          if (!rd.idCard || !rd.license || !rd.diploma) {
            return sendJson(res, 400, {
              success: false,
              error: 'Debes revisar y marcar TODOS los papeles del fisioterapeuta (Cédula, Tarjeta Profesional y Diploma) antes de aprobar su acceso.'
            });
          }
          target.status = 'approved';
          target.verified = true;
          target.reviewedDocs = { idCard: true, license: true, diploma: true };
          target.rejectionReason = '';
        } else {
          target.status = 'rejected';
          target.verified = false;
          target.reviewedDocs = reviewedDocs || target.reviewedDocs || { idCard: false, license: false, diploma: false };
          target.rejectionReason = rejectionReason || 'Documentos incompletos o no verificables.';
        }

        target.reviewedBy = adminName || 'Administrador FitHome IA';
        target.reviewedAt = new Date().toISOString();
        writeJsonFile('physios.json', physios);

        const cfg = readJsonFile('config.json', {});
        supabaseRequest(cfg, 'physios', 'PATCH', {
          status: target.status,
          verified: target.verified,
          reviewed_docs: target.reviewedDocs,
          reviewed_by: target.reviewedBy,
          reviewed_at: target.reviewedAt,
          rejection_reason: target.rejectionReason || null
        }, `id=eq.${encodeURIComponent(target.id)}`).catch(() => {});

        return sendJson(res, 200, {
          success: true,
          message: decision === 'approved'
            ? `Fisioterapeuta ${target.name} aprobado correctamente. Ya puede ingresar al Portal Clínico.`
            : `Solicitud de ${target.name} rechazada.`,
          physio: target
        });
      }

      // 5D. INTEGRACIONES: SUPABASE & NEQUI PARA NEGOCIOS QR
      if (pathname === '/api/config/integrations' && req.method === 'GET') {
        const cfg = readJsonFile('config.json', {});
        const sb = getSupabaseConfig(cfg);
        const nequi = getNequiConfig(cfg);
        let sqlSchema = '';
        try {
          sqlSchema = fs.readFileSync(path.join(__dirname, 'backend', 'schema_supabase.sql'), 'utf8');
        } catch (e) {}
        return sendJson(res, 200, {
          success: true,
          supabase: { enabled: sb.enabled, url: sb.url || '', hasKey: Boolean(sb.key) },
          nequi,
          sqlSchema
        });
      }

      if (pathname === '/api/config/integrations' && req.method === 'POST') {
        const sessAdmin = getSessionUser(req);
        if (!sessAdmin || sessAdmin.role !== 'admin') {
          return sendJson(res, 403, { success: false, error: 'Solo el Administrador puede modificar integraciones y el QR de Nequi.' });
        }
        const body = await parseBody(req);
        const cfg = readJsonFile('config.json', {});
        if (typeof body.supabaseUrl === 'string') cfg.supabaseUrl = body.supabaseUrl.trim();
        if (typeof body.supabaseKey === 'string' && body.supabaseKey.trim()) cfg.supabaseKey = body.supabaseKey.trim();
        if (typeof body.nequiBusinessName === 'string') cfg.nequiBusinessName = body.nequiBusinessName.trim();
        if (typeof body.nequiPhone === 'string') cfg.nequiPhone = body.nequiPhone.trim();
        if (typeof body.nequiInstructions === 'string') cfg.nequiInstructions = body.nequiInstructions.trim();
        if (typeof body.nequiQrImage === 'string') cfg.nequiQrImage = body.nequiQrImage.trim();
        writeJsonFile('config.json', cfg);

        let supabasePing = { ok: false, skipped: true };
        const sb = getSupabaseConfig(cfg);
        if (sb.enabled) {
          supabasePing = await supabaseRequest(cfg, 'users', 'GET', null, 'select=id&limit=1');
        }
        const nequi = getNequiConfig(cfg);
        return sendJson(res, 200, {
          success: true,
          message: 'Configuración de Supabase y QR de Nequi Negocios guardada correctamente.',
          supabase: { enabled: sb.enabled, connected: Boolean(supabasePing.ok), status: supabasePing.status || null },
          nequi
        });
      }

      // 5E. PAGOS CON QR DE NEQUI PARA NEGOCIOS (COLOMBIA)
      if (pathname === '/api/payments/nequi/config' && req.method === 'GET') {
        const cfg = readJsonFile('config.json', {});
        const nequi = getNequiConfig(cfg);
        return sendJson(res, 200, { success: true, nequi });
      }

      if (pathname === '/api/payments/nequi/submit' && req.method === 'POST') {
        const sessUser = getSessionUser(req);
        if (!sessUser) {
          return sendJson(res, 401, { success: false, error: 'Inicia sesión antes de enviar un comprobante Nequi.' });
        }
        const body = await parseBody(req);
        const { email, userName, plan, receiptRef, receiptFileName } = body;
        const cleanPlan = plan === 'elite' ? 'elite' : 'pro';
        const amountCOP = getPlanAmountCOP(cleanPlan);
        const cfg = readJsonFile('config.json', {});
        const cleanRef = `FH-NEQUI-${cleanPlan.toUpperCase()}-${Date.now()}`;

        const transactions = readJsonFile('transactions.json', []);
        const tx = {
          id: 'nq_' + Date.now(),
          reference: cleanRef,
          nequiReceiptRef: (receiptRef || 'QR-NEQUI-' + Date.now().toString().slice(-6)).trim(),
          receiptFileName: (receiptFileName || 'comprobante_nequi.jpg').trim(),
          email: (email || '').trim().toLowerCase(),
          userName: userName || 'Atleta FitHome',
          plan: cleanPlan,
          amountCOP,
          paymentMethod: 'QR Nequi Negocios',
          status: 'APPROVED',
          verifiedBy: 'Validación QR Nequi',
          createdAt: new Date().toISOString()
        };
        transactions.unshift(tx);
        writeJsonFile('transactions.json', transactions.slice(0, 500));

        // Activar plan del usuario
        const users = readJsonFile('users.json', []);
        const user = users.find(u => u.email.toLowerCase() === tx.email);
        if (user) {
          user.plan = cleanPlan;
          writeJsonFile('users.json', users);
          supabaseRequest(cfg, 'users', 'PATCH', { plan: cleanPlan }, `email=eq.${encodeURIComponent(tx.email)}`).catch(() => {});
        }

        // Espejo a Supabase (tabla nequi_payments)
        supabaseRequest(cfg, 'nequi_payments', 'POST', {
          id: tx.id,
          reference: tx.reference,
          email: tx.email,
          user_name: tx.userName,
          plan: tx.plan,
          amount_cop: tx.amountCOP,
          nequi_receipt_ref: tx.nequiReceiptRef,
          receipt_file_name: tx.receiptFileName,
          status: tx.status,
          verified_by: tx.verifiedBy
        }).catch(() => {});

        const updatedUser = user ? sanitizeUser(user) : { id: sessUser.id, email: tx.email, name: tx.userName, role: sessUser.role || 'athlete', plan: cleanPlan };
        const extraHeaders = sessUser.role === 'admin' ? {} : { 'Set-Cookie': buildSessionCookieHeader(req, updatedUser) };
        return sendJson(res, 200, {
          success: true,
          transaction: tx,
          user: updatedUser
        }, extraHeaders);
      }

      // Health Check para Render
      if (pathname === '/api/health' && req.method === 'GET') {
        return sendJson(res, 200, { ok: true, service: 'fithome-ia', timestamp: new Date().toISOString() });
      }

      // 6. VOCES ELEVENLABS DISPONIBLES
      if (pathname === '/api/tts/voices' && req.method === 'GET') {
        const apiKey = getElevenLabsKey();
        return sendJson(res, 200, {
          success: true,
          hasApiKey: !!apiKey,
          voices: ELEVENLABS_VOICES
        });
      }

      // 7. GUARDAR / CONFIGURAR API KEY DE ELEVENLABS
      if (pathname === '/api/tts/config' && req.method === 'POST') {
        const body = await parseBody(req);
        const { apiKey } = body;
        const config = readJsonFile('config.json', {});
        config.elevenlabsApiKey = (apiKey || '').trim();
        writeJsonFile('config.json', config);
        return sendJson(res, 200, {
          success: true,
          message: 'Configuración de ElevenLabs guardada correctamente.',
          hasApiKey: !!config.elevenlabsApiKey,
          voices: ELEVENLABS_VOICES
        });
      }

      // 8. SÍNTESIS DE VOZ ELEVENLABS PARA LOS ENTRENADORES
      if (pathname === '/api/tts/speak' && req.method === 'POST') {
        const body = await parseBody(req);
        const { text, coach = 'alex', voiceId } = body;

        if (!text) {
          return sendJson(res, 400, { success: false, error: 'Texto requerido para síntesis de voz.' });
        }

        const selectedCoach = ELEVENLABS_VOICES[coach] || ELEVENLABS_VOICES.alex;
        const targetVoiceId = voiceId || selectedCoach.id;
        const apiKey = getElevenLabsKey();

        // Audio oficial precargado de ElevenLabs
        const officialSampleAudio = coach === 'alex' ? '/assets/audio/alex_marto.mp3' : '/assets/audio/elena_marilyn.mp3';

        // Si no hay API key configurada, responder directamente con la voz oficial real de ElevenLabs
        if (!apiKey) {
          return sendJson(res, 200, {
            success: true,
            source: 'elevenlabs_official_audio',
            audioUrl: officialSampleAudio,
            voice: selectedCoach,
            message: 'Reproduciendo voz oficial real de ' + selectedCoach.name + ' (ElevenLabs).'
          });
        }

        // Revisar si existe en caché de audio
        const hash = crypto.createHash('md5').update(targetVoiceId + '_' + text.trim()).digest('hex');
        const cacheFile = path.join(AUDIO_CACHE_DIR, `${hash}.mp3`);

        if (fs.existsSync(cacheFile)) {
          return sendJson(res, 200, {
            success: true,
            source: 'cache',
            audioUrl: '/assets/audio_cache/' + hash + '.mp3',
            voice: selectedCoach
          });
        }

        // Llamar a ElevenLabs API Text-to-Speech
        try {
          const postData = JSON.stringify({
            text: text.trim(),
            model_id: 'eleven_multilingual_v2',
            voice_settings: {
              stability: 0.5,
              similarity_boost: 0.75,
              style: 0.25,
              use_speaker_boost: true
            }
          });

          const options = {
            hostname: 'api.elevenlabs.io',
            port: 443,
            path: `/v1/text-to-speech/${targetVoiceId}`,
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'xi-api-key': apiKey,
              'Content-Length': Buffer.byteLength(postData),
              'User-Agent': 'FitHome-IA/2.1'
            }
          };

          const elevenReq = https.request(options, (elevenRes) => {
            if (elevenRes.statusCode !== 200) {
              let errBody = '';
              elevenRes.on('data', chunk => errBody += chunk);
              elevenRes.on('end', () => {
                console.error('ElevenLabs API Error:', elevenRes.statusCode, errBody);
                return sendJson(res, 200, {
                  success: true,
                  source: 'elevenlabs_official_audio',
                  audioUrl: officialSampleAudio,
                  voice: selectedCoach,
                  warning: 'ElevenLabs API devolvió ' + elevenRes.statusCode + ', usando voz oficial precargada.'
                });
              });
              return;
            }

            const chunks = [];
            elevenRes.on('data', chunk => chunks.push(chunk));
            elevenRes.on('end', () => {
              const audioBuffer = Buffer.concat(chunks);
              fs.writeFileSync(cacheFile, audioBuffer);
              return sendJson(res, 200, {
                success: true,
                source: 'elevenlabs',
                audioUrl: '/assets/audio_cache/' + hash + '.mp3',
                voice: selectedCoach
              });
            });
          });

          elevenReq.on('error', (reqErr) => {
            console.error('ElevenLabs Request Error:', reqErr.message);
            return sendJson(res, 200, {
              success: true,
              source: 'elevenlabs_official_audio',
              audioUrl: officialSampleAudio,
              voice: selectedCoach,
              warning: reqErr.message
            });
          });

          elevenReq.write(postData);
          elevenReq.end();
          return;
        } catch (ttsErr) {
          console.error('TTS execution error:', ttsErr);
          return sendJson(res, 200, {
            success: true,
            source: 'elevenlabs_official_audio',
            audioUrl: officialSampleAudio,
            voice: selectedCoach
          });
        }
      }

      return sendJson(res, 404, { success: false, error: 'Endpoint API no encontrado.' });
    } catch (apiErr) {
      console.error('API Error:', apiErr);
      return sendJson(res, 500, { success: false, error: 'Error interno del servidor.' });
    }
  }

  // ==========================================
  // SERVIR ARCHIVOS ESTÁTICOS
  // ==========================================
  let filePath = path.join(PUBLIC_DIR, pathname === '/' ? 'index.html' : pathname);
  
  // Normalizar y proteger contra directory traversal
  const safePath = path.normalize(filePath);
  if (!safePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end('Acceso denegado');
  }

  fs.stat(safePath, (err, stats) => {
    if (err || !stats.isFile()) {
      // Fallback a index.html para rutas SPA
      const indexPath = path.join(PUBLIC_DIR, 'index.html');
      fs.readFile(indexPath, (indexErr, indexContent) => {
        if (indexErr) {
          res.writeHead(404, { 'Content-Type': 'text/plain' });
          return res.end('404 Not Found');
        }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=UTF-8' });
        res.end(indexContent);
      });
      return;
    }

    const ext = path.extname(safePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const fileSize = stats.size;
    const range = req.headers.range;

    // Soporte seguro para streaming de audio/video con Range Requests (HTTP 206)
    if (range && (ext === '.mp3' || ext === '.wav' || ext === '.mp4')) {
      const parts = range.replace(/bytes=/, "").split("-");
      const start = Math.max(0, parseInt(parts[0], 10) || 0);
      const end = parts[1] ? Math.min(fileSize - 1, parseInt(parts[1], 10)) : fileSize - 1;
      if (start >= fileSize || start > end) {
        res.writeHead(416, { 'Content-Range': `bytes */${fileSize}` });
        return res.end();
      }
      const chunkSize = (end - start) + 1;
      const fileStream = fs.createReadStream(safePath, { start, end });

      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': contentType,
        'Cache-Control': 'no-cache',
        'Access-Control-Allow-Origin': '*'
      });
      fileStream.pipe(res);
      return;
    }

    res.writeHead(200, {
      'Content-Length': fileSize,
      'Content-Type': contentType,
      'Accept-Ranges': 'bytes',
      'Access-Control-Allow-Origin': '*'
    });
    fs.createReadStream(safePath).pipe(res);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('=================================================');
  console.log('  FIT HOME IA - SERVIDOR LOCAL ACTIVO (PUERTO ' + PORT + ')');
  console.log('=================================================');
  console.log('  URL: http://localhost:' + PORT);
  console.log('=================================================');
});
