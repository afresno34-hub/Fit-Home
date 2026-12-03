const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {
  getSupabaseConfig,
  supabaseRequest,
  supabaseAuthRequest,
  getAppSettings,
  upsertAppSetting
} = require('./backend/integrations');

// Cargar variables de entorno locales (.env) si existen (ignorado en Git)
(function loadLocalEnv() {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) return;
  try {
    const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq > 0) {
        const k = trimmed.slice(0, eq).trim();
        const v = trimmed.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
        if (!process.env[k]) process.env[k] = v;
      }
    }
  } catch (e) {}
})();

const PORT = parseInt(process.env.PORT, 10) || 8080;
const PUBLIC_DIR = __dirname;
const AUDIO_CACHE_DIR = path.join(__dirname, 'assets', 'audio_cache');

if (!fs.existsSync(AUDIO_CACHE_DIR)) {
  fs.mkdirSync(AUDIO_CACHE_DIR, { recursive: true });
}

const ELEVENLABS_VOICES = {
  alex: {
    id: 'ojGau167OE7nUATM1xDa',
    name: 'Marto',
    gender: 'male',
    role: 'Entrenador de Fuerza & Biomecánica'
  },
  elena: {
    id: 'lfqEVcJajtKrb24tqe31',
    name: 'Marilyn',
    gender: 'female',
    role: 'Especialista en Fisioterapia & Rehabilitación'
  }
};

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
  '.wav': 'audio/wav'
};

function getElevenLabsKey() {
  const key = (process.env.ELEVENLABS_API_KEY || '').trim();
  if (!key || key.startsWith('http://') || key.startsWith('https://')) return '';
  return key;
}

function getRequestOrigin(req) {
  if (req.headers.origin) return req.headers.origin;
  const proto = (req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
  const host = req.headers['x-forwarded-host'] || req.headers.host || ('localhost:' + PORT);
  return `${proto}://${host}`;
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
      if (body.length > 5 * 1024 * 1024) reject(new Error('Payload too large'));
    });
    req.on('end', () => {
      if (!body) return resolve({});
      try { resolve(JSON.parse(body)); } catch (e) { resolve({}); }
    });
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, data, extraHeaders = {}) {
  res.writeHead(statusCode, Object.assign({
    'Content-Type': 'application/json; charset=UTF-8',
    'Cache-Control': 'no-store'
  }, extraHeaders));
  res.end(JSON.stringify(data));
}

// ================= HASH SEGURO DE CONTRASEÑAS (scrypt) =================
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || typeof storedHash !== 'string') return false;
  if (!storedHash.startsWith('scrypt$')) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3) return false;
  const [, salt, hex] = parts;
  try {
    const derived = crypto.scryptSync(String(password), salt, 64);
    const expected = Buffer.from(hex, 'hex');
    return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
  } catch (e) {
    return false;
  }
}

// ================= COOKIES FIRMADAS (HttpOnly · HMAC-SHA256) =================
const SESSION_COOKIE_NAME = 'fithome_session';
const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 7;
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  header.split(';').forEach(pair => {
    const idx = pair.indexOf('=');
    if (idx > 0) {
      const k = pair.slice(0, idx).trim();
      const v = pair.slice(idx + 1).trim();
      try { out[k] = decodeURIComponent(v); } catch (e) { out[k] = v; }
    }
  });
  return out;
}

function signSessionToken(user) {
  const payload = {
    id: user.id,
    email: (user.email || '').toLowerCase(),
    role: user.role || 'athlete',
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

// ================= MAPEADORES DE REGISTROS DE BASE DE DATOS =================
function mapUserRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role || 'athlete',
    plan: row.plan || 'principiante',
    age: Number(row.age) || 19,
    weight: Number(row.weight) || 70,
    height: Number(row.height) || 175,
    level: row.level || 'Principiante',
    injury: row.injury || 'Ninguna',
    createdAt: row.created_at
  };
}

function mapPhysioRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: 'physio',
    licenseNumber: row.license_number,
    specialty: row.specialty,
    clinic: row.clinic || 'Consulta Particular',
    experienceYears: Number(row.experience_years) || 1,
    patientsCount: Number(row.patients_count) || 0,
    status: row.status || 'pending',
    verified: Boolean(row.verified),
    documents: Array.isArray(row.documents) ? row.documents : [],
    reviewedDocs: row.reviewed_docs || { idCard: false, license: false, diploma: false },
    reviewedBy: row.reviewed_by || null,
    reviewedAt: row.reviewed_at || null,
    rejectionReason: row.rejection_reason || '',
    createdAt: row.created_at
  };
}

function mapWorkoutRow(row) {
  return {
    id: row.id,
    email: row.email,
    userName: row.user_name,
    exerciseName: row.exercise_name,
    muscle: row.muscle,
    series: Number(row.series) || 3,
    reps: row.reps,
    tempo: row.tempo,
    rpe: Number(row.rpe) || 7,
    eva: Number(row.eva) || 0,
    caloriesBurned: Number(row.calories_burned) || 0,
    durationSec: Number(row.duration_sec) || 45,
    date: row.date,
    createdAt: row.created_at
  };
}

function mapPrescriptionRow(row) {
  return {
    id: row.id,
    patientEmail: row.patient_email,
    patientName: row.patient_name,
    physioName: row.physio_name,
    diagnosis: row.diagnosis,
    exercises: Array.isArray(row.exercises) ? row.exercises : [],
    status: row.status || 'Activa',
    date: row.date,
    createdAt: row.created_at
  };
}

function mapPaymentRow(row) {
  return {
    id: row.id,
    reference: row.reference,
    email: row.email,
    userName: row.user_name,
    plan: row.plan,
    amountCOP: Number(row.amount_cop) || 0,
    nequiReceiptRef: row.nequi_receipt_ref,
    receiptFileName: row.receipt_file_name,
    paymentMethod: 'QR Nequi Negocios',
    status: row.status || 'APPROVED',
    verifiedBy: row.verified_by || 'Validación QR Nequi',
    createdAt: row.created_at
  };
}

async function findDbUserByEmail(email) {
  const clean = (email || '').trim().toLowerCase();
  const res = await supabaseRequest('users', 'GET', null, `email=eq.${encodeURIComponent(clean)}&limit=1`);
  if (!res.ok || !Array.isArray(res.data) || res.data.length === 0) return null;
  return res.data[0];
}

async function findDbPhysioByEmail(email) {
  const clean = (email || '').trim().toLowerCase();
  const res = await supabaseRequest('physios', 'GET', null, `email=eq.${encodeURIComponent(clean)}&limit=1`);
  if (!res.ok || !Array.isArray(res.data) || res.data.length === 0) return null;
  return res.data[0];
}

async function getSessionUser(req) {
  const cookies = parseCookies(req);
  const payload = verifySessionToken(cookies[SESSION_COOKIE_NAME]);
  if (!payload) return null;

  if (payload.role === 'physio') {
    const pRow = await findDbPhysioByEmail(payload.email);
    if (!pRow || (pRow.status || 'pending') !== 'approved') return null;
    return mapPhysioRow(pRow);
  }
  const uRow = await findDbUserByEmail(payload.email);
  return uRow ? mapUserRow(uRow) : null;
}

// ================= SERVIDOR HTTP =================
const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url, 'http://' + (req.headers.host || 'localhost:' + PORT));
  const pathname = parsedUrl.pathname;

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }

  if (pathname.startsWith('/api/')) {
    try {
      // Health check
      if (pathname === '/api/health' && req.method === 'GET') {
        const sb = getSupabaseConfig();
        return sendJson(res, 200, { ok: true, service: 'fithome-ia', dbReady: sb.enabled, timestamp: new Date().toISOString() });
      }

      // 1. REGISTRO (100% EN BASE DE DATOS SUPABASE + CONFIRMACIÓN POR CORREO)
      if (pathname === '/api/auth/register' && req.method === 'POST') {
        const body = await parseBody(req);
        const { name, email, password, role = 'athlete', plan = 'principiante', licenseNumber, specialty, clinic } = body;

        if (!name || !email || !password) {
          return sendJson(res, 400, { success: false, error: 'Faltan campos obligatorios (nombre, correo, contraseña).' });
        }
        if (password.length < 6) {
          return sendJson(res, 400, { success: false, error: 'La contraseña debe tener al menos 6 caracteres.' });
        }

        const cleanEmail = email.trim().toLowerCase();
        const [existingUser, existingPhysio] = await Promise.all([
          findDbUserByEmail(cleanEmail),
          findDbPhysioByEmail(cleanEmail)
        ]);
        if (existingUser || existingPhysio) {
          return sendJson(res, 409, { success: false, error: 'Este correo electrónico ya está registrado.' });
        }

        // Enviar correo de confirmación real en Supabase Auth
        const originUrl = getRequestOrigin(req);
        const redirectTo = `${originUrl}/?email_confirmed=1`;
        let emailConfirmationSent = false;
        let authWarning = '';

        const authRes = await supabaseAuthRequest(
          'signup',
          {
            email: cleanEmail,
            password,
            data: {
              name: name.trim(),
              role: role === 'physio' ? 'physio' : 'athlete',
              plan
            }
          },
          `redirect_to=${encodeURIComponent(redirectTo)}`
        );

        if (authRes.ok) {
          emailConfirmationSent = true;
        } else {
          const msg = (authRes.data && (authRes.data.msg || authRes.data.error_description || authRes.data.message)) || '';
          if (/rate limit|too many|over_email_send_rate_limit/i.test(msg)) {
            authWarning = 'Límite temporal de envío de correos alcanzado. Intenta reenviar el correo en unos minutos.';
          } else if (msg && !/already registered/i.test(msg)) {
            authWarning = msg;
          }
        }

        const pwHash = hashPassword(password);

        if (role === 'physio') {
          const uploadedDocs = Array.isArray(body.documents) && body.documents.length >= 3
            ? body.documents
            : [
                { key: 'idCard', label: 'Cédula / Documento de Identidad', fileName: body.docIdName || '', uploadedAt: new Date().toISOString().split('T')[0] },
                { key: 'license', label: 'Tarjeta Profesional (COLFI / ReTHUS)', fileName: body.docLicenseName || '', uploadedAt: new Date().toISOString().split('T')[0] },
                { key: 'diploma', label: 'Diploma Universitario Fisioterapia', fileName: body.docDiplomaName || '', uploadedAt: new Date().toISOString().split('T')[0] }
              ];
          if (uploadedDocs.some(d => !d.fileName || !d.fileName.trim())) {
            return sendJson(res, 400, {
              success: false,
              error: 'Para registrarte como Fisioterapeuta debes adjuntar los 3 documentos obligatorios: Cédula, Tarjeta Profesional y Diploma Universitario.'
            });
          }

          const newPhysioRow = {
            id: 'phy_' + Date.now(),
            name: name.trim(),
            email: cleanEmail,
            password_hash: pwHash,
            role: 'physio',
            license_number: (licenseNumber || 'PENDIENTE-REV').trim(),
            specialty: (specialty || 'Fisioterapia y Rehabilitación').trim(),
            clinic: (clinic || 'Consulta Particular').trim(),
            experience_years: Number(body.experienceYears) || 1,
            patients_count: 0,
            status: 'pending',
            verified: false,
            documents: uploadedDocs,
            reviewed_docs: { idCard: false, license: false, diploma: false }
          };

          const ins = await supabaseRequest('physios', 'POST', newPhysioRow);
          if (!ins.ok) {
            return sendJson(res, 500, { success: false, error: 'No se pudo guardar el registro en la base de datos.' });
          }

          return sendJson(res, 201, {
            success: true,
            pendingApproval: true,
            emailConfirmationSent,
            authWarning,
            message: emailConfirmationSent
              ? 'Te enviamos un correo de confirmación y además un Administrador revisará tus 3 documentos antes de habilitar el Portal Clínico.'
              : 'Solicitud enviada. Un Administrador debe revisar y aprobar tus 3 documentos antes de poder ingresar.',
            user: mapPhysioRow(newPhysioRow)
          });
        }

        const newUserRow = {
          id: 'usr_' + Date.now(),
          name: name.trim(),
          email: cleanEmail,
          password_hash: pwHash,
          role: 'athlete',
          plan: plan || 'principiante',
          age: Number(body.age) || 19,
          weight: Number(body.weight) || 70,
          height: Number(body.height) || 175,
          level: body.level || 'Principiante',
          injury: body.injury || 'Ninguna'
        };

        const ins = await supabaseRequest('users', 'POST', newUserRow);
        if (!ins.ok) {
          return sendJson(res, 500, { success: false, error: 'No se pudo guardar el usuario en la base de datos.' });
        }

        const safeUser = mapUserRow(newUserRow);
        return sendJson(res, 201, {
          success: true,
          emailConfirmationSent,
          authWarning,
          message: emailConfirmationSent
            ? `¡Cuenta creada! Revisa tu correo (${cleanEmail}) y haz clic en el enlace de confirmación para activar tu cuenta.`
            : 'Usuario registrado exitosamente.',
          user: safeUser
        }, emailConfirmationSent ? {} : { 'Set-Cookie': buildSessionCookieHeader(req, safeUser) });
      }

      // 1B. REENVIAR CORREO DE CONFIRMACIÓN
      if (pathname === '/api/auth/resend-confirmation' && req.method === 'POST') {
        const body = await parseBody(req);
        const cleanEmail = (body.email || '').trim().toLowerCase();
        if (!cleanEmail) return sendJson(res, 400, { success: false, error: 'Correo electrónico requerido.' });

        const originUrl = getRequestOrigin(req);
        const redirectTo = `${originUrl}/?email_confirmed=1`;
        const resendRes = await supabaseAuthRequest(
          'resend',
          { type: 'signup', email: cleanEmail },
          `redirect_to=${encodeURIComponent(redirectTo)}`
        );
        if (!resendRes.ok) {
          const msg = (resendRes.data && (resendRes.data.msg || resendRes.data.message || resendRes.data.error_description)) || 'No se pudo reenviar el correo.';
          return sendJson(res, 400, { success: false, error: msg });
        }
        return sendJson(res, 200, { success: true, message: `Correo de confirmación reenviado a ${cleanEmail}.` });
      }

      // 2. SESIÓN ACTIVA POR COOKIE
      if (pathname === '/api/auth/me' && req.method === 'GET') {
        const sessUser = await getSessionUser(req);
        if (!sessUser) {
          return sendJson(res, 401, { success: false, authenticated: false, user: null });
        }
        return sendJson(res, 200, { success: true, authenticated: true, user: sessUser });
      }

      // 2B. CERRAR SESIÓN
      if (pathname === '/api/auth/logout' && req.method === 'POST') {
        return sendJson(res, 200, { success: true, message: 'Sesión cerrada correctamente.' }, {
          'Set-Cookie': buildClearCookieHeader(req)
        });
      }

      // 2C. INICIO DE SESIÓN (VERIFICADO CONTRA BASE DE DATOS + COOKIE HttpOnly)
      if (pathname === '/api/auth/login' && req.method === 'POST') {
        const body = await parseBody(req);
        const { email, password } = body;
        if (!email || !password) {
          return sendJson(res, 400, { success: false, error: 'Ingresa tu correo y contraseña.' });
        }

        const cleanEmail = email.trim().toLowerCase();

        // Buscar primero en tabla users (incluye atletas y administradores)
        const userRow = await findDbUserByEmail(cleanEmail);
        if (userRow) {
          let passwordValid = verifyPassword(password, userRow.password_hash);
          let emailNotConfirmed = false;

          // Verificar también contra Supabase Auth (para confirmar correo verificado en cuentas nuevas)
          if (userRow.role !== 'admin') {
            const authCheck = await supabaseAuthRequest('token', { email: cleanEmail, password }, 'grant_type=password');
            if (!authCheck.ok) {
              const errMsg = (authCheck.data && (authCheck.data.error_description || authCheck.data.msg || authCheck.data.message)) || '';
              if (/email not confirmed/i.test(errMsg)) {
                emailNotConfirmed = true;
              }
            } else {
              passwordValid = true;
            }
          }

          if (emailNotConfirmed) {
            return sendJson(res, 403, {
              success: false,
              emailNotConfirmed: true,
              email: cleanEmail,
              error: `Debes confirmar tu correo electrónico (${cleanEmail}) antes de iniciar sesión.`
            });
          }

          if (passwordValid) {
            const safeUser = mapUserRow(userRow);
            return sendJson(res, 200, { success: true, user: safeUser }, {
              'Set-Cookie': buildSessionCookieHeader(req, safeUser)
            });
          }
        }

        // Buscar en tabla physios
        const physioRow = await findDbPhysioByEmail(cleanEmail);
        if (physioRow) {
          let passwordValid = verifyPassword(password, physioRow.password_hash);
          const authCheck = await supabaseAuthRequest('token', { email: cleanEmail, password }, 'grant_type=password');
          if (!authCheck.ok) {
            const errMsg = (authCheck.data && (authCheck.data.error_description || authCheck.data.msg || authCheck.data.message)) || '';
            if (/email not confirmed/i.test(errMsg)) {
              return sendJson(res, 403, {
                success: false,
                emailNotConfirmed: true,
                email: cleanEmail,
                error: `Debes confirmar tu correo electrónico (${cleanEmail}) antes de ingresar.`
              });
            }
          } else {
            passwordValid = true;
          }

          if (passwordValid) {
            const st = physioRow.status || (physioRow.verified ? 'approved' : 'pending');
            if (st === 'pending') {
              return sendJson(res, 403, {
                success: false,
                pendingApproval: true,
                error: 'Acceso bloqueado: tu solicitud de Fisioterapeuta está en revisión hasta que un Administrador apruebe tus 3 documentos.'
              });
            }
            if (st === 'rejected') {
              return sendJson(res, 403, {
                success: false,
                rejected: true,
                error: 'Tu solicitud de Fisioterapeuta fue rechazada: ' + (physioRow.rejection_reason || 'Documentación incompleta.')
              });
            }
            const safePhysio = mapPhysioRow(physioRow);
            return sendJson(res, 200, { success: true, user: safePhysio }, {
              'Set-Cookie': buildSessionCookieHeader(req, safePhysio)
            });
          }
        }

        return sendJson(res, 401, { success: false, error: 'Credenciales inválidas. Verifica correo y contraseña.' });
      }

      // 3. CATÁLOGO DE EJERCICIOS Y PROTOCOLOS CLÍNICOS (100% DESDE BASE DE DATOS)
      if (pathname === '/api/catalog' && req.method === 'GET') {
        const sessUser = await getSessionUser(req);
        if (!sessUser) {
          return sendJson(res, 401, { success: false, error: 'Inicia sesión para cargar el catálogo.' });
        }
        const [exRes, rhRes] = await Promise.all([
          supabaseRequest('exercises', 'GET', null, 'select=*&order=sort_order.asc'),
          supabaseRequest('rehab_protocols', 'GET', null, 'select=*')
        ]);
        const exercises = (exRes.ok && Array.isArray(exRes.data) ? exRes.data : []).map(r => ({
          id: r.id,
          name: r.name,
          muscle: r.muscle,
          level: r.level,
          requiredTier: r.required_tier,
          series: r.series,
          reps: r.reps,
          rest: r.rest,
          tempo: r.tempo,
          icon: r.icon,
          videoCorrect: r.video_correct,
          videoIncorrect: r.video_incorrect,
          correct: r.correct_cue,
          incorrect: r.incorrect_cue,
          desc: r.description
        }));
        const rehabProtocols = {};
        (rhRes.ok && Array.isArray(rhRes.data) ? rhRes.data : []).forEach(r => {
          rehabProtocols[r.slug] = {
            name: r.name,
            exerciseId: r.exercise_id,
            contraindications: r.contraindications,
            exercises: Array.isArray(r.exercises) ? r.exercises : []
          };
        });
        return sendJson(res, 200, { success: true, exercises, rehabProtocols });
      }

      // 4. CAMBIO DE MEMBRESÍA
      if (pathname === '/api/auth/upgrade' && req.method === 'POST') {
        const sessUser = await getSessionUser(req);
        if (!sessUser) return sendJson(res, 401, { success: false, error: 'Sesión requerida.' });

        const body = await parseBody(req);
        const plan = body.plan || body.newPlan;
        const targetEmail = (sessUser.role === 'admin' && body.email ? body.email : sessUser.email).trim().toLowerCase();
        if (!plan) return sendJson(res, 400, { success: false, error: 'Plan requerido.' });

        const upd = await supabaseRequest('users', 'PATCH', { plan }, `email=eq.${encodeURIComponent(targetEmail)}`);
        if (!upd.ok || !Array.isArray(upd.data) || !upd.data.length) {
          return sendJson(res, 404, { success: false, error: 'Usuario no encontrado.' });
        }
        const safeUser = mapUserRow(upd.data[0]);
        const extra = sessUser.role === 'admin' && targetEmail !== sessUser.email
          ? {}
          : { 'Set-Cookie': buildSessionCookieHeader(req, safeUser) };
        return sendJson(res, 200, { success: true, message: 'Plan actualizado a ' + plan, user: safeUser }, extra);
      }

      // 5. PORTAL DE FISIOTERAPEUTAS: PACIENTES Y PRESCRIPCIONES
      if (pathname === '/api/physio/patients' && req.method === 'GET') {
        const sessClinician = await getSessionUser(req);
        if (!sessClinician || !['physio', 'admin'].includes(sessClinician.role)) {
          return sendJson(res, 403, { success: false, error: 'Acceso restringido a Fisioterapeutas aprobados o Administradores.' });
        }
        const [uRes, rxRes] = await Promise.all([
          supabaseRequest('users', 'GET', null, 'select=*&role=eq.athlete&order=created_at.desc'),
          supabaseRequest('prescriptions', 'GET', null, 'select=*&order=created_at.desc')
        ]);
        const patients = (uRes.ok && Array.isArray(uRes.data) ? uRes.data : []).map(mapUserRow);
        const prescriptions = (rxRes.ok && Array.isArray(rxRes.data) ? rxRes.data : []).map(mapPrescriptionRow);
        return sendJson(res, 200, { success: true, patients, prescriptions });
      }

      if (pathname === '/api/physio/prescribe' && req.method === 'POST') {
        const sessClinician = await getSessionUser(req);
        if (!sessClinician || !['physio', 'admin'].includes(sessClinician.role)) {
          return sendJson(res, 403, { success: false, error: 'Solo Fisioterapeutas aprobados o Administradores pueden emitir prescripciones.' });
        }
        const body = await parseBody(req);
        const { patientEmail, patientName, diagnosis, exercises } = body;
        if (!patientEmail || !diagnosis) {
          return sendJson(res, 400, { success: false, error: 'Faltan datos de la prescripción.' });
        }
        const row = {
          id: 'rx_' + Date.now(),
          patient_email: patientEmail.trim().toLowerCase(),
          patient_name: patientName || 'Paciente FitHome',
          physio_name: sessClinician.name || 'Fisioterapeuta Certificado',
          diagnosis: diagnosis.trim(),
          exercises: Array.isArray(exercises) ? exercises : [],
          status: 'Activa',
          date: new Date().toISOString().split('T')[0]
        };
        const ins = await supabaseRequest('prescriptions', 'POST', row);
        if (!ins.ok) {
          return sendJson(res, 500, { success: false, error: 'No se pudo guardar la prescripción.' });
        }
        return sendJson(res, 201, { success: true, prescription: mapPrescriptionRow(row) });
      }

      // 6. HISTORIAL DE ENTRENAMIENTOS (100% BASE DE DATOS)
      if (pathname === '/api/workouts' && req.method === 'GET') {
        const sessUser = await getSessionUser(req);
        if (!sessUser) return sendJson(res, 401, { success: false, error: 'Sesión requerida.' });

        const reqEmail = (parsedUrl.searchParams.get('email') || '').trim().toLowerCase();
        const emailFilter = ['admin', 'physio'].includes(sessUser.role) && reqEmail ? reqEmail : sessUser.email.toLowerCase();
        const query = `select=*&email=eq.${encodeURIComponent(emailFilter)}&order=created_at.desc&limit=100`;
        const wRes = await supabaseRequest('workouts', 'GET', null, query);
        const workouts = (wRes.ok && Array.isArray(wRes.data) ? wRes.data : []).map(mapWorkoutRow);
        return sendJson(res, 200, { success: true, workouts });
      }

      if (pathname === '/api/workouts' && req.method === 'POST') {
        const sessUser = await getSessionUser(req);
        if (!sessUser) return sendJson(res, 401, { success: false, error: 'Sesión requerida.' });

        const body = await parseBody(req);
        const { exerciseName, muscle, series, reps, tempo, rpe, eva, durationSec } = body;
        if (!exerciseName) return sendJson(res, 400, { success: false, error: 'Nombre del ejercicio requerido.' });

        const numSeries = Number(series) || 3;
        const row = {
          id: 'wrk_' + Date.now(),
          email: sessUser.email.toLowerCase(),
          user_name: sessUser.name || 'Atleta FitHome',
          exercise_name: exerciseName,
          muscle: muscle || 'General',
          series: numSeries,
          reps: String(reps || '10-12'),
          tempo: tempo || '3-1-2-0',
          rpe: Number(rpe) || 7,
          eva: Number(eva) || 0,
          calories_burned: Math.round(numSeries * 28 + 120),
          duration_sec: Number(durationSec) || 45,
          date: new Date().toISOString().split('T')[0]
        };
        const ins = await supabaseRequest('workouts', 'POST', row);
        if (!ins.ok) return sendJson(res, 500, { success: false, error: 'No se pudo guardar el entrenamiento.' });
        return sendJson(res, 201, { success: true, workout: mapWorkoutRow(row) });
      }

      // 7. PANEL DE ADMINISTRACIÓN (100% BASE DE DATOS)
      if (pathname === '/api/admin/overview' && req.method === 'GET') {
        const sessAdmin = await getSessionUser(req);
        if (!sessAdmin || sessAdmin.role !== 'admin') {
          return sendJson(res, 403, { success: false, error: 'Acceso restringido a Administradores.' });
        }
        const [uRes, pRes, rxRes, wRes, txRes, settings] = await Promise.all([
          supabaseRequest('users', 'GET', null, 'select=*&order=created_at.desc'),
          supabaseRequest('physios', 'GET', null, 'select=*&order=created_at.desc'),
          supabaseRequest('prescriptions', 'GET', null, 'select=id'),
          supabaseRequest('workouts', 'GET', null, 'select=id'),
          supabaseRequest('nequi_payments', 'GET', null, 'select=*&order=created_at.desc&limit=100'),
          getAppSettings()
        ]);

        const users = (uRes.ok && Array.isArray(uRes.data) ? uRes.data : []).map(mapUserRow);
        const physios = (pRes.ok && Array.isArray(pRes.data) ? pRes.data : []).map(mapPhysioRow);
        const transactions = (txRes.ok && Array.isArray(txRes.data) ? txRes.data : []).map(mapPaymentRow);
        const totalRevenueCOP = transactions
          .filter(t => t.status === 'APPROVED')
          .reduce((sum, t) => sum + (Number(t.amountCOP) || 0), 0);

        return sendJson(res, 200, {
          success: true,
          stats: {
            totalUsers: users.length,
            pendingPhysios: physios.filter(p => (p.status || 'pending') === 'pending').length,
            approvedPhysios: physios.filter(p => p.status === 'approved').length,
            totalWorkouts: wRes.ok && Array.isArray(wRes.data) ? wRes.data.length : 0,
            totalPrescriptions: rxRes.ok && Array.isArray(rxRes.data) ? rxRes.data.length : 0,
            totalRevenueCOP
          },
          users,
          physios,
          transactions,
          nequi: settings.nequi
        });
      }

      if (pathname === '/api/admin/physios/review' && req.method === 'POST') {
        const sessAdmin = await getSessionUser(req);
        if (!sessAdmin || sessAdmin.role !== 'admin') {
          return sendJson(res, 403, { success: false, error: 'Solo un Administrador autenticado puede revisar documentos.' });
        }
        const body = await parseBody(req);
        const { physioId, decision, reviewedDocs, rejectionReason } = body;
        if (!physioId || !['approved', 'rejected'].includes(decision)) {
          return sendJson(res, 400, { success: false, error: 'Parámetros de revisión inválidos.' });
        }

        if (decision === 'approved') {
          const rd = reviewedDocs || {};
          if (!rd.idCard || !rd.license || !rd.diploma) {
            return sendJson(res, 400, {
              success: false,
              error: 'Debes revisar y marcar TODOS los papeles (Cédula, Tarjeta Profesional y Diploma) antes de aprobar.'
            });
          }
        }

        const patch = {
          status: decision,
          verified: decision === 'approved',
          reviewed_docs: decision === 'approved'
            ? { idCard: true, license: true, diploma: true }
            : (reviewedDocs || { idCard: false, license: false, diploma: false }),
          reviewed_by: sessAdmin.name || 'Administrador FitHome IA',
          reviewed_at: new Date().toISOString(),
          rejection_reason: decision === 'approved' ? null : (rejectionReason || 'Documentos incompletos o no verificables.')
        };

        const upd = await supabaseRequest('physios', 'PATCH', patch, `id=eq.${encodeURIComponent(physioId)}`);
        if (!upd.ok || !Array.isArray(upd.data) || !upd.data.length) {
          return sendJson(res, 404, { success: false, error: 'Fisioterapeuta no encontrado.' });
        }
        const updated = mapPhysioRow(upd.data[0]);
        return sendJson(res, 200, {
          success: true,
          message: decision === 'approved'
            ? `Fisioterapeuta ${updated.name} aprobado correctamente.`
            : `Solicitud de ${updated.name} rechazada.`,
          physio: updated
        });
      }

      // 8. CONFIGURACIÓN DE QR NEQUI PARA NEGOCIOS (GUARDADO EN BASE DE DATOS)
      if ((pathname === '/api/payments/nequi/config' || pathname === '/api/config/nequi') && req.method === 'GET') {
        const sessUser = await getSessionUser(req);
        if (!sessUser) return sendJson(res, 401, { success: false, error: 'Sesión requerida.' });
        const settings = await getAppSettings();
        return sendJson(res, 200, { success: true, nequi: settings.nequi, prices: settings.prices });
      }

      if (pathname === '/api/config/nequi' && req.method === 'POST') {
        const sessAdmin = await getSessionUser(req);
        if (!sessAdmin || sessAdmin.role !== 'admin') {
          return sendJson(res, 403, { success: false, error: 'Solo el Administrador puede actualizar el QR de Nequi.' });
        }
        const body = await parseBody(req);
        const ops = [];
        if (typeof body.nequiBusinessName === 'string') ops.push(upsertAppSetting('nequi_business_name', body.nequiBusinessName.trim()));
        if (typeof body.nequiPhone === 'string') ops.push(upsertAppSetting('nequi_phone', body.nequiPhone.trim()));
        if (typeof body.nequiInstructions === 'string') ops.push(upsertAppSetting('nequi_instructions', body.nequiInstructions.trim()));
        if (typeof body.nequiQrImage === 'string') ops.push(upsertAppSetting('nequi_qr_image', body.nequiQrImage.trim()));
        await Promise.all(ops);
        const settings = await getAppSettings();
        return sendJson(res, 200, {
          success: true,
          message: 'Configuración de QR Nequi Negocios guardada en la base de datos.',
          nequi: settings.nequi
        });
      }

      // 9. ENVÍO DE COMPROBANTE NEQUI NEGOCIOS
      if (pathname === '/api/payments/nequi/submit' && req.method === 'POST') {
        const sessUser = await getSessionUser(req);
        if (!sessUser) return sendJson(res, 401, { success: false, error: 'Inicia sesión antes de enviar tu comprobante.' });

        const body = await parseBody(req);
        const cleanPlan = body.plan === 'elite' ? 'elite' : 'pro';
        const settings = await getAppSettings();
        const amountCOP = cleanPlan === 'elite' ? settings.prices.elite : settings.prices.pro;
        const cleanRef = `FH-NEQUI-${cleanPlan.toUpperCase()}-${Date.now()}`;

        const txRow = {
          id: 'nq_' + Date.now(),
          reference: cleanRef,
          email: sessUser.email.toLowerCase(),
          user_name: sessUser.name || 'Atleta FitHome',
          plan: cleanPlan,
          amount_cop: amountCOP,
          nequi_receipt_ref: (body.receiptRef || 'QR-NEQUI-' + Date.now().toString().slice(-6)).trim(),
          receipt_file_name: (body.receiptFileName || 'comprobante_nequi.jpg').trim(),
          status: 'APPROVED',
          verified_by: 'Validación QR Nequi'
        };

        const ins = await supabaseRequest('nequi_payments', 'POST', txRow);
        if (!ins.ok) return sendJson(res, 500, { success: false, error: 'No se pudo registrar el pago.' });

        let updatedUser = Object.assign({}, sessUser, { plan: cleanPlan });
        if (sessUser.role !== 'admin') {
          const upd = await supabaseRequest('users', 'PATCH', { plan: cleanPlan }, `email=eq.${encodeURIComponent(sessUser.email.toLowerCase())}`);
          if (upd.ok && Array.isArray(upd.data) && upd.data.length) {
            updatedUser = mapUserRow(upd.data[0]);
          }
        }

        const extraHeaders = sessUser.role === 'admin' ? {} : { 'Set-Cookie': buildSessionCookieHeader(req, updatedUser) };
        return sendJson(res, 200, {
          success: true,
          transaction: mapPaymentRow(txRow),
          user: updatedUser
        }, extraHeaders);
      }

      // 10. VOZ DE ENTRENADORES (AUDIO OFICIAL O ELEVENLABS SI HAY VARIABLE DE ENTORNO)
      if (pathname === '/api/tts/speak' && req.method === 'POST') {
        const sessUser = await getSessionUser(req);
        if (!sessUser) return sendJson(res, 401, { success: false, error: 'Sesión requerida.' });

        const body = await parseBody(req);
        const { text, coach = 'alex' } = body;
        if (!text) return sendJson(res, 400, { success: false, error: 'Texto requerido.' });

        const selectedCoach = ELEVENLABS_VOICES[coach] || ELEVENLABS_VOICES.alex;
        const officialSampleAudio = coach === 'alex' ? '/assets/audio/alex_marto.mp3' : '/assets/audio/elena_marilyn.mp3';
        const apiKey = getElevenLabsKey();

        if (!apiKey) {
          return sendJson(res, 200, {
            success: true,
            source: 'official_audio',
            audioUrl: officialSampleAudio,
            voice: selectedCoach
          });
        }

        const hash = crypto.createHash('md5').update(selectedCoach.id + '_' + text.trim()).digest('hex');
        const cacheFile = path.join(AUDIO_CACHE_DIR, `${hash}.mp3`);
        if (fs.existsSync(cacheFile)) {
          return sendJson(res, 200, {
            success: true,
            source: 'cache',
            audioUrl: '/assets/audio_cache/' + hash + '.mp3',
            voice: selectedCoach
          });
        }

        try {
          const postData = JSON.stringify({
            text: text.trim(),
            model_id: 'eleven_multilingual_v2',
            voice_settings: { stability: 0.45, similarity_boost: 0.80, style: 0.25, use_speaker_boost: true }
          });

          const audioBuffer = await new Promise((resolve, reject) => {
            const ttsReq = https.request({
              hostname: 'api.elevenlabs.io',
              path: `/v1/text-to-speech/${selectedCoach.id}`,
              method: 'POST',
              headers: {
                'Accept': 'audio/mpeg',
                'Content-Type': 'application/json',
                'xi-api-key': apiKey,
                'Content-Length': Buffer.byteLength(postData)
              }
            }, (ttsRes) => {
              const chunks = [];
              ttsRes.on('data', c => chunks.push(c));
              ttsRes.on('end', () => {
                if (ttsRes.statusCode >= 200 && ttsRes.statusCode < 300) {
                  resolve(Buffer.concat(chunks));
                } else {
                  reject(new Error('TTS status ' + ttsRes.statusCode));
                }
              });
            });
            ttsReq.on('error', reject);
            ttsReq.write(postData);
            ttsReq.end();
          });

          fs.writeFileSync(cacheFile, audioBuffer);
          return sendJson(res, 200, {
            success: true,
            source: 'live',
            audioUrl: '/assets/audio_cache/' + hash + '.mp3',
            voice: selectedCoach
          });
        } catch (err) {
          return sendJson(res, 200, {
            success: true,
            source: 'official_audio',
            audioUrl: officialSampleAudio,
            voice: selectedCoach
          });
        }
      }

      return sendJson(res, 404, { success: false, error: 'Ruta no encontrada.' });
    } catch (err) {
      console.error('API Error:', err);
      return sendJson(res, 500, { success: false, error: 'Error interno del servidor.' });
    }
  }

  // ================= ARCHIVOS ESTÁTICOS SEGUROS =================
  let safePath = decodeURIComponent(pathname === '/' ? '/index.html' : pathname);
  const resolved = path.resolve(PUBLIC_DIR, '.' + safePath);

  // Bloquear acceso público a código de servidor, .env, .git o backend/
  if (
    !resolved.startsWith(PUBLIC_DIR) ||
    safePath.startsWith('/backend') ||
    safePath.startsWith('/.git') ||
    safePath.endsWith('.env') ||
    safePath.endsWith('server.js') ||
    safePath.endsWith('render.yaml') ||
    safePath.endsWith('package.json')
  ) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=UTF-8' });
    return res.end('Acceso denegado');
  }

  fs.stat(resolved, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=UTF-8' });
      return res.end('Archivo no encontrado');
    }

    const ext = path.extname(resolved).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const totalSize = stats.size;
    const range = req.headers.range;

    if (range && (ext === '.mp3' || ext === '.wav')) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
      if (m) {
        const start = m[1] ? parseInt(m[1], 10) : 0;
        const end = m[2] ? Math.min(parseInt(m[2], 10), totalSize - 1) : totalSize - 1;
        if (start >= 0 && start <= end && end < totalSize) {
          res.writeHead(206, {
            'Content-Range': `bytes ${start}-${end}/${totalSize}`,
            'Accept-Ranges': 'bytes',
            'Content-Length': (end - start) + 1,
            'Content-Type': contentType,
            'Cache-Control': 'public, max-age=3600'
          });
          return fs.createReadStream(resolved, { start, end }).pipe(res);
        }
      }
    }

    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': totalSize,
      'Accept-Ranges': 'bytes',
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600'
    });
    fs.createReadStream(resolved).pipe(res);
  });
});

server.listen(PORT, () => {
  console.log(`FitHome IA activo en puerto ${PORT}`);
});
