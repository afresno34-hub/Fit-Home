# INFORME EJECUTIVO Y TÉCNICO: PROYECTO FITHOME IA
## «Entrena en Cada Rincón — El Gimnasio y la Clínica en Casa»

> **Fecha de Emisión:** Noviembre de 2026  
> **Versión del Proyecto:** v2.1 (Producción Local)  
> **Modelo Tecnológico:** 100% Software Inteligente (Zero Hardware, Zero Cámaras Invasivas)  
> **Mercado Primario:** Colombia (Moneda: COP)  
> **Ambientes Locales Activos:**  
> • Plataforma Web: [http://localhost:8080](http://localhost:8080)  
> • Presentación Oficial del Pitch: [http://localhost:3000](http://localhost:3000)

---

## 📑 TABLA DE CONTENIDO
1. [¿Qué es el Proyecto?](#1-qué-es-el-proyecto)
2. [¿A Quién está Dirigido? (Mercado Objetivo & Arquetipos)](#2-a-quién-está-dirigido-mercado-objetivo)
3. [¿Cómo Funciona? (Arquitectura & Flujo del Usuario)](#3-cómo-funciona-arquitectura--flujo-de-usuario)
4. [Todo lo que Tenemos (Activos & Funcionalidades Construidas)](#4-todo-lo-que-tenemos-estado-actual-del-producto)
5. [Todo lo que Estamos Haciendo (Fase Presente & Enfoque Actual)](#5-todo-lo-que-estamos-haciendo-fase-presente)
6. [Todo lo que Haremos (Hoja de Ruta & Proyección a 3 Años)](#6-todo-lo-que-haremos-hoja-de-ruta--futuro)
7. [Modelo Financiero y Distribución de Inversión](#7-modelo-financiero-y-distribución-de-la-inversión)
8. [Matriz Competitiva y Ventaja Injusta](#8-matriz-competitiva-y-ventaja-injusta)

---

## 1. ¿QUÉ ES EL PROYECTO?

**FitHome IA** es un ecosistema digital de salud, acondicionamiento físico y telerehabilitación que transforma cualquier espacio del hogar en un gimnasio inteligente y una clínica de readaptación física.

### El Problema que Resuelve
En Colombia y Latinoamérica, el entrenamiento físico tradicional enfrenta 3 barreras críticas que causan más del **80% de deserción en los primeros 90 días**:
1. **Fricción de Tiempo y Desplazamiento:** El tráfico y las jornadas laborales extensas hacen inviable trasladarse de 60 a 90 minutos diarios hacia un gimnasio comercial.
2. **Entrenamiento a Ciegas y Alto Riesgo Lesivo:** Entrenar en casa con videos genéricos de YouTube o redes sociales no ofrece corrección postural ni dosificación de carga; los usuarios terminan con lumbalgias, tendinopatías o lesiones meniscales por mala técnica.
3. **Brecha Económica y de Acceso Clínico:** Contratar a un entrenador personal presencial ($300.000 - $600.000 COP/mes) o acceder a consultas particulares de fisioterapia y nutrición ($120.000 - $200.000 COP por sesión) es inalcanzable para la mayoría de la población productiva.

### La Solución FitHome IA
FitHome IA democratiza la biomecánica y la salud postural mediante una solución **100% basada en software**:
- **Inteligencia Artificial Conversacional y Biomecánica:** Dos entrenadores inteligentes especializados:
  - **Coach Alex (Voz Oficial Marto):** Especialista en hipertrofia, acondicionamiento y dosificación del **Tiempo Bajo Tensión (TUT)**.
  - **Coach Elena (Voz Oficial Marilyn):** Especialista en fisioterapia clínica, movilidad y readaptación de lesiones.
- **Videos Explicativos de Técnica Dual:** Cada ejercicio cuenta con videos comparativos que enseñan simultáneamente:
  - 🟢 **Cómo DEBE hacerse:** Alineación articular, tempo excéntrico y activación.
  - 🔴 **Cómo NO debe hacerse:** Errores comunes que provocan hernias, pinzamientos o desgaste patelar.
- **Conexión Clínica Directa:** Integra a **Fisioterapeutas y Nutricionistas Colegiados** que supervisan pacientes en tiempo real, prescriben terapias y ajustan pautas nutricionales antiinflamatorias.
- **Cero Hardware:** Funciona en cualquier celular, tablet o laptop sin requerir cámaras encendidas, sensores ni dispositivos Arduino, preservando la privacidad y eliminando barreras de costo.

---

## 2. ¿A QUIÉN ESTÁ DIRIGIDO? (Mercado Objetivo)

FitHome IA se dirige a un mercado validado con cifras oficiales del DANE y MinTIC en Colombia:

```mermaid
graph TD
    TAM["TAM: \$624.000M COP/año (30M Adultos Productivos DANE)"] --> SAM["SAM: \$4.992M COP/año (5-8M con Hábitos Digitales y MinTIC >80%)"]
    SAM --> SOM["SOM Año 1: \$187.2M COP (1.000 Usuarios Iniciales: \$15.6M/mes)"]
```

### Segmentos de Usuarios (Arquetipos):

#### 1. Profesionales y Trabajadores Ocupados (25 - 55 años)
- **Perfil:** Personas con jornadas de trabajo presencial o remoto (home office), con escaso tiempo libre para desplazarse a un gimnasio.
- **Necesidad:** Rutinas cortas (25 a 45 min), altamente eficientes, basadas en ciencia y adaptables al equipo disponible (peso corporal o mancuernas).

#### 2. Personas con Antecedentes de Lesiones o Dolor Crónico
- **Perfil:** Usuarios que han sufrido de dolor lumbar (L4-L5/S1), molestias en rodilla (condromalacia, meniscos), pinzamiento de hombro o rectificación cervical.
- **Necesidad:** Entrenar sin miedo; requieren ejercicios terapéuticos validados, escala EVA de dolor y advertencias estrictas sobre qué posturas están contraindicadas.

#### 3. Principiantes y Sedentarios
- **Perfil:** Personas que sienten intimidación o vergüenza en gimnasios tradicionales y buscan un acompañamiento empático y progresivo desde nivel 0.
- **Necesidad:** Instrucción paso a paso a costo $0 COP inicial.

#### 4. Fisioterapeutas y Nutricionistas Colegiados (Segmento B2B)
- **Perfil:** Profesionales de la salud que buscan expandir su cartera de pacientes privados mediante una plataforma de telerehabilitación que automatiza el seguimiento biomecánico y nutricional.

---

## 3. ¿CÓMO FUNCIONA? (Arquitectura & Flujo de Usuario)

```mermaid
sequenceDiagram
    autonumber
    actor U as Usuario
    participant AG as Auth Gate
    participant CB as Chatbot IA (Alex / Elena)
    participant RE as Motor de Rutinas & TUT
    participant VP as Visualizador Video Dual & 3D
    participant CP as Portal Clínico (Fisio/Nutri)

    U->>AG: Ingresa a la plataforma
    alt No Autenticado
        AG-->>U: Muestra Bloqueo con Opciones de Login / Registro / Demo
    else Autenticado
        AG->>CB: Desbloquea Asistente con Nombre y Plan
        U->>CB: Selecciona Área o Escribe Indicaciones
        CB->>RE: Procesa Área, Nivel, Biometría (Edad/Peso) y Molestias
        RE->>CB: Genera Tarjeta de Rutina (Series, Reps, TUT y Secuencia)
        RE->>VP: Sincroniza Ejercicio Primario (Cómo Debe vs Cómo NO Debe hacerse)
        opt Requiere Fisioterapia
            U->>CP: Solicita Consulta Clínica Directa (Plan Elite)
            CP-->>U: Prescribe Ejercicio Terapéutico y Dieta Antiinflamatoria
        end
    end
```

### El Paso a Paso del Sistema:
1. **Filtro de Autenticación Previo (Auth Gate):** Antes de iniciar la conversación, el sistema valida la identidad del usuario para asegurar la persistencia de su historial médico y biométrico.
2. **Evaluación Biométrica Inicial (Fase 4, Paso 1):** Captura la **Edad** y el **Peso (kg)** para dosificar la curva de fatiga, el descanso y el Tiempo Bajo Tensión (**TUT**).
3. **Selección de Rama (Fortalecimiento vs Lesión):**
   - Si busca **Fuerza o Hipertrofia**, se activa el **Coach Alex**.
   - Si indica **Dolor o Rehabilitación**, se activa la **Coach Elena**, evaluando la articulación y la intensidad en la escala EVA (1 al 10).
4. **Acomodación de la Rutina Específica:**
   - La IA selecciona una secuencia compuesta: Ejercicio Primario, Accesorio y Finisher de Core/Estabilidad.
   - Prescribe el tempo exacto (ej. `3-1-1-0`: 3 segundos bajando en control excéntrico, 1 segundo en el punto de máxima contracción).
5. **Ejecución Asistida:**
   - Carga simultánea del video con técnica óptima y el video con errores lesivos.
   - Activación de cronómetro de series con alarmas sonoras.
   - Explicación hablada mediante las voces humanas oficiales de ElevenLabs.

---

## 4. TODO LO QUE TENEMOS (Estado Actual del Producto)

La plataforma cuenta con una base de código robusta, modular y totalmente funcional:

### Infraestructura y Servidores Locales
- **FitHome IA Web Platform (Puerto 8080):** Servidor HTTP en Node.js sirviendo la aplicación SPA con Tailwind CSS, FontAwesome e interactividad nativa en tiempo real.
- **FitHome Pitch Presentation (Puerto 3000):** Presentación interactiva de 16 diapositivas completas que cubre las 17 páginas del documento oficial ante inversionistas, con cronómetro de 5 minutos, preguntas de empresarios y reglas de oro de oratoria.

### Inteligencia y Audio Neuronal
- **Integración de Voces Oficiales ElevenLabs (Cero Voz Robótica):**
  - **Coach Alex:** Voz oficial **Marto** (`ojGau167OE7nUATM1xDa`), audio MP3 nativo de 213 KB integrado.
  - **Coach Elena:** Voz oficial **Marilyn** (`lfqEVcJajtKrb24tqe31`), audio MP3 nativo de 127 KB integrado.
  - Modal con reproductores de audio embebidos y soporte para clave de API dinámica para síntesis ilimitada.

### Chatbot Inteligente & Control de Sesión
- **Auth Gate Obligatorio:** Bloqueo reactivo que exige inicio de sesión antes de interactuar con el chatbot.
- **Modo Demo Instantáneo (`quickDemoLogin`):** Permite evaluar la experiencia en 1 clic como "Roberto Valdés (Plan Pro)".
- **Procesador de Lenguaje Natural (NLP):** Entiende texto libre sobre áreas musculares, lesiones específicas, edad, peso y nivel de entrenamiento.

### Biomecánica & Videos Comparativos Duales
- **Catálogo Integral de Ejercicios:** Rutinas estructuradas para **Piernas & Glúteos**, **Pecho & Tríceps**, **Espalda & Dorsales**, **Hombros & Brazos**, **Core & Abdomen**, **Full Body** y **Protocolos Clínicos de Lesión**.
- **Reproductor Dual:** Switcher interactivo entre **«Cómo DEBE hacerse»** y **«Cómo NO debe hacerse»** con anotaciones anatómicas.
- **Dosificador TUT:** Cronómetro de series con tiempos de tensión excéntrica dosificados.

### Portal Clínico y Nutricional
- Módulo de pacientes con diagnóstico, registro de dolor EVA (1-10) y tipo de membresía.
- Modal de prescripción dual: emisión de **Tratamiento de Ejercicio Terapéutico** y **Pautas Nutricionales Antiinflamatorias** (calorías, proteínas e hidratación).

### Modelo Financiero en Moneda Colombiana (COP)
- **Plan Principiante:** **$0 COP** (Gratis).
- **Plan Pro Fitness:** **~$40.000 COP / mes**.
- **Plan Elite & Fisio VIP:** **~$80.000 COP / mes**.
- Badges de recaudos integrados para Colombia: **Nequi, Daviplata, PSE y Tarjetas**.

---

## 5. TODO LO QUE ESTAMOS HACIENDO (Fase Presente)

Actualmente nos encontramos ejecutando las actividades correspondientes a la etapa de **Validación Pre-Comercial y Afiliación Piloto**:

1. **Refinamiento del Algoritmo de Detección Coloquial:**
   - Ajustando el diccionario del chatbot para interpretar expresiones cotidianas colombianas sobre dolencias físicas (ej. *"me duele la cintura"*, *"siento un corrientazo en la pierna"*, *"tengo la rodilla hinchada"*, *"quiero sacar pecho pero sin fregarme el hombro"*).
2. **Reclutamiento de la Red Piloto de Especialistas:**
   - Vinculando a los primeros 5 fisioterapeutas y 3 nutricionistas en Bogotá y Medellín para validar la usabilidad del Portal Clínico y calibrar los protocolos de prescripción digital.
3. **Simulación y Entrenamiento del Pitch de Inversión:**
   - Ensayando la presentación de 5 minutos mediante el servidor en `http://localhost:3000`, cronometrando los 11 bloques temáticos y preparando las respuestas a las 10 preguntas críticas de empresarios.
4. **Optimización de Tiempos de Carga y Rendimiento:**
   - Asegurando que el streaming de videos comparativos y audio neuronal cargue en menos de 1.5 segundos en redes móviles 4G promedio de Colombia.
5. **Auditoría de Cumplimiento Regulatorio de Datos de Salud:**
   - Adecuando la estructura de almacenamiento de datos conforme a la **Ley 1581 de 2012 de Protección de Datos Personales (Habeas Data)** en Colombia para la custodia de historiales clínicos.

---

## 6. TODO LO QUE HAREMOS (Hoja de Ruta & Futuro)

Nuestra visión a 3 años está dividida en tres horizontes estratégicos claros:

```mermaid
timeline
    title Hoja de Ruta Estratégica FitHome IA (2026 - 2029)
    Año 1 (2026 - 2027) : Tracción SOM : 1.000 usuarios activos (\$15.6M COP/mes) : PWA Móvil para iOS y Android : Pasarela Wompi/PSE automatizada : Inversión Semilla de \$45M COP
    Año 2 (2027 - 2028) : Escala Nacional SAM : 3.500 suscriptores de pago : Facturación \$499.2M COP/año : Integración con Apple Health y Google Fit : Algoritmo predictivo de sobreentrenamiento
    Año 3 (2028 - 2029) : Expansión B2B & LATAM : 10.000+ usuarios : Facturación \$1.092M COP/año (Margen >60%) : Alianzas con EPS y ARL (Sura, Bolívar, Positiva) : Internacionalización a México y Perú
```

### Año 1: Tracción y Conquista del SOM (1.000 Usuarios)
- **Objetivo Financiero:** Facturación de **$15.600.000 COP / mes** (**$187.200.000 COP anuales**).
- **Hitos Técnicos:**
  - Conversión de la plataforma en Progressive Web App (PWA) instalable directamente en teléfonos Android e iOS sin pasar por tiendas tradicionales.
  - Automatización total del cobro recurrente con Wompi / PayU Colombia para cobros automáticos en Nequi y tarjetas.
  - Validación del programa piloto de tele-rehabilitación con 100 pacientes activos con lumbalgia y condromalacia.

### Año 2: Expansión Nacional y Sincronización con Wearables (SAM)
- **Objetivo Financiero:** **3.500 suscriptores de pago** con una facturación proyectada de **$499.200.000 COP anuales**.
- **Hitos Técnicos:**
  - Conexión vía API con smartwatches y pulseras de actividad (Apple Watch, Fitbit, Garmin, Google Fit) para cruzar datos de frecuencia cardíaca, pasos diarios y calidad de sueño con la dosificación del entrenamiento.
  - Algoritmo de IA Generativa capaz de ajustar las rutinas dinámicamente si el usuario reporta cansancio acumulado o pocas horas de descanso.

### Año 3: Penetración TAM y Canal Corporativo B2B
- **Objetivo Financiero:** Más de **10.000 usuarios activos** y facturación superior a **$1.092.000.000 COP anuales** con márgenes de utilidad neta superiores al 60%.
- **Hitos de Negocio:**
  - **FitHome Corporate / ARL:** Venta de planes empresariales a compañías con trabajadores de oficina para prevención del riesgo ergonómico y reducción del ausentismo laboral por problemas de columna.
  - Alianzas con aseguradoras y EPS para certificar la plataforma como herramienta complementaria de rehabilitación física ambulatoria.
  - Expansión geográfica hacia mercados con dinámicas afines: México, Perú y Chile.

---

## 7. MODELO FINANCIERO Y DISTRIBUCIÓN DE LA INVERSIÓN

### Desglose de Membresías (Freemium B2C):

| Plan | Tarifa Mensual | Acceso & Características | Rol en el Embudo |
| :--- | :--- | :--- | :--- |
| **Principiante** | **$0 COP** | Rutinas iniciales base, asistente IA estándar, catálogo de técnica esencial. | Adquisición masiva (70% de la base). |
| **Pro Fitness** | **~$40.000 COP** | Rutinas IA ilimitadas, métricas completas de TUT, catálogo avanzado, cronómetro inteligente. | Monetización de acondicionamiento (21% de la base). |
| **Elite & Fisio VIP**| **~$80.000 COP** | Acceso total, módulo clínico de lesiones, **Fisioterapeuta y Nutricionista Asignado**, pautas personalizadas. | Alto valor y retención médica (9% de la base). |

### La Petición Concreta ante Inversionistas (The Ask):
Solicitamos una inversión semilla de **$45.000.000 COP** para ejecutar en los primeros 12 meses:

```mermaid
pie title Distribución Estratégica de los \$45.000.000 COP
    "Desarrollo de Software & PWA (31.1%)" : 14000000
    "Marketing Digital & CAC (24.4%)" : 11000000
    "Red de Fisioterapeutas & Nutricionistas (15.6%)" : 7000000
    "Infraestructura Cloud & IA (8.9%)" : 4000000
    "Fondo de Contingencia (8.9%)" : 4000000
    "Aspectos Legales & Habeas Data (6.7%)" : 3000000
    "Capital de Trabajo Inicial (4.4%)" : 2000000
```

1. **Desarrollo de Software & Mobile PWA:** $14.000.000 COP (31.1%)
2. **Marketing Digital, Pauta & Adquisición de Usuarios (CAC):** $11.000.000 COP (24.4%)
3. **Construcción y Convenios de la Red Clínica:** $7.000.000 COP (15.6%)
4. **Infraestructura Cloud, Servidores & APIs de Voz:** $4.000.000 COP (8.9%)
5. **Fondo de Contingencia y Seguridad Operativa:** $4.000.000 COP (8.9%)
6. **Estructuración Legal, Habeas Data y Contratos Clínicos:** $3.000.000 COP (6.7%)
7. **Capital de Trabajo Operativo:** $2.000.000 COP (4.4%)

---

## 8. MATRIZ COMPETITIVA Y VENTAJA INJUSTA

FitHome IA ocupa un cuadrante único en el mercado:

| Característica | FitHome IA | Freeletics / Nike Training | YouTube / Redes Sociales | Gimnasios Tradicionales | Clínicas de Fisioterapia |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **100% Software sin Cámaras** | ✅ Sí | ✅ Sí | ✅ Sí | ❌ No (Presencial) | ❌ No (Presencial) |
| **Videos Comparativos (Debe vs NO Debe)** | ✅ Sí | ❌ No | ❌ Desordenado | ❌ Depende del instructor | ❌ Solo verbal |
| **Dosificación de TUT (Tempo Excéntrico)** | ✅ Sí | ❌ No | ❌ No | ❌ Rara vez | ⚠️ Parcial |
| **Módulo Clínico de Lesiones (Escala EVA)** | ✅ Sí | ❌ No | ❌ No | ❌ No | ✅ Sí |
| **Fisioterapeuta y Nutricionista Integrado** | ✅ Sí | ❌ No | ❌ No | ❌ Costo extra (\$300k+) | ✅ Sí (\$150k+/sesión) |
| **Precio Accesible en Colombia** | **\$0 - \$80k COP** | \$180k - \$250k COP (USD) | Gratis (Sin guía) | \$90k - \$220k COP | \$120k - \$200k COP/cita |
| **Costo Marginal por Usuario** | **<$250 COP / mes** | Medio | N/A | Muy alto (M2, máquinas) | Muy alto (Horas clínicas) |

### Resumen de la Ventaja Injusta:
1. **Economías de Escala de Software:** Atender a 1.000 o a 50.000 usuarios genera un costo marginal despreciable (<$250 COP por usuario en servidores cloud), lo que permite ofrecer precios altamente competitivos en pesos colombianos con márgenes brutos superiores al 80%.
2. **Puente Clínico-Deportivo Único:** No competimos con las apps de fitness genéricas ni con las clínicas médicas; somos el eslabón digital que conecta la rehabilitación física preventiva con el entrenamiento funcional en el hogar.
