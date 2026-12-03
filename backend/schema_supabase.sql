-- =====================================================================
-- FITHOME IA · ESQUEMA DE BASE DE DATOS PARA SUPABASE (PostgreSQL)
-- Tablas: users, physios, workouts, prescriptions, nequi_payments
-- =====================================================================

-- 1. Tabla de Atletas / Usuarios
CREATE TABLE IF NOT EXISTS public.users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'athlete',
  plan TEXT NOT NULL DEFAULT 'principiante',
  age INTEGER DEFAULT 19,
  weight NUMERIC(5,2) DEFAULT 70,
  height INTEGER DEFAULT 175,
  level TEXT DEFAULT 'Principiante',
  injury TEXT DEFAULT 'Ninguna',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Tabla de Fisioterapeutas (con Verificación Obligatoria por Administrador)
CREATE TABLE IF NOT EXISTS public.physios (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'physio',
  license_number TEXT NOT NULL,
  specialty TEXT NOT NULL,
  clinic TEXT DEFAULT 'Consulta Particular',
  experience_years INTEGER DEFAULT 1,
  patients_count INTEGER DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  documents JSONB NOT NULL DEFAULT '[]'::jsonb,
  reviewed_docs JSONB NOT NULL DEFAULT '{"idCard": false, "license": false, "diploma": false}'::jsonb,
  reviewed_by TEXT,
  reviewed_at TIMESTAMPTZ,
  rejection_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Tabla de Entrenamientos y Progreso Diario
CREATE TABLE IF NOT EXISTS public.workouts (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  user_name TEXT,
  exercise_name TEXT NOT NULL,
  muscle TEXT DEFAULT 'General',
  series INTEGER DEFAULT 3,
  reps TEXT DEFAULT '10-12',
  tempo TEXT DEFAULT '3-1-2-0',
  rpe INTEGER DEFAULT 7,
  eva INTEGER DEFAULT 0,
  calories_burned INTEGER DEFAULT 45,
  duration_sec INTEGER DEFAULT 45,
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Tabla de Prescripciones Clínicas y Nutricionales
CREATE TABLE IF NOT EXISTS public.prescriptions (
  id TEXT PRIMARY KEY,
  patient_email TEXT NOT NULL,
  patient_name TEXT NOT NULL,
  physio_name TEXT NOT NULL,
  diagnosis TEXT NOT NULL,
  exercises JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'Activa',
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Tabla de Pagos con QR de Nequi para Negocios (COP)
CREATE TABLE IF NOT EXISTS public.nequi_payments (
  id TEXT PRIMARY KEY,
  reference TEXT UNIQUE NOT NULL,
  email TEXT NOT NULL,
  user_name TEXT,
  plan TEXT NOT NULL,
  amount_cop INTEGER NOT NULL,
  nequi_receipt_ref TEXT,
  receipt_file_name TEXT,
  status TEXT NOT NULL DEFAULT 'APPROVED' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  verified_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_workouts_email_date ON public.workouts(email, date DESC);
CREATE INDEX IF NOT EXISTS idx_physios_status ON public.physios(status);
CREATE INDEX IF NOT EXISTS idx_nequi_payments_email ON public.nequi_payments(email);
CREATE INDEX IF NOT EXISTS idx_prescriptions_patient_email ON public.prescriptions(patient_email);
