/* ========================================================
   ChromaWave – B&W to Color Image Converter
   All processing is done locally via Canvas API
   ======================================================== */

// ── State ──────────────────────────────────────────────
let originalImageData = null;
let originalCanvas = null;
let currentView = 'split';
let sliderPos = 50; // percentage
let isDragging = false;

// ── Color Palettes ──────────────────────────────────────
const PALETTES = {
    natural: {
        shadows: [25, 45, 35],
        midtones: [80, 120, 75],
        highlights: [200, 210, 170],
        sky: [100, 150, 200],
        warm: false
    },
    vintage: {
        shadows: [50, 35, 20],
        midtones: [160, 120, 70],
        highlights: [220, 195, 140],
        sky: [150, 130, 100],
        warm: true
    },
    warm: {
        shadows: [60, 20, 10],
        midtones: [220, 130, 50],
        highlights: [255, 210, 120],
        sky: [255, 160, 80],
        warm: true
    },
    ocean: {
        shadows: [0, 30, 80],
        midtones: [20, 100, 180],
        highlights: [140, 210, 240],
        sky: [80, 160, 220],
        warm: false
    },
    autumn: {
        shadows: [80, 20, 10],
        midtones: [200, 80, 20],
        highlights: [255, 180, 60],
        sky: [180, 60, 30],
        warm: true
    },
    forest: {
        shadows: [5, 30, 15],
        midtones: [40, 100, 50],
        highlights: [115, 195, 120],
        sky: [60, 140, 80],
        warm: false
    },
    dusk: {
        shadows: [30, 0, 60],
        midtones: [120, 40, 180],
        highlights: [220, 140, 255],
        sky: [160, 60, 220],
        warm: false
    },
    arctic: {
        shadows: [30, 60, 100],
        midtones: [120, 175, 210],
        highlights: [220, 240, 255],
        sky: [150, 200, 235],
        warm: false
    }
};

// ── DOM Ready ───────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
    initDragDrop();
    initSlider();
    renderDemoGallery();
    initPaletteButtons();
});

// ── Drag & Drop ─────────────────────────────────────────
function initDragDrop() {
    const zone = document.getElementById('upload-zone');
    zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('drag-over'); });
    zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
    zone.addEventListener('drop', e => {
        e.preventDefault();
        zone.classList.remove('drag-over');
        const file = e.dataTransfer.files[0];
        if (file && file.type.startsWith('image/')) loadImage(file);
    });
}

// ── File Upload Handler ─────────────────────────────────
function handleFileUpload(e) {
    const file = e.target.files[0];
    if (file) loadImage(file);
}

function loadImage(file) {
    const reader = new FileReader();
    reader.onload = ev => {
        const img = new Image();
        img.onload = () => {
            // Show processing area
            document.getElementById('upload-zone').classList.add('hidden');
            document.getElementById('processing-area').classList.remove('hidden');

            // Setup canvases
            setupCanvases(img);
            applyColorization();
        };
        img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
}

// ── Setup Canvases ──────────────────────────────────────
function setupCanvases(img) {
    const maxW = 1200, maxH = 800;
    let w = img.naturalWidth, h = img.naturalHeight;

    // Scale down if needed
    if (w > maxW || h > maxH) {
        const r = Math.min(maxW / w, maxH / h);
        w = Math.floor(w * r);
        h = Math.floor(h * r);
    }

    // Original canvas
    const canvOrig = document.getElementById('canvas-original');
    canvOrig.width = w; canvOrig.height = h;
    const ctxOrig = canvOrig.getContext('2d');
    ctxOrig.drawImage(img, 0, 0, w, h);

    // Convert to grayscale first
    const imgData = ctxOrig.getImageData(0, 0, w, h);
    toGrayscale(imgData.data);
    ctxOrig.putImageData(imgData, 0, 0);

    // Store original grayscale data
    originalImageData = ctxOrig.getImageData(0, 0, w, h);
    originalCanvas = { w, h };

    // Colorized canvas
    const canvColor = document.getElementById('canvas-colorized');
    canvColor.width = w; canvColor.height = h;

    // Init slider
    setSliderPosition(50);
}

// ── Grayscale Conversion ────────────────────────────────
function toGrayscale(data) {
    for (let i = 0; i < data.length; i += 4) {
        const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        data[i] = data[i + 1] = data[i + 2] = lum;
    }
}

// ── Apply Colorization ──────────────────────────────────
let colorizeTimer = null;
function applyColorization() {
    if (!originalImageData) return;
    clearTimeout(colorizeTimer);

    const overlay = document.getElementById('loading-overlay');
    overlay.classList.remove('hidden');

    colorizeTimer = setTimeout(() => {
        const palette = getActivePalette();
        const intensity = parseFloat(document.getElementById('intensity').value) / 100;
        const saturation = parseFloat(document.getElementById('saturation').value) / 100;
        const temperature = parseFloat(document.getElementById('temperature').value);
        const contrast = parseFloat(document.getElementById('contrast').value) / 100;
        const brightness = parseFloat(document.getElementById('brightness').value) / 100;
        const blendMode = document.getElementById('blend-mode').value;

        const src = new Uint8ClampedArray(originalImageData.data);
        colorize(src, originalCanvas.w, originalCanvas.h,
            palette, intensity, saturation, temperature, contrast, brightness, blendMode);

        const canvColor = document.getElementById('canvas-colorized');
        const ctxColor = canvColor.getContext('2d');
        const newData = new ImageData(src, originalCanvas.w, originalCanvas.h);
        ctxColor.putImageData(newData, 0, 0);

        overlay.classList.add('hidden');
        updateSingleView();
    }, 30);
}

// ── Core Colorize Engine ────────────────────────────────
function colorize(data, w, h, palette, intensity, saturation, temperature, contrast, brightness, blendMode) {
    const { shadows, midtones, highlights, sky, warm } = palette;

    for (let i = 0; i < data.length; i += 4) {
        let lum = data[i] / 255; // 0..1

        // Determine zone: shadow, midtone, highlight
        const zone = getZoneWeights(lum);

        // Interpolate color from palette
        let r = zone.s * shadows[0] + zone.m * midtones[0] + zone.h * highlights[0];
        let g = zone.s * shadows[1] + zone.m * midtones[1] + zone.h * highlights[1];
        let b = zone.s * shadows[2] + zone.m * midtones[2] + zone.h * highlights[2];

        // Blend based on mode
        let origLum = data[i];
        let fr, fg, fb;
        if (blendMode === 'soft') {
            fr = origLum + (r - 128) * intensity;
            fg = origLum + (g - 128) * intensity;
            fb = origLum + (b - 128) * intensity;
        } else if (blendMode === 'hard') {
            fr = origLum * (1 - intensity) + r * intensity;
            fg = origLum * (1 - intensity) + g * intensity;
            fb = origLum * (1 - intensity) + b * intensity;
        } else if (blendMode === 'luminosity') {
            const lumTarget = 0.299 * r + 0.587 * g + 0.114 * b;
            const scale = lumTarget === 0 ? 1 : origLum / lumTarget;
            fr = r * scale * (1 - intensity) + r * intensity;
            fg = g * scale * (1 - intensity) + g * intensity;
            fb = b * scale * (1 - intensity) + b * intensity;
        } else { // overlay
            fr = overlayBlend(origLum, r) * intensity + origLum * (1 - intensity);
            fg = overlayBlend(origLum, g) * intensity + origLum * (1 - intensity);
            fb = overlayBlend(origLum, b) * intensity + origLum * (1 - intensity);
        }

        // Temperature adjustment (warm = +red -blue, cool = -red +blue)
        fr += temperature * 1.5;
        fb -= temperature * 1.0;

        // Brightness & Contrast
        fr = ((fr / 255 - 0.5) * contrast + 0.5) * brightness * 255;
        fg = ((fg / 255 - 0.5) * contrast + 0.5) * brightness * 255;
        fb = ((fb / 255 - 0.5) * contrast + 0.5) * brightness * 255;

        // Saturation boost via HSL
        const [fh, fs, fl] = rgbToHsl(fr, fg, fb);
        const [nr, ng, nb] = hslToRgb(fh, Math.min(fs * saturation, 1), fl);

        data[i] = clamp(nr, 0, 255);
        data[i + 1] = clamp(ng, 0, 255);
        data[i + 2] = clamp(nb, 0, 255);
        // alpha stays unchanged
    }
}

function getZoneWeights(lum) {
    // Smooth three-zone split
    const s = Math.max(0, 1 - lum * 3);
    const h = Math.max(0, lum * 3 - 2);
    const m = Math.max(0, 1 - Math.abs(lum * 2 - 1) * 1.5);
    const total = s + m + h || 1;
    return { s: s / total, m: m / total, h: h / total };
}

function overlayBlend(base, blend) {
    base /= 255; blend /= 255;
    const r = base < 0.5
        ? 2 * base * blend
        : 1 - 2 * (1 - base) * (1 - blend);
    return r * 255;
}

// ── RGB ↔ HSL Helpers ───────────────────────────────────
function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h, s, l = (max + min) / 2;
    if (max === min) { h = s = 0; }
    else {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        switch (max) {
            case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
            case g: h = ((b - r) / d + 2) / 6; break;
            case b: h = ((r - g) / d + 4) / 6; break;
        }
    }
    return [h, s, l];
}

function hslToRgb(h, s, l) {
    let r, g, b;
    if (s === 0) { r = g = b = l; }
    else {
        const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
        const p = 2 * l - q;
        r = hue2rgb(p, q, h + 1 / 3);
        g = hue2rgb(p, q, h);
        b = hue2rgb(p, q, h - 1 / 3);
    }
    return [r * 255, g * 255, b * 255];
}
function hue2rgb(p, q, t) {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

// ── Interactive Slider ──────────────────────────────────
function initSlider() {
    const wrapper = document.getElementById('view-split');
    if (!wrapper) return;

    wrapper.addEventListener('mousedown', startDrag);
    wrapper.addEventListener('touchstart', startDrag, { passive: true });
    document.addEventListener('mousemove', doDrag);
    document.addEventListener('touchmove', doDrag, { passive: true });
    document.addEventListener('mouseup', stopDrag);
    document.addEventListener('touchend', stopDrag);
}

function startDrag(e) { isDragging = true; }
function stopDrag() { isDragging = false; }
function doDrag(e) {
    if (!isDragging) return;
    const wrapper = document.getElementById('view-split');
    if (!wrapper) return;
    const rect = wrapper.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    let pct = ((clientX - rect.left) / rect.width) * 100;
    pct = Math.max(2, Math.min(98, pct));
    setSliderPosition(pct);
}

function setSliderPosition(pct) {
    sliderPos = pct;
    const line = document.getElementById('slider-line');
    const handle = document.getElementById('slider-handle');
    const clip = document.getElementById('canvas-colorized');
    if (!line || !handle || !clip) return;
    line.style.left = pct + '%';
    handle.style.left = pct + '%';
    clip.style.clipPath = `polygon(${pct}% 0%, 100% 0%, 100% 100%, ${pct}% 100%)`;
}

// ── View Modes ──────────────────────────────────────────
function setView(view) {
    currentView = view;
    ['split', 'original', 'colorized'].forEach(v => {
        document.getElementById('tab-' + v).classList.toggle('active', v === view);
    });
    const split = document.getElementById('view-split');
    const single = document.getElementById('view-single');
    if (view === 'split') {
        split.classList.remove('hidden');
        single.classList.add('hidden');
    } else {
        split.classList.add('hidden');
        single.classList.remove('hidden');
        updateSingleView();
    }
}

function updateSingleView() {
    if (currentView === 'split') return;
    const single = document.getElementById('canvas-single');
    const src = currentView === 'original'
        ? document.getElementById('canvas-original')
        : document.getElementById('canvas-colorized');
    if (!src || !single || !originalCanvas) return;
    single.width = originalCanvas.w;
    single.height = originalCanvas.h;
    const ctx = single.getContext('2d');
    ctx.drawImage(src, 0, 0);
}

// ── Palette Buttons ─────────────────────────────────────
function initPaletteButtons() {
    document.querySelectorAll('.palette-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.palette-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            applyColorization();
        });
    });
}

function getActivePalette() {
    const active = document.querySelector('.palette-btn.active');
    const key = active ? active.dataset.palette : 'natural';
    return PALETTES[key];
}

// ── Slider Label Update ─────────────────────────────────
function updateSliderLabel(sliderId, labelId, suffix) {
    document.getElementById(labelId).textContent =
        document.getElementById(sliderId).value + suffix;
}

// ── Download ────────────────────────────────────────────
function downloadColorized() {
    const canvas = currentView === 'original'
        ? document.getElementById('canvas-original')
        : document.getElementById('canvas-colorized');
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = 'chromawave-colorized.png';
    link.href = canvas.toDataURL('image/png');
    link.click();
}

// ── Randomize ───────────────────────────────────────────
function randomizePalette() {
    const keys = Object.keys(PALETTES);
    const r = keys[Math.floor(Math.random() * keys.length)];
    document.querySelectorAll('.palette-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.palette === r);
    });
    // Randomize sliders a bit
    document.getElementById('intensity').value = 50 + Math.random() * 50;
    document.getElementById('saturation').value = 60 + Math.random() * 120;
    document.getElementById('temperature').value = -20 + Math.random() * 40;
    document.getElementById('contrast').value = 85 + Math.random() * 30;
    document.getElementById('brightness').value = 95 + Math.random() * 15;
    updateSliderLabel('intensity', 'intensity-val', '%');
    updateSliderLabel('saturation', 'saturation-val', '%');
    updateSliderLabel('temperature', 'temperature-val', '');
    updateSliderLabel('contrast', 'contrast-val', '%');
    updateSliderLabel('brightness', 'brightness-val', '%');
    applyColorization();
}

// ── Reset ────────────────────────────────────────────────
function resetAll() {
    document.getElementById('upload-zone').classList.remove('hidden');
    document.getElementById('processing-area').classList.add('hidden');
    document.getElementById('file-input').value = '';
    originalImageData = null;
    originalCanvas = null;
    setView('split');
}

// ── Demo Gallery ────────────────────────────────────────
function renderDemoGallery() {
    paintPortrait('demo-canvas-1', 'natural');
    paintCity('demo-canvas-2', 'vintage');
    paintNature('demo-canvas-3', 'ocean');
}

// ── Noise Helper ─────────────────────────────────────────
function noise(x, y, s = 1) {
    return (Math.sin(x * 127.1 * s + y * 311.7) * 43758.5453) % 1;
}
function smoothNoise(x, y, s = 1) {
    return (Math.sin(x * 0.07 * s) * Math.cos(y * 0.09 * s) +
        Math.sin(x * 0.13 * s + 1.3) * Math.cos(y * 0.05 * s + 0.7)) * 0.5;
}

// ── Scene 1: Portrait ─────────────────────────────────────
function paintPortrait(id, paletteName) {
    const canvas = document.getElementById(id);
    if (!canvas) return;
    const W = 600, H = 340;
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(W, H);
    const d = img.data;
    const cx = W * 0.5, cy = H * 0.45;

    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const i = (y * W + x) * 4;
            const nx = x / W, ny = y / H;

            // Background – soft vignette studio
            let lum = 190 - smoothNoise(x, y, 1) * 18;
            lum -= Math.pow((nx - 0.5) * 1.6, 2) * 80;
            lum -= Math.pow((ny - 0.5) * 1.6, 2) * 60;

            // Head oval
            const hx = (x - cx) / (W * 0.22), hy = (y - cy) / (H * 0.34);
            const headDist = Math.sqrt(hx * hx + hy * hy);
            if (headDist < 1) {
                const skinBase = 195 + smoothNoise(x, y, 3) * 12;
                lum = skinBase - headDist * 40;
                // Eyes
                const eyeR = Math.sqrt(Math.pow(x - (cx - W * 0.07), 2) + Math.pow(y - (cy - H * 0.04), 2));
                const eyeL = Math.sqrt(Math.pow(x - (cx + W * 0.07), 2) + Math.pow(y - (cy - H * 0.04), 2));
                if (eyeR < W * 0.035 || eyeL < W * 0.035) lum = eyeR < W * 0.018 || eyeL < W * 0.018 ? 25 : 80;
                // Lips
                const lips = Math.sqrt(Math.pow((x - cx) / (W * 0.09), 2) + Math.pow((y - (cy + H * 0.1)) / (H * 0.035), 2));
                if (lips < 1) lum = 110 + lips * 30;
                // Hair – top of head
                if (hy < -0.4) lum = 45 + smoothNoise(x, y, 5) * 20;
                // Nose shadow
                const nose = Math.abs(x - cx) < W * 0.02 && y > cy && y < cy + H * 0.12;
                if (nose) lum -= 20;
            }
            // Neck
            const neckDist = Math.sqrt(Math.pow((x - cx) / (W * 0.08), 2) + Math.pow((y - (cy + H * 0.34)) / (H * 0.08), 2));
            if (neckDist < 1) lum = 185 - neckDist * 30;
            // Shoulders
            const sL = Math.sqrt(Math.pow((x - (cx - W * 0.25)) / (W * 0.25), 2) + Math.pow((y - (cy + H * 0.45)) / (H * 0.25), 2));
            const sR = Math.sqrt(Math.pow((x - (cx + W * 0.25)) / (W * 0.25), 2) + Math.pow((y - (cy + H * 0.45)) / (H * 0.25), 2));
            if (sL < 1 || sR < 1) lum = 60 + smoothNoise(x, y, 2) * 10;

            d[i] = d[i + 1] = d[i + 2] = clamp(lum, 0, 255);
            d[i + 3] = 255;
        }
    }
    ctx.putImageData(img, 0, 0);
    autoReveal(ctx, img.data, W, H, paletteName, 'Portrait – Studio');
}

// ── Scene 2: Vintage City ────────────────────────────────
function paintCity(id, paletteName) {
    const canvas = document.getElementById(id);
    if (!canvas) return;
    const W = 600, H = 340;
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(W, H);
    const d = img.data;
    const horizon = H * 0.52;

    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const i = (y * W + x) * 4;
            const ny = y / H;
            let lum;

            if (y < horizon) {
                // Sky with cloud layers
                lum = 210 - ny * 80 + smoothNoise(x, y, 0.4) * 25;
                const cloud1 = Math.exp(-Math.pow((x / W - 0.3) * 3, 2) - Math.pow((y / H - 0.15) * 5, 2));
                const cloud2 = Math.exp(-Math.pow((x / W - 0.7) * 2.5, 2) - Math.pow((y / H - 0.1) * 6, 2));
                lum += (cloud1 + cloud2) * 35;
            } else {
                // Street – wet cobblestone reflections
                lum = 85 + smoothNoise(x, y, 2) * 20 + Math.sin(x * 0.15) * 8;
                lum += (ny - 0.5) * 30;
                // Reflection glow in middle
                const ref = Math.exp(-Math.pow((x / W - 0.5) * 3, 2));
                lum += ref * 40;
            }

            // Buildings
            const buildingSeeds = [0.08, 0.18, 0.28, 0.38, 0.52, 0.62, 0.72, 0.82, 0.9];
            for (const bx of buildingSeeds) {
                const bWidth = 0.07 + Math.abs(Math.sin(bx * 17)) * 0.04;
                const bHeight = horizon - (0.12 + Math.abs(Math.sin(bx * 23)) * 0.22) * H;
                if (Math.abs(x / W - bx) < bWidth / 2 && y >= bHeight) {
                    lum = 40 + smoothNoise(x, y, 4) * 12;
                    // Windows
                    const wx = (x - (bx - bWidth / 2) * W) % 18, wy = (y - bHeight) % 22;
                    if (wx > 4 && wx < 12 && wy > 5 && wy < 14) lum = 160 + Math.random() * 40;
                }
            }
            // Street lamps
            const lampX = [0.2, 0.45, 0.7];
            for (const lx of lampX) {
                const dist = Math.sqrt(Math.pow(x / W - lx, 2) + Math.pow(y / H - 0.52, 2));
                if (dist < 0.007) lum = 240;
                lum += Math.exp(-dist * 40) * 30; // glow
            }

            d[i] = d[i + 1] = d[i + 2] = clamp(lum, 0, 255);
            d[i + 3] = 255;
        }
    }
    ctx.putImageData(img, 0, 0);
    autoReveal(ctx, img.data, W, H, paletteName, 'Cityscape – 1940s');
}

// ── Scene 3: Mountain Nature ─────────────────────────────
function paintNature(id, paletteName) {
    const canvas = document.getElementById(id);
    if (!canvas) return;
    const W = 600, H = 340;
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(W, H);
    const d = img.data;

    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const i = (y * W + x) * 4;
            const nx = x / W, ny = y / H;
            let lum;

            // Sky – gradient with clouds
            lum = 230 - ny * 60 + smoothNoise(x, y, 0.3) * 20;
            const cloud = Math.exp(-Math.pow((nx - 0.4) * 3, 2) - Math.pow((ny - 0.12) * 7, 2))
                + Math.exp(-Math.pow((nx - 0.75) * 2.5, 2) - Math.pow((ny - 0.08) * 6, 2));
            lum += cloud * 20;

            // Far mountains (snow caps)
            const mFar = 0.18 + smoothNoise(x * 0.012, 0, 1) * 0.2 + Math.sin(nx * 5.3) * 0.06;
            if (ny > mFar) {
                lum = ny > mFar + 0.04 ? 90 + smoothNoise(x, y, 3) * 25 : 240 - (ny - mFar) * 600;
            }

            // Mid mountains
            const mMid = 0.35 + smoothNoise(x * 0.02, 0, 2) * 0.15 + Math.sin(nx * 8.1 + 1) * 0.04;
            if (ny > mMid) {
                lum = 70 + smoothNoise(x, y, 2) * 20 + (ny - mMid) * 30;
            }

            // Forest treeline
            const tLine = 0.52 + smoothNoise(x * 0.05, 0, 3) * 0.06;
            if (ny > tLine) {
                // Trees
                const treeCol = Math.floor(nx * 40);
                const treeH = tLine - (0.03 + Math.abs(noise(treeCol, 0)) * 0.06);
                lum = ny < tLine + 0.04
                    ? 50 + smoothNoise(x, y, 5) * 18
                    : 60 + smoothNoise(x, y, 2) * 15;
            }

            // River in valley
            const riverC = 0.5 + Math.sin(ny * 10) * 0.05;
            if (ny > 0.62 && Math.abs(nx - riverC) < 0.06) {
                lum = 180 + smoothNoise(x, y, 8) * 20;
                lum += (0.06 - Math.abs(nx - riverC)) / 0.06 * 30;
            }

            // Ground
            if (ny > 0.72) lum = 100 + smoothNoise(x, y, 2) * 20 + (ny - 0.72) * 60;

            // Mist in valleys
            const mist = Math.exp(-Math.pow((ny - 0.58) * 8, 2)) * 30;
            lum += mist;

            d[i] = d[i + 1] = d[i + 2] = clamp(lum, 0, 255);
            d[i + 3] = 255;
        }
    }
    ctx.putImageData(img, 0, 0);
    autoReveal(ctx, img.data, W, H, paletteName, 'Mountain Valley');
}

// ── Auto Reveal Animation ────────────────────────────────
function autoReveal(ctx, bwData, W, H, paletteName, label) {
    // Build colorized buffer
    const src = new Uint8ClampedArray(bwData);
    colorize(src, W, H, PALETTES[paletteName], 0.88, 1.4, 8, 1.12, 1.06, 'soft');

    let revealX = 0;
    const speed = W / 90; // completes in ~90 frames
    let dir = 1;       // 1=forward, -1=backward
    let paused = 0;

    function frame() {
        if (paused > 0) { paused--; requestAnimationFrame(frame); return; }

        // Draw colorized base
        ctx.putImageData(new ImageData(src, W, H), 0, 0);

        // Draw B&W left strip
        const strip = new ImageData(new Uint8ClampedArray(bwData), W, H);
        const tmp = document.createElement('canvas');
        tmp.width = W; tmp.height = H;
        tmp.getContext('2d').putImageData(strip, 0, 0);
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, revealX, H);
        ctx.clip();
        ctx.drawImage(tmp, 0, 0);
        ctx.restore();

        // Divider line
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(revealX, 0);
        ctx.lineTo(revealX, H);
        ctx.stroke();

        // Handle icon on divider
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.beginPath();
        ctx.arc(revealX, H / 2, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#4f46e5';
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('↔', revealX, H / 2 + 5);

        // Labels
        ctx.textAlign = 'left';
        ctx.font = 'bold 11px Inter, sans-serif';
        if (revealX > 50) {
            ctx.fillStyle = 'rgba(255,255,255,0.8)';
            ctx.fillText('B&W', 10, 22);
        }
        if (revealX < W - 80) {
            ctx.fillStyle = 'rgba(255,255,255,0.95)';
            ctx.fillText('✨ ' + label, revealX + 8, 22);
        }

        // Move
        revealX += speed * dir;
        if (revealX >= W) { revealX = W; dir = -1; paused = 60; }
        if (revealX <= 0) { revealX = 0; dir = 1; paused = 60; }

        requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
}
