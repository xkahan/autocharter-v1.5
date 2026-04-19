// Elementos de UI
const dropzone = document.getElementById('dropzone');
const fileInput = document.getElementById('file-input');
const fileInfo = document.getElementById('file-info');
const fileNameDisplay = document.getElementById('file-name-display');
const btnProcess = document.getElementById('btn-process');
const btnPlay = document.getElementById('btn-play');
const diffBtns = document.querySelectorAll('.mode-btn[data-diff]');
const statusText = document.getElementById('status-text');
const speedRange = document.getElementById('speed-range');
const speedVal = document.getElementById('speed-val');
const bpmInput = document.getElementById('bpm-input');

// Variables Globales
window.audioContext = new (window.AudioContext || window.webkitAudioContext)();
window.audioBuffer = null;
window.audioMap = [];
window.selectedDifficulty = 'normal';
window.fallSpeed = 3.0;
window.currentFileName = '';
window.savedSongs = [];

// Función centralizada para resetear la UI de subida
window.resetUploaderUI = function (isInstant = false) {
    if (isInstant) {
        fileInfo.classList.add('hidden');
        fileInfo.style.opacity = '0';
        fileInfo.style.transform = 'translateY(0)';
        dropzone.classList.remove('hidden');
        dropzone.style.opacity = '1';
        dropzone.style.transform = 'translateY(0)';
    } else {
        fileInfo.style.transition = 'opacity 0.5s ease, transform 0.5s ease';
        fileInfo.style.opacity = '0';
        fileInfo.style.transform = 'translateY(-10px)';

        setTimeout(() => {
            fileInfo.classList.add('hidden');
            fileInfo.style.transform = 'translateY(0)';

            dropzone.classList.remove('hidden');
            dropzone.style.opacity = '0';
            dropzone.style.transform = 'translateY(10px)';

            requestAnimationFrame(() => {
                dropzone.style.transition = 'opacity 0.5s ease, transform 0.5s ease';
                dropzone.style.opacity = '1';
                dropzone.style.transform = 'translateY(0)';
            });
        }, 500);
    }
};

// Configuración de UI
speedRange.addEventListener('input', (e) => {
    window.fallSpeed = parseFloat(e.target.value);
    speedVal.innerText = window.fallSpeed.toFixed(1) + 'x';
});

diffBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        diffBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        window.selectedDifficulty = btn.dataset.diff;
    });
});

// Manejo de Archivos
dropzone.addEventListener('click', () => fileInput.click());
dropzone.addEventListener('dragover', e => { e.preventDefault(); dropzone.classList.add('dragover'); });
dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
dropzone.addEventListener('drop', e => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    if (e.dataTransfer.files.length) handleFile(e.dataTransfer.files[0]);
});
fileInput.addEventListener('change', e => {
    if (e.target.files.length) handleFile(e.target.files[0]);
});

function handleFile(file) {
    if (!file.type.startsWith('audio/')) {
        statusText.innerText = 'Por favor sube un archivo de audio válido (.mp3, .wav)';
        return;
    }
    window.currentFileName = file.name;
    fileNameDisplay.innerText = file.name;

    fileInfo.classList.remove('hidden');
    fileInfo.style.transition = 'opacity 0.5s';
    fileInfo.style.opacity = '1';

    dropzone.classList.add('hidden');
    dropzone.style.transition = 'opacity 0.5s';
    dropzone.style.opacity = '1';

    btnProcess.classList.remove('hidden');
    btnProcess.disabled = false;
    btnProcess.innerText = 'Procesar Audio y Generar Mapa';
    btnPlay.classList.add('hidden');
    statusText.innerText = 'Archivo cargado. Listo para generar.';

    if (bpmInput) bpmInput.value = '';

    const reader = new FileReader();
    reader.readAsArrayBuffer(file);
    reader.onload = () => {
        // Detener cualquier audio previo antes de reanudar el contexto para evitar "despauses"
        if (typeof stopPreviousAudio === 'function') stopPreviousAudio();

        if (window.audioContext.state === 'suspended') {
            window.audioContext.resume();
        }
        window.audioContext.decodeAudioData(reader.result, buffer => {
            window.audioBuffer = buffer;
            statusText.innerHTML = '<span style="color: var(--success); font-weight: 700; text-shadow: 0 0 10px var(--success);">✓ LISTO PARA ANÁLISIS</span><br/>Haz clic en Generar Mapa para procesar el ritmo y tono.';
            fileInfo.classList.add('import-success');
            setTimeout(() => fileInfo.classList.remove('import-success'), 1500);
        }, error => {
            statusText.innerText = 'Error al decodificar el audio.';
        });
    };
}

btnProcess.addEventListener('click', async () => {
    if (!window.audioBuffer) return;

    btnProcess.disabled = true;
    btnProcess.innerText = 'Procesando...';
    statusText.innerText = 'Analizando ritmo completo y densificando mapa...';

    setTimeout(async () => {
        try {
            window.audioMap = await detectBeats(window.audioBuffer, window.selectedDifficulty);

            if (typeof window.addSongToLibrary === 'function') {
                try {
                    window.addSongToLibrary({
                        fileName: window.currentFileName || 'Audio',
                        difficulty: window.selectedDifficulty,
                        fallSpeed: window.fallSpeed,
                        audioBuffer: window.audioBuffer,
                        map: window.audioMap
                    });
                } catch (e) {
                    console.warn('No se pudo guardar en biblioteca:', e);
                }
            }

            btnProcess.innerText = 'Mapa Generado ✓';
            btnProcess.classList.add('hidden');

            // Mostrar controles de juego
            btnPlay.classList.remove('hidden');
            statusText.innerText = `¡Se generaron ${window.audioMap.length} notas!\nPresiona ESPACIO o haz clic en Jugar para iniciar.`;

            if (typeof window.renderLibrary === 'function') {
                window.renderLibrary();
            }

            if (typeof window.updateExtremeDiffMsg === 'function') {
                window.updateExtremeDiffMsg(window.audioMap.length);
            }

            if (typeof window.drawReadyState === 'function') {
                window.drawReadyState();
            }

            // Fase de Fade-Out elegante usando la nueva función centralizada
            setTimeout(() => {
                window.resetUploaderUI(false);
            }, 1500);
        } catch (e) {
            console.error(e);
            statusText.innerHTML = `<span style="color: #ff4444;">Error técnico: ${e.message}</span><br/><small>Por favor, intenta con otra canción o recarga la página.</small>`;
            btnProcess.disabled = false;
            btnProcess.innerText = 'Procesar Audio y Generar Mapa';
        }
    }, 100);
});

// Procesamiento Offline: Análisis General de la Canción
async function analyzeAudio(buffer, difficulty) {
    // Ya no lo llamamos directamente aquí, lo delegamos a detectBeats
    return await detectBeats(buffer, difficulty);
}

function estimateBPM(onsets) {
    if (onsets.length < 5) return 120;

    // --- ESTIMADOR DE BPM POR AUTOCORRELACIÓN DE INTERVALOS (ACF-IOI) ---
    // Mucho más preciso que el bucket counting. Analiza la periodicidad dominante
    // en los intervalos entre onsets usando autocorrelación.

    // Paso 1: Construir un histograma de alta resolución de intervalos
    const histResolution = 0.002; // 2ms de resolución
    const maxLag = 2.0; // Hasta 2 segundos (30 BPM mínimo)
    const histSize = Math.ceil(maxLag / histResolution);
    const histogram = new Float32Array(histSize);

    // Kernel gaussiano para suavizar (sigma = 5ms)
    const sigma = 0.005 / histResolution; // ~2.5 bins
    const kernelRadius = Math.ceil(sigma * 3);

    for (let i = 0; i < onsets.length; i++) {
        const limit = Math.min(i + 16, onsets.length); // Comparar con las 16 más cercanas
        for (let j = i + 1; j < limit; j++) {
            let diff = onsets[j] - onsets[i];
            if (diff <= 0 || diff > maxLag) continue;

            const bin = Math.round(diff / histResolution);
            const weight = 1.0 / (j - i); // Más peso a intervalos cercanos

            // Aplicar kernel gaussiano para suavizar el histograma
            for (let k = -kernelRadius; k <= kernelRadius; k++) {
                const idx = bin + k;
                if (idx >= 0 && idx < histSize) {
                    const gaussWeight = Math.exp(-(k * k) / (2 * sigma * sigma));
                    histogram[idx] += weight * gaussWeight;
                }
            }
        }
    }

    // Paso 2: Buscar picos en el rango 60-200 BPM
    const minInterval = 60 / 200; // 0.3s (200 BPM)
    const maxInterval = 60 / 60;  // 1.0s (60 BPM)
    const minBin = Math.floor(minInterval / histResolution);
    const maxBin = Math.ceil(maxInterval / histResolution);

    // Encontrar todos los picos locales
    const peaks = [];
    for (let i = Math.max(1, minBin); i < Math.min(maxBin, histSize - 1); i++) {
        if (histogram[i] > histogram[i - 1] && histogram[i] >= histogram[i + 1] && histogram[i] > 0.1) {
            peaks.push({ bin: i, score: histogram[i] });
        }
    }

    if (peaks.length === 0) return 120;

    // Paso 3: Para cada pico candidato, evaluar la fuerza de sus armónicos
    // (un BPM correcto tendrá picos en 1x, 2x, 0.5x del intervalo)
    let bestBPM = 120;
    let bestScore = -1;

    for (const peak of peaks) {
        const interval = peak.bin * histResolution;
        let harmonicScore = peak.score * 2; // Peso doble al fundamental

        // Verificar armónicos: doble tempo (mitad intervalo) y medio tempo (doble intervalo)
        const halfBin = Math.round(peak.bin / 2);
        const dblBin = Math.round(peak.bin * 2);
        const tripleBin = Math.round(peak.bin / 3);

        if (halfBin >= 0 && halfBin < histSize) harmonicScore += histogram[halfBin] * 1.2;
        if (dblBin >= 0 && dblBin < histSize) harmonicScore += histogram[dblBin] * 0.8;
        if (tripleBin >= 0 && tripleBin < histSize) harmonicScore += histogram[tripleBin] * 0.5;

        // Penalizar BPMs demasiado altos o bajos (preferir rango 80-170)
        const bpmCandidate = 60 / interval;
        if (bpmCandidate >= 80 && bpmCandidate <= 170) harmonicScore *= 1.15;

        if (harmonicScore > bestScore) {
            bestScore = harmonicScore;
            bestBPM = bpmCandidate;
        }
    }

    // Paso 4: Refinamiento fino - buscar el BPM exacto con resolución de 0.1 BPM
    // alrededor del candidato ganador
    let refinedBPM = bestBPM;
    let refinedScore = -1;

    for (let testBPM = bestBPM - 2; testBPM <= bestBPM + 2; testBPM += 0.1) {
        if (testBPM < 50) continue;
        const testInterval = 60 / testBPM;
        let score = 0;

        // Medir cuántos onsets caen cerca de la rejilla de este BPM
        for (let i = 0; i < Math.min(onsets.length, 200); i++) {
            const beatPhase = (onsets[i] % testInterval) / testInterval;
            // Distancia al beat más cercano (0 = perfecto, 0.5 = máximo off)
            const dist = Math.min(beatPhase, 1 - beatPhase);
            // Peso gaussiano: notas en el beat contribuyen mucho, off-beat casi nada
            score += Math.exp(-(dist * dist) / (0.04 * 0.04));
        }

        if (score > refinedScore) {
            refinedScore = score;
            refinedBPM = testBPM;
        }
    }

    // Redondear a 0.5 BPM para evitar precisión artificial
    let bpm = Math.round(refinedBPM * 2) / 2;

    // Preferir BPMs enteros comunes si estamos a menos de 0.5 BPM de uno
    const commonBPMs = [80, 85, 90, 95, 100, 105, 110, 115, 120, 125, 128, 130, 135, 140, 145, 150, 155, 160, 165, 170, 175, 180, 190, 200];
    for (const common of commonBPMs) {
        if (Math.abs(bpm - common) < 1.0) {
            bpm = common;
            break;
        }
    }

    return bpm;
}

function autoCorrelate(data, sampleRate) {
    const SIZE = data.length;
    let sumOfSquares = 0;
    for (let i = 0; i < SIZE; i++) sumOfSquares += data[i] * data[i];
    const rms = Math.sqrt(sumOfSquares / SIZE);
    if (rms < 0.02) return -1;

    const minPeriod = Math.floor(sampleRate / 1200);
    const maxPeriod = Math.min(Math.floor(sampleRate / 80), SIZE - 1);

    let bestCorrelation = -1;
    let bestPeriod = -1;

    // Optimización: Stride de 2 para acelerar el cálculo sin pérdida notable de precisión
    for (let period = minPeriod; period <= maxPeriod; period++) {
        let sum = 0;
        let count = 0;
        for (let j = 0; j < SIZE - period; j += 2) {
            sum += Math.abs(data[j] - data[j + period]);
            count++;
        }

        const correlation = 1 - (sum / count);
        if (correlation > bestCorrelation) {
            bestCorrelation = correlation;
            bestPeriod = period;
        }
    }

    return bestCorrelation > 0.80 ? (sampleRate / bestPeriod) : -1;
}

async function detectBeats(buffer, difficulty) {
    // --- ANÁLISIS MULTIBANDA (ULTRA FIDELIDAD) ---
    const bassCtx = new OfflineAudioContext(1, buffer.length, buffer.sampleRate);
    const bassSource = bassCtx.createBufferSource();
    bassSource.buffer = buffer;
    const lpf = bassCtx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.value = 180; // Enfocarse solo en bombos y bajos
    bassSource.connect(lpf);
    lpf.connect(bassCtx.destination);
    bassSource.start();
    const bassBuffer = await bassCtx.startRendering();

    const trebleCtx = new OfflineAudioContext(1, buffer.length, buffer.sampleRate);
    const trebleSource = trebleCtx.createBufferSource();
    trebleSource.buffer = buffer;
    const hpf = trebleCtx.createBiquadFilter();
    hpf.type = 'peaking';
    hpf.frequency.value = 2200; // Capturar ataques de platos, guitarras y caja
    hpf.gain.value = 12;
    hpf.Q.value = 1.8;
    trebleSource.connect(hpf);
    hpf.connect(trebleCtx.destination);
    trebleSource.start();
    const trebleBuffer = await trebleCtx.startRendering();

    // 2. PROCESAMIENTO TURBO-FIDELIDAD (Balance 5ms + Peak Sync)
    const bassData = bassBuffer.getChannelData(0);
    const trebleData = trebleBuffer.getChannelData(0);
    const sampleRate = buffer.sampleRate;
    const windowSize = Math.floor(sampleRate * 0.005); // Balance perfecto: 5ms
    const energies = [];
    const bpmEnergies = [];

    // --- ESTIMACIÓN PREVIA DE BPM PARA VENTANA DINÁMICA ---
    // Esta estimación controla la DENSIDAD de generación (cuántas notas se producen).
    // SIEMPRE debe provenir del audio real, incluso si el usuario proporcionó BPM manual.
    // El BPM manual solo se usa para la CUANTIZACIÓN FINAL (dónde caen las notas en el grid).
    const manualBPM = bpmInput ? parseFloat(bpmInput.value) : NaN;
    const hasManualBPM = Number.isFinite(manualBPM) && manualBPM >= 40 && manualBPM <= 300;

    // Siempre analizar el audio para la estimación preliminar de densidad
    const prelimOnsets = [];
    for (let i = 2; i < bassData.length - windowSize; i += windowSize) {
        let vol = 0;
        for (let j = 0; j < windowSize; j++) vol += Math.abs(bassData[i + j]);
        if (vol > 0.5) prelimOnsets.push(i / sampleRate);
        if (prelimOnsets.length > 200) break;
    }
    const estimatedBPM = estimateBPM(prelimOnsets.slice(0, 100));

    // Ventana dinámica: Más pequeña para canciones rápidas (Ultrakill style)
    let dynamicWindow = 0.25;
    if (estimatedBPM > 190) dynamicWindow = 0.14;
    else if (estimatedBPM > 150) dynamicWindow = 0.18;

    if (hasManualBPM) {
        statusText.innerText = `[BPM Manual: ${manualBPM} | Densidad auto: ${estimatedBPM} BPM | Ventana: ${dynamicWindow}s]`;
    } else {
        statusText.innerText = `[Análisis: ${estimatedBPM} BPM | Ventana: ${dynamicWindow}s]`;
    }

    // Se ha subido la barrera mínima de ruido para ignorar sonidos inaudibles/fantasmas detectados
    let minNoiseFloor = (difficulty === 'facil' ? 12.0 : (difficulty === 'inhumano' ? 7.5 : 9.5));
    const totalSteps = bassData.length;
    const batchSize = windowSize * 1500;

    for (let i = 0; i < totalSteps; i += windowSize) {
        if (i % batchSize === 0) {
            const progress = Math.floor((i / totalSteps) * 100);
            statusText.innerText = `Análisis Turbo - Procesando: ${progress}%...`;
            await new Promise(r => setTimeout(r, 0));
        }

        const bassWin = bassData.subarray(i, i + windowSize);
        const trebleWin = trebleData.subarray(i, i + windowSize);

        let bSum = 0;
        let tSum = 0;
        let maxPeakValue = -1;
        let peakOffset = 0;

        for (let j = 0; j < bassWin.length; j++) {
            const bAbs = Math.abs(bassWin[j]);
            const tAbs = Math.abs(trebleWin[j]);
            if (tAbs > maxPeakValue) { maxPeakValue = tAbs; peakOffset = j; }
            bSum += bAbs;
            tSum += tAbs;
        }

        let totalVol = (bSum * 0.7) + (tSum * 1.3);
        const preciseTime = (i + peakOffset) / sampleRate;

        // NO calculamos el tono aquí (Lazy Loading) para ahorrar 95% de CPU
        energies.push({
            time: preciseTime,
            vol: totalVol,
            bassVol: bSum,
            trebleVol: tSum,
            sampleIdx: i
        });
        bpmEnergies.push({ time: preciseTime, vol: bSum });
    }

    // 3. GENERACIÓN DE MAPA (POST-PROCESAMIENTO)
    statusText.innerText = "Sincronizando rejilla musical...";

    let map = [];
    let lastCol = -1;
    let staircaseDir = 1;
    let sideLaneCounter = 0; // NEW: Contador para evitar el spam en los bordes (0 y 3)
    let localAverageBuffer = [];
    let avgWindow = 50;
    let minTimeGap = 0.3;
    let energyMultiplier = 1.8;
    let lastChordTime = -1e9;
    let recentChordTimes = [];

    // Configuración Base (Serán modificadas dinámicamente en el loop)
    if (difficulty === 'facil') { minTimeGap = 0.50; energyMultiplier = 6.0; }
    else if (difficulty === 'normal') { minTimeGap = 0.25; energyMultiplier = 4.5; }
    else if (difficulty === 'dificil') { minTimeGap = 0.15; energyMultiplier = 3.8; }
    else if (difficulty === 'inhumano') { minTimeGap = 0.095; energyMultiplier = 3.2; } // Mucho menos sensible

    const globalAvgVol = energies.reduce((sum, e) => sum + e.vol, 0) / energies.length;
    const globalAvgTrebleVol = energies.reduce((sum, e) => sum + e.trebleVol, 0) / energies.length;
    const trebleWeight = (difficulty === 'inhumano') ? 1.5 : 1.0;
    const generationSubdivision = (difficulty === 'facil') ? 8 : 16;
    const estimatedQuarterDuration = 60 / (estimatedBPM || 120);
    const estimatedStep = (estimatedQuarterDuration * 4) / generationSubdivision;
    let recentTransientTimes = [];

    for (let i = 1; i < energies.length; i++) {
        const volDiff = energies[i].vol - energies[i - 1].vol;
        const overallFlux = volDiff > 0 ? volDiff : 0;

        const bassDiff = energies[i].bassVol - energies[i - 1].bassVol;
        const bassFlux = bassDiff > 0 ? bassDiff : 0;

        const trebleDiff = energies[i].trebleVol - energies[i - 1].trebleVol;
        const trebleFlux = trebleDiff > 0 ? trebleDiff : 0;

        const flux = (overallFlux * 0.7) + (trebleFlux * 0.3 * trebleWeight);
        localAverageBuffer.push(flux);
        if (localAverageBuffer.length > avgWindow) localAverageBuffer.shift();
        let localAvg = localAverageBuffer.reduce((a, b) => a + b, 0) / localAverageBuffer.length;

        // --- DINAMISMO DE INTENSIDAD ---
        // Ajustar el multiplicador según si la sección es fuerte (más notas) o suave (menos notas)
        let localIntensity = energies[i].vol / (globalAvgVol || 1);
        let trebleIntensity = energies[i].trebleVol / (globalAvgTrebleVol || 1);
        // --- ADAPTABILIDAD RÍTMICA DINÁMICA ---
        let dynamicMultiplier = energyMultiplier;
        let adaptiveGap = minTimeGap;

        if (localIntensity < 0.15 && trebleIntensity < 0.25) {
            // SILENCIO CASI TOTAL: Bloquear notas fantasmas
            adaptiveGap *= 4.0;
            dynamicMultiplier *= 3.0;
        } else if (localIntensity > 1.2 || trebleIntensity > 1.35) {
            // SECCIÓN FUERTE: Máxima sensibilidad para ráfagas
            adaptiveGap *= 0.8;
            dynamicMultiplier *= 0.85;
        }

        // --- DETECCIÓN DE SECCIÓN RÁPIDA (DENSIDAD) ---
        // Si hay muchos transientes por segundo, permitir más notas para representar "doble tiempo" / intensidad.
        const isTransient = flux > minNoiseFloor && energies[i].vol > (minNoiseFloor * 2) && flux > (localAvg * 1.1);
        if (isTransient) {
            recentTransientTimes.push(energies[i].time);
        }
        const cutoff = energies[i].time - 0.9;
        while (recentTransientTimes.length && recentTransientTimes[0] < cutoff) recentTransientTimes.shift();

        let transientRate = 0;
        if (recentTransientTimes.length >= 4) {
            const span = recentTransientTimes[recentTransientTimes.length - 1] - recentTransientTimes[0];
            if (span > 0.25) transientRate = recentTransientTimes.length / span;
        }

        const fastThreshold = (difficulty === 'facil') ? 7 : (difficulty === 'normal') ? 8 : (difficulty === 'dificil') ? 10 : 12;
        const inFastSection = transientRate >= fastThreshold;
        if (inFastSection) {
            adaptiveGap *= 0.65;
            dynamicMultiplier *= 0.78;
            adaptiveGap = Math.min(adaptiveGap, estimatedStep * 1.15);
        }

        let isBeat = flux > (localAvg * dynamicMultiplier) && flux > minNoiseFloor && energies[i].vol > (minNoiseFloor * 2);
        if (!isBeat && inFastSection) {
            isBeat = flux > (localAvg * dynamicMultiplier * 0.9) && flux > (minNoiseFloor * 0.9) && energies[i].vol > (minNoiseFloor * 1.7);
        }

        if (isBeat) {
            let lastNoteTime = map.length > 0 ? map[map.length - 1].time : -1;
            let timeFromLast = energies[i].time - lastNoteTime;

            if (timeFromLast < adaptiveGap) {
                isBeat = false;
            } else if (!inFastSection && timeFromLast < minTimeGap * 1.5 && flux < localAvg * dynamicMultiplier * 2.5) {
                isBeat = false;
            }
        }

        if (isBeat) {
            // DETECCIÓN DE TONO BAJO DEMANDA: Solo cuando confirmamos que habrá nota
            let currentPitch = -1;
            const corrSize = Math.floor(sampleRate * 0.025);
            // Aseguramos que el índice sea un entero válido
            const centerIdx = energies[i].sampleIdx || 0;
            const startIdx = Math.max(0, Math.floor(centerIdx - corrSize / 2));
            const endIdx = Math.min(trebleData.length, startIdx + corrSize);

            const corrData = trebleData.subarray(startIdx, endIdx);
            currentPitch = autoCorrelate(corrData, sampleRate);

            // Guardamos el tono en el objeto por si fuera útil para análisis posterior
            energies[i].pitch = currentPitch;

            // --- ALGORITMO DE SELECCIÓN DE CARRIL (STAIRCASE ENGINE) ---
            let favoredCol = 1;

            let timeGap = energies[i].time - (map.length > 0 ? map[map.length - 1].time : 0);

            // Si la canción es rápida o hay ráfaga, activar "Modo Escalera"
            if (timeGap < 0.40 && lastCol !== -1) {
                favoredCol = lastCol + staircaseDir;

                // Rebotar en los bordes
                if (favoredCol > 3) {
                    favoredCol = 2;
                    staircaseDir = -1;
                } else if (favoredCol < 0) {
                    favoredCol = 1;
                    staircaseDir = 1;
                }

                // Alta probabilidad de cambiar de dirección o saltar para variedad (231, 312, etc.)
                if (Math.random() < 0.35) {
                    staircaseDir *= -1;
                    // A veces dar un salto doble para romper la monotonía
                    if (Math.random() < 0.3) favoredCol = (lastCol + (staircaseDir * 2) + 4) % 4;
                }

            } else {
                // Si las notas están separadas, usar el Tono (Pitch) para mapeo melódico mejorado
                if (currentPitch > 50) {
                    // Rangos de frecuencia ajustados para mayor equilibrio central
                    if (currentPitch < 180) favoredCol = 0;
                    else if (currentPitch < 480) favoredCol = 1;
                    else if (currentPitch < 1100) favoredCol = 2;
                    else favoredCol = 3;

                    // --- SISTEMA DE CENTRADO PROACTIVO (ANTI-BORDES) ---
                    // Si el tono pide un borde (0 o 3) pero ya hemos usado mucho los bordes, forzar centro
                    if ((favoredCol === 0 || favoredCol === 3)) {
                        sideLaneCounter++;
                        if (sideLaneCounter > 1) { // Máximo 1 nota de borde permitida antes de forzar centro
                            favoredCol = (favoredCol === 0) ? 1 : 2;
                            sideLaneCounter = 0;
                        }
                    } else {
                        sideLaneCounter = 0; // Reset si la nota es central
                    }
                } else {
                    // Si no hay tono claro, preferir carriles centrales (1 o 2)
                    const rand = Math.random();
                    favoredCol = rand < 0.35 ? 1 : (rand < 0.7 ? 2 : (rand < 0.85 ? 0 : 3));
                }
            }

            // --- 2. LÓGICA ANTI-MINIJACKS DEFINITIVA (MEMORIA DINÁMICA) ---
            const addNoteToMap = (time, col, energy) => {
                let finalCol = col;
                let attempts = 0;

                let collision = true;
                while (collision && attempts < 4) {
                    collision = false;
                    for (let j = map.length - 1; j >= 0; j--) {
                        if (time - map[j].time > dynamicWindow) break;

                        if (map[j].col === finalCol) {
                            collision = true;
                            finalCol = (finalCol + 1) % 4;
                            attempts++;
                            break;
                        }
                    }
                }

                map.push({
                    time,
                    endTime: null,
                    col: finalCol,
                    type: 'tap',
                    active: true,
                    scored: false,
                    rawEnergy: energy,
                    rawPitch: (typeof currentPitch === 'number' ? currentPitch : null)
                });
                lastCol = finalCol;
                return finalCol;
            };

            const placedCol = addNoteToMap(energies[i].time, favoredCol, flux);

            // --- 3. LÓGICA DE ACORDES ELIMINADA ---
            // A petición del usuario, eliminamos la "generación forzada" de una segunda nota (dobles producidos sintéticamente).
            // Ahora, un golpe físico crea EXTRECHAMENTE sola 1 nota ("las dobles son normales").
            // Si accidentalmente el audio genera múltiples picos orgánicos a la vez, la fase posterior
            // los atrapará como dobles genuinos y cortará purgará los triples.

        }

    }

    // --- CUANTIZACIÓN FINAL ---
    const bpmOnsets = [];
    for (let i = 1; i < bpmEnergies.length; i++) {
        let diff = bpmEnergies[i].vol - bpmEnergies[i - 1].vol;
        if (diff > 0.5) bpmOnsets.push(bpmEnergies[i].time);
    }
    // Usar BPM manual si fue proporcionado, sino usar el estimador automático
    const bpm = hasManualBPM ? manualBPM : estimateBPM(bpmOnsets);
    const quarterDuration = 60 / bpm;
    const barDuration = quarterDuration * 4;

    if (map.length > 5) {
        // --- BUSCADOR DE CENTRO DE FASE GLOBAL (CORRELATION SEARCH) ---
        // En lugar de buscar solo el pico más alto en los primeros 5 segundos,
        // probamos múltiples candidatos de fase y elegimos el que maximiza
        // la correlación entre las notas detectadas y la rejilla BPM.

        // Resolución de cuadrícula por compás (4/4): Fácil = 1/8, Normal+ = 1/16
        const subdivision = (difficulty === 'facil') ? 8 : 16;
        const step = barDuration / subdivision;
        const mainBeatStep = barDuration / 4; // negra

        // --- FASE 1: Generar candidatos de anchor ---
        // Usamos las notas con mayor energía de toda la canción (no solo los primeros 5s)
        const anchorCandidates = [];
        const sortedByEnergy = [...map].sort((a, b) => (b.rawEnergy || 0) - (a.rawEnergy || 0));

        // Tomar los 30 golpes más fuertes como candidatos de fase
        for (let i = 0; i < Math.min(30, sortedByEnergy.length); i++) {
            if (sortedByEnergy[i].rawEnergy > 3.0) {
                anchorCandidates.push(sortedByEnergy[i].time);
            }
        }
        // Añadir el primer onset del bass como candidato adicional
        if (bpmOnsets.length > 0) anchorCandidates.push(bpmOnsets[0]);
        if (map.length > 0) anchorCandidates.push(map[0].time);

        // --- FASE 2: Para cada candidato, calcular correlación con la rejilla ---
        let anchor = map[0].time;
        let bestPhaseScore = -1;

        // Para la búsqueda de fase, probamos cada candidato y también micro-offsets
        // dentro de un step completo para encontrar la fase óptima
        const phaseTestTimes = new Set();
        for (const candidateTime of anchorCandidates) {
            // El anchor real es el módulo dentro de un step
            // Probamos la fase del candidato y micro-ajustes de ±25% del step
            for (let offset = -step * 0.25; offset <= step * 0.25; offset += step * 0.05) {
                phaseTestTimes.add(candidateTime + offset);
            }
        }

        statusText.innerText = `Buscando fase óptima (${phaseTestTimes.size} candidatos)...`;

        for (const testAnchor of phaseTestTimes) {
            let score = 0;
            const sampleSize = Math.min(map.length, 300); // Usar hasta 300 notas para evaluar

            for (let i = 0; i < sampleSize; i++) {
                const note = map[i];
                const relativeTime = note.time - testAnchor;
                const nearestTick = Math.round(relativeTime / step);
                const snappedTime = testAnchor + nearestTick * step;
                const deviation = Math.abs(note.time - snappedTime);
                const devRatio = deviation / step;

                // Peso gaussiano: notas cerca del grid contribuyen mucho
                const alignScore = Math.exp(-(devRatio * devRatio) / (0.15 * 0.15));

                // Bonus extra si cae en un beat fuerte (negra)
                const beatDeviation = Math.abs(relativeTime - Math.round(relativeTime / mainBeatStep) * mainBeatStep);
                const beatBonus = Math.exp(-(beatDeviation / mainBeatStep) * (beatDeviation / mainBeatStep) / (0.1 * 0.1)) * 0.5;

                // Ponderar por energía: golpes fuertes importan más para la fase
                const energyWeight = 1 + Math.log1p(note.rawEnergy || 0) * 0.3;

                score += (alignScore + beatBonus) * energyWeight;
            }

            if (score > bestPhaseScore) {
                bestPhaseScore = score;
                anchor = testAnchor;
            }
        }

        statusText.innerText = `Fase encontrada. Cuantizando al ritmo...`;

        // --- FASE 3: SMART SNAP (Cuantización Selectiva Inteligente) ---
        // Las notas cercanas a un tick de la rejilla se snappean (están "intentando" caer en el beat).
        // Las notas que están claramente entre ticks se dejan en su posición original (fills, ghost notes).
        // Esto replica cómo un charter humano coloca notas: en el grid, pero con excepciones musicales.

        const snapThreshold = 0.35; // Si la desviación es ≤35% del step, snappear
        let snappedCount = 0;
        let preservedCount = 0;

        for (const note of map) {
            const relativeTime = note.time - anchor;
            const nearestTick = Math.round(relativeTime / step);
            const snappedTime = anchor + nearestTick * step;
            const deviation = Math.abs(note.time - snappedTime);
            const devRatio = deviation / step;

            if (devRatio <= snapThreshold) {
                // SNAP: Esta nota está cerca del beat, alinearla exactamente
                note.time = snappedTime;
                snappedCount++;
            } else {
                // PRESERVE: Esta nota está intencionalmente off-grid (fill, anticipación, ghost note)
                // La dejamos donde está — un charter humano también la pondría ahí
                preservedCount++;
            }
        }

        statusText.innerText = `Snap: ${snappedCount} notas al grid, ${preservedCount} preservadas`;

        // Limpieza de notas duplicadas post-snap
        map = map.filter((note, index, self) =>
            index === self.findIndex((t) => Math.abs(t.time - note.time) < 0.02 && t.col === note.col)
        );

        // --- PATRONES MANÍA (POST-CUANTIZACIÓN) ---
        // Re-asignar carriles para patrones tipo "manía": alternancia de manos, streams claros y jumps en beats fuertes.
        const applyManiaPatterns = (notes) => {
            if (!Array.isArray(notes) || notes.length === 0) return notes;

            notes.sort((a, b) => (a.time - b.time) || (a.col - b.col));

            const quarterTicks = subdivision / 4; // 2 (1/8) o 4 (1/16)
            const tickOf = (t) => Math.round((t - anchor) / step);

            const groups = new Map();
            for (const n of notes) {
                const tick = tickOf(n.time);
                let bucket = groups.get(tick);
                if (!bucket) {
                    bucket = [];
                    groups.set(tick, bucket);
                }
                bucket.push(n);
            }

            // --- LÍMITE DE ACORDES (SISTEMA DE JUMPSTREAMS ESTILO OSU!MANIA) ---
            // Solo los impactos fuertísimos con energía mayor a cierto umbral generan un doble,
            // integrándose armónicamente en escaleras simples o 'Handstreams'.
            const globalMaxChord = (difficulty === 'facil' || difficulty === 'normal') ? 1 : 2;
            const limitChords = () => {
                const deltas = [1, 2, 3, 4, -1, -2, -3, -4];

                for (let iter = 0; iter < 6; iter++) {
                    let movedAny = false;
                    const orderedTicks = Array.from(groups.keys()).sort((a, b) => a - b);

                    for (const tick of orderedTicks) {
                        const bucket = groups.get(tick);
                        if (!bucket || bucket.length <= 1) continue;

                        bucket.sort((a, b) => (b.rawEnergy || 0) - (a.rawEnergy || 0));

                        // Cálculo dinámico de capacidad:
                        // Solo permite dobles si el impacto pico tiene suficiente fuerza acústica.
                        let localMaxChord = 1;
                        if (globalMaxChord > 1) {
                            const peakEnergy = bucket[0].rawEnergy;
                            // En inhumano requerimos fuerza 7.5, en difícil 9.0 (para ser más excepcional)
                            const kickReq = (difficulty === 'inhumano') ? 7.5 : 9.0;
                            if (peakEnergy > kickReq) localMaxChord = 2;
                        }

                        if (bucket.length <= localMaxChord) continue;

                        while (bucket.length > localMaxChord) {
                            const overflow = bucket.pop();
                            let placed = false;

                            for (const delta of deltas) {
                                const targetTick = tick + delta;
                                if (targetTick < 0) continue;

                                let target = groups.get(targetTick);
                                if (!target) {
                                    target = [];
                                    groups.set(targetTick, target);
                                }

                                // Los empujes son estrictamente obligados a conformar streams simples (max=1)
                                if (target.length < 1) {
                                    target.push(overflow);
                                    placed = true;
                                    movedAny = true;
                                    break;
                                }
                            }

                            if (!placed) {
                                // no-op
                            }
                        }
                    }

                    if (!movedAny) break;
                }
            };

            limitChords();

            const ticks = Array.from(groups.keys()).sort((a, b) => a - b);

            let lastTick = null;
            let lastCol = -1;
            let lastSingleHand = -1; // 0=izq (0/1), 1=der (2/3)
            let stairDir = 1;
            let lastChordSig = '';

            const laneToHand = (col) => (col <= 1 ? 0 : 1);

            const chooseFrom = (options, seed) => {
                if (options.length <= 1) return options[0];
                const h = (Math.imul((seed | 0) ^ 0x9e3779b9, 0x85ebca6b) >>> 0);
                return options[h % options.length];
            };

            const pickChordCols = (count, tick, beatIndex, inBeat) => {
                const isStrong = inBeat === 0;
                // Acordes limitados a dobles (2 teclas)
                const options = isStrong
                    ? [[0, 3], [1, 2]]
                    : [[1, 2], [0, 3], [0, 2], [1, 3]];

                let cols = chooseFrom(options, tick);
                const sig = cols.slice().sort((a, b) => a - b).join('');
                if (sig === lastChordSig && options.length > 1) {
                    cols = options[(options.indexOf(cols) + 1) % options.length];
                }
                lastChordSig = sig;
                return cols;
            };

            const pickSingleCol = (tick, beatPos, beatIndex, inBeat, isStream) => {
                const isStrong = inBeat === 0;
                const isDownbeat = beatPos === 0;
                const useStairs = (difficulty === 'dificil' || difficulty === 'inhumano');

                if (isStream) {
                    // Streams: Normal/Fácil (centro 1-2), Difícil+ (escalera 0-1-2-3)
                    if (!useStairs) {
                        if (lastCol === 1) return 2;
                        if (lastCol === 2) return 1;
                        return (beatIndex % 2 === 0) ? 1 : 2;
                    }

                    let col = lastCol;
                    if (col === -1) {
                        col = (beatIndex % 2 === 0) ? 1 : 2;
                        stairDir = (beatIndex % 2 === 0) ? 1 : -1;
                    } else {
                        col = col + stairDir;
                        if (col > 3) { col = 2; stairDir = -1; }
                        else if (col < 0) { col = 1; stairDir = 1; }

                        if (isStrong && (tick % 8 === 0)) stairDir *= -1;
                    }

                    if (col === lastCol) col = (col + 1) % 4;
                    return col;
                }

                // No-stream: alternancia de manos + acentos
                const desiredHand = (lastSingleHand === -1) ? (beatIndex % 2) : (1 - lastSingleHand);

                let primary = desiredHand === 0 ? (isStrong ? 0 : 1) : (isStrong ? 3 : 2);
                let secondary = desiredHand === 0 ? (primary === 0 ? 1 : 0) : (primary === 3 ? 2 : 3);

                if (isDownbeat) {
                    primary = desiredHand === 0 ? 0 : 3;
                    secondary = desiredHand === 0 ? 1 : 2;
                }

                let col = primary;
                if (col === lastCol) col = secondary;
                if (col === lastCol) col = (col + 1) % 4;
                return col;
            };

            for (const tick of ticks) {
                const bucket = groups.get(tick) || [];

                const beatPos = ((tick % subdivision) + subdivision) % subdivision;
                const inBeat = beatPos % quarterTicks;
                const beatIndex = Math.floor(beatPos / quarterTicks);

                // Aplicador de Forma: Jumpstreams o Streams Simples
                if (bucket.length >= 2) {
                    const cols = pickChordCols(bucket.length, tick, beatIndex, inBeat);
                    const avgTime = bucket.reduce((sum, n) => sum + n.time, 0) / bucket.length;
                    for (let i = 0; i < bucket.length; i++) {
                        bucket[i].col = cols[i % cols.length];
                        bucket[i].time = avgTime;
                    }
                    lastCol = stairDir >= 0 ? cols[cols.length - 1] : cols[0];
                } else {
                    for (let i = 0; i < bucket.length; i++) {
                        lastCol = bucket[i].col;
                        lastSingleHand = laneToHand(lastCol);
                    }
                }

                lastTick = tick;
            }

            notes = notes.filter((note, index, self) =>
                index === self.findIndex((t) => Math.abs(t.time - note.time) < 0.05 && t.col === note.col)
            );

            return notes;
        };

        map = applyManiaPatterns(map);

        // --- NOTAS HOLD (SUSTAIN) ---
        // Convertir cadenas de taps con pitch estable en una sola nota holdeable para representar mejor notas largas.
        const applyHoldNotes = (notes) => {
            if (!Array.isArray(notes) || notes.length < 4) return notes;

            const tickOf = (t) => Math.round((t - anchor) / step);
            const buckets = new Map();
            for (const n of notes) {
                const tick = tickOf(n.time);
                let bucket = buckets.get(tick);
                if (!bucket) {
                    bucket = [];
                    buckets.set(tick, bucket);
                }
                bucket.push(n);
            }

            const orderedTicks = Array.from(buckets.keys()).sort((a, b) => a - b);

            const minHoldSec =
                (difficulty === 'facil') ? 0.60 :
                    (difficulty === 'normal') ? 0.45 :
                        (difficulty === 'dificil') ? 0.35 :
                            0.25; // inhumano

            const pitchTolRatio =
                (difficulty === 'facil') ? 0.12 :
                    (difficulty === 'normal') ? 0.15 :
                        0.18;

            // Permitir pequeños huecos (ej. 1/8) dentro del sustain
            const maxGapTicks = Math.max(2, Math.round((quarterDuration * 0.85) / step));

            // Densidad mínima de taps por segundo para considerar que es "sustain mal representado"
            const minDensity =
                (difficulty === 'facil') ? 1.5 :
                    (difficulty === 'normal') ? 2.0 :
                        (difficulty === 'dificil') ? 2.4 :
                            2.6;

            const toRemove = new Set();
            const holds = [];

            const countCollisionsInRange = (col, startTime, endTime, skipSet) => {
                let collisions = 0;
                for (const n of notes) {
                    if (skipSet && skipSet.has(n)) continue;
                    if (n.col !== col) continue;
                    if (n.time > startTime + 0.0005 && n.time < endTime - 0.0005) {
                        collisions++;
                        if (collisions > 0) return collisions;
                    }
                }
                return collisions;
            };

            let chain = [];
            let chainPitch = null;
            let chainPitchSum = 0;
            let chainPitchCount = 0;
            let chainStartTick = null;
            let chainLastTick = null;
            let chainMaxEnergy = 0;

            const resetChain = () => {
                chain = [];
                chainPitch = null;
                chainPitchSum = 0;
                chainPitchCount = 0;
                chainStartTick = null;
                chainLastTick = null;
                chainMaxEnergy = 0;
            };

            const finalizeChain = () => {
                if (chain.length < 3 || chainStartTick === null || chainLastTick === null) {
                    resetChain();
                    return;
                }

                const startTick = chainStartTick;
                const endTick = chainLastTick + 1;
                const startTime = anchor + (startTick * step);
                const rawEndTime = anchor + (endTick * step);
                const capEndTime = (buffer && typeof buffer.duration === 'number' && Number.isFinite(buffer.duration))
                    ? (buffer.duration - 0.01)
                    : rawEndTime;
                const endTime = Math.min(rawEndTime, capEndTime);

                // Si por el cap el hold quedaría microscópico, mejor no crearlo
                if (endTime <= startTime + (step * 0.5)) {
                    resetChain();
                    return;
                }

                const duration = endTime - startTime;
                if (duration < minHoldSec) {
                    resetChain();
                    return;
                }

                const density = chain.length / Math.max(0.001, duration);
                if (density < minDensity) {
                    resetChain();
                    return;
                }

                const chainSet = new Set(chain);

                const avgPitch = chainPitchCount > 0 ? (chainPitchSum / chainPitchCount) : null;
                let preferredCol = 1;
                if (typeof avgPitch === 'number' && Number.isFinite(avgPitch)) {
                    if (avgPitch < 180) preferredCol = 0;
                    else if (avgPitch < 480) preferredCol = 1;
                    else if (avgPitch < 1100) preferredCol = 2;
                    else preferredCol = 3;
                }

                // Elegir un carril sin colisiones durante el hold (playable), pero cercano al pitch
                const colOrder = [0, 1, 2, 3].sort((a, b) => Math.abs(a - preferredCol) - Math.abs(b - preferredCol));
                let bestCol = -1;
                for (const col of colOrder) {
                    // Evitar superponer holds en el mismo carril
                    const overlapsExistingHold = holds.some(h =>
                        h.col === col &&
                        startTime < (h.endTime - 0.001) &&
                        endTime > (h.time + 0.001)
                    );
                    if (overlapsExistingHold) continue;

                    const collisions = countCollisionsInRange(col, startTime, endTime, chainSet);
                    if (collisions === 0) {
                        bestCol = col;
                        break;
                    }
                }

                if (bestCol === -1) {
                    resetChain();
                    return;
                }

                holds.push({
                    time: startTime,
                    endTime,
                    col: bestCol,
                    type: 'hold',
                    active: true,
                    scored: false,
                    rawEnergy: chainMaxEnergy,
                    rawPitch: avgPitch
                });

                for (const n of chain) toRemove.add(n);

                resetChain();
            };

            for (const tick of orderedTicks) {
                const bucket = buckets.get(tick);

                // Evitar acordes / stacks (no convertirlos a holds)
                if (!bucket || bucket.length !== 1) {
                    finalizeChain();
                    continue;
                }

                const note = bucket[0];

                // --- INTERRUPCIÓN POR IMPACTO DE BATERÍA ---
                // Si la nota individual tiene una energía explosiva (ej. un kick o un platillo),
                // debe cortarse cualquier sustain que se estuviera formando, y además esta nota 
                // se rechaza del generador de holds para que quede puramente como un tap físico.
                const kickEnergyThreshold = (difficulty === 'inhumano' ? 6.5 : (difficulty === 'dificil' ? 7.5 : 9.0));
                if (note.rawEnergy > kickEnergyThreshold) {
                    finalizeChain();
                    // Importante: Saltamos la nota para no usarla de pivote inicial de otro holdeo
                    continue;
                }

                const pitch = Number(note.rawPitch);

                if (!Number.isFinite(pitch) || pitch < 60) {
                    finalizeChain();
                    continue;
                }

                if (chain.length === 0) {
                    chain.push(note);
                    chainPitch = pitch;
                    chainPitchSum = pitch;
                    chainPitchCount = 1;
                    chainStartTick = tick;
                    chainLastTick = tick;
                    chainMaxEnergy = Math.max(chainMaxEnergy, Number(note.rawEnergy) || 0);
                    continue;
                }

                const gapTicks = tick - chainLastTick;
                const pitchRatio = Math.abs(pitch - (chainPitch || pitch)) / Math.max(1, (chainPitch || pitch));

                if (gapTicks <= maxGapTicks && pitchRatio <= pitchTolRatio) {
                    chain.push(note);
                    chainLastTick = tick;
                    chainPitchSum += pitch;
                    chainPitchCount++;
                    chainPitch = chainPitchSum / chainPitchCount;
                    chainMaxEnergy = Math.max(chainMaxEnergy, Number(note.rawEnergy) || 0);
                } else {
                    finalizeChain();
                    chain.push(note);
                    chainPitch = pitch;
                    chainPitchSum = pitch;
                    chainPitchCount = 1;
                    chainStartTick = tick;
                    chainLastTick = tick;
                    chainMaxEnergy = Math.max(chainMaxEnergy, Number(note.rawEnergy) || 0);
                }
            }
            finalizeChain();

            if (holds.length === 0) return notes;

            let out = notes.filter(n => !toRemove.has(n));
            out.push(...holds);
            out.sort((a, b) => (a.time - b.time) || (a.col - b.col));

            // Dedupe final por seguridad
            out = out.filter((note, index, self) =>
                index === self.findIndex((t) => Math.abs(t.time - note.time) < 0.05 && t.col === note.col)
            );

            return out;
        };

        map = applyHoldNotes(map);

        // --- BARRIDO FINAL ANTI-MINIJACKS (POST-CUANTIZACIÓN) ---
        // Después del snap al BPM, verificamos que las notas no hayan quedado peligrosamente juntas en el mismo carril
        const holdsByCol = [[], [], [], []];
        for (const n of map) {
            const isHold = (n && (n.type === 'hold' || Number.isFinite(n.endTime))) && Number.isFinite(n.endTime);
            if (isHold) {
                const col = Math.max(0, Math.min(3, n.col | 0));
                holdsByCol[col].push(n);
            }
        }
        for (const arr of holdsByCol) arr.sort((a, b) => a.time - b.time);

        const isColBlockedByHold = (col, time) => {
            const arr = holdsByCol[col | 0];
            if (!arr || arr.length === 0) return false;
            for (let i = 0; i < arr.length; i++) {
                const h = arr[i];
                if (h.time > time + 0.001) break;
                if (time >= h.time - 0.001 && time <= h.endTime + 0.001) return true;
            }
            return false;
        };

        // Resolver minijacks y "stacks" moviendo notas a carriles laterales (más cómodo).
        // Definimos minijack como 2 notas seguidas en el mismo carril dentro de una ventana corta.
        const jackSteps =
            (difficulty === 'facil') ? 3.0 :
                (difficulty === 'normal') ? 2.5 :
                    (difficulty === 'dificil') ? 2.0 :
                        1.75; // inhumano

        const jackThreshold = Math.min(
            0.25,
            Math.max(
                step * jackSteps,
                (dynamicWindow || 0) * 0.85,
                0.09
            )
        );

        // Orden estable para que el post-proceso sea determinista
        map.sort((a, b) => (a.time - b.time) || (a.col - b.col));

        const tickOf = (t) => Math.round((t - anchor) / step);
        const timeOfTick = (tick) => anchor + (tick * step);

        const groups = new Map();
        for (const n of map) {
            const tick = tickOf(n.time);
            let bucket = groups.get(tick);
            if (!bucket) {
                bucket = [];
                groups.set(tick, bucket);
            }
            bucket.push(n);
        }

        const ticks = Array.from(groups.keys()).sort((a, b) => a - b);
        const lastTimeByCol = [-1e9, -1e9, -1e9, -1e9];
        let absoluteLastCol = -1; // NEW: Rastrea globalmente la ultimísima nota

        const getColPreference = (originCol, t) => {
            const seed = Math.floor(t * 1000);
            // Pseudo-randomizer basado en el tiempo exacto para mantener determinismo
            const randomizer = (Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) >>> 0) / 4294967296;

            let pref = [0, 1, 2, 3].sort((a, b) => {
                const da = Math.abs(a - originCol);
                const db = Math.abs(b - originCol);
                if (da !== db) return da - db;

                // Romper empates con pseudo-aleatoriedad para evitar bucles repetitivos
                return randomizer > 0.5 ? 1 : -1;
            });

            // A veces (25%) mezclar las opciones secundarias para fluidez orgánica
            if (randomizer > 0.75 && pref.length >= 3) {
                const temp = pref[1];
                pref[1] = pref[2];
                pref[2] = temp;
            }
            return pref;
        };

        const pickBestCol = (originCol, t, usedCols) => {
            const pref = getColPreference(originCol, t);

            // Fase 0: Ultra estricto - Nunca repetir el carril de la ultimísima nota (petición de cero repetición)
            for (const col of pref) {
                if (usedCols.has(col)) continue;
                if (isColBlockedByHold(col, t)) continue;
                if (col === absoluteLastCol) continue; // Prohibir estrictamente repetición
                if (t - lastTimeByCol[col] < jackThreshold) continue;
                return col;
            }

            // Fase 1: Estricto normal (permitir repetir la última solo si es la única salida, pero respetando margen de tiempo)
            for (const col of pref) {
                if (usedCols.has(col)) continue;
                if (isColBlockedByHold(col, t)) continue;
                if (t - lastTimeByCol[col] < jackThreshold) continue;
                return col;
            }

            // Fase 2: Relajado (permitir minijack ignorando el tiempo, PERO forzando que no sea idéntica a la inmediata anterior)
            let bestCol = -1;
            let bestGap = -1;
            for (const col of pref) {
                if (usedCols.has(col)) continue;
                if (isColBlockedByHold(col, t)) continue;
                if (col === absoluteLastCol) continue; // Forzar alternancia visual
                const gap = t - lastTimeByCol[col];
                if (gap > bestGap) {
                    bestGap = gap;
                    bestCol = col;
                }
            }
            if (bestCol !== -1) return bestCol;

            // Fase 3: Emergencia total (todo bloqueado). Tirarla donde haya más hueco.
            bestCol = -1;
            bestGap = -1;
            for (const col of pref) {
                if (usedCols.has(col)) continue;
                if (isColBlockedByHold(col, t)) continue;
                const gap = t - lastTimeByCol[col];
                if (gap > bestGap) {
                    bestGap = gap;
                    bestCol = col;
                }
            }

            return bestCol !== -1 ? bestCol : originCol;
        };

        for (const tick of ticks) {
            const bucket = groups.get(tick) || [];
            const t = timeOfTick(tick);

            // No hacemos snap visual destructivo, dejamos que el anti-minijack agrupe por cuartiles pero preservando el tiempo fino.
            // for (const n of bucket) n.time = t;

            // Orden: holds primero (ocupan carril), luego notas más energéticas
            bucket.sort((a, b) => {
                const aHold = (a && (a.type === 'hold' || Number.isFinite(a.endTime))) && Number.isFinite(a.endTime);
                const bHold = (b && (b.type === 'hold' || Number.isFinite(b.endTime))) && Number.isFinite(b.endTime);
                if (aHold !== bHold) return aHold ? -1 : 1;
                const ae = Number(a.rawEnergy) || 0;
                const be = Number(b.rawEnergy) || 0;
                if (be !== ae) return be - ae;
                return (a.col - b.col);
            });

            const used = new Set();

            // Fijar holds
            for (const n of bucket) {
                const isHold = (n && (n.type === 'hold' || Number.isFinite(n.endTime))) && Number.isFinite(n.endTime);
                if (!isHold) continue;
                used.add(n.col);
                lastTimeByCol[n.col] = t;
            }

            // Ajustar taps
            for (const n of bucket) {
                const isHold = (n && (n.type === 'hold' || Number.isFinite(n.endTime))) && Number.isFinite(n.endTime);
                if (isHold) continue;

                const origin = Math.max(0, Math.min(3, n.col | 0));
                const picked = pickBestCol(origin, t, used);
                n.col = picked;
                used.add(picked);
                lastTimeByCol[picked] = t;
                absoluteLastCol = picked; // Actualizar el rastreador para la siguiente iteración
            }
        }

        map.sort((a, b) => (a.time - b.time) || (a.col - b.col));

        // Dedupe final por si el barrido anti-minijacks provocó colisiones (misma columna/tiempo)
        map = map.filter((note, index, self) =>
            index === self.findIndex((t) => Math.abs(t.time - note.time) < 0.05 && t.col === note.col)
        );

        statusText.innerText += `\n[Tempo ${hasManualBPM ? 'Manual' : 'Detectado'}: ${bpm} BPM]`;
    }

    return map;
}
