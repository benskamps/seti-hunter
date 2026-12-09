/* ==========================================================================
   /listen/ stage: the cadence test, out loud
   --------------------------------------------------------------------------
   Draws one simulated cadence from cadence.js as a waterfall that fills in
   scan by scan (time runs up, frequency across), and plays the row under the
   playhead: the hum is a low buzz, the tone a sine whose pitch follows its
   channel, each as loud as the power the waterfall holds at that line in that
   row. Under each line, six bars: its SNR in each scan, measured from the
   waterfall by Cadence.snr, against the dashed detection threshold.
   A third line, the blip, flashes once in the second ON scan and never comes
   back (rung 2). Its sound is a brighter, plucked voice.
   Beats (inks as on the home page): the look (ember), the hum (brass), the
   blip (rose), the tone keeps time (silver), a hush, then gold for the line
   that followed the star. After rungs 1 and 2 the tone is walked through the
   simulated rungs 3 and 4 (cadence.js further()); planted inside the amber
   transmitter band it fails rung 4 and the payoff turns ember, not gold.
   Rung 5 needs a second star and is shown as not run.
   Touch the waterfall to plant the tone where you touched.
   House rules: no audio before the first touch; rAF only while on screen and
   the tab is visible; reduced motion gets the finished cadence, still.
   ========================================================================== */
(function () {
    'use strict';
    var cv = document.getElementById('cs-cv');
    if (!cv || typeof Cadence === 'undefined') return;
    var ctx = cv.getContext('2d');
    var $ = function (id) { return document.getElementById(id); };
    var cap = $('cs-cap'), rail = $('cs-rail'), railLab = $('cs-rail-labels');
    var REDUCE = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var NF = Cadence.NF, RS = Cadence.RS, ROWS = Cadence.ROWS, SC = Cadence.SCANS, ON = Cadence.ON, TH = Cadence.THRESH;

    var SCAN_T = 3.4;                                  // seconds of screen time per five-minute scan
    var T = { look: 2 * SCAN_T, hum: 4 * SCAN_T, blip: 5 * SCAN_T, keep: 6 * SCAN_T, hush: 6 * SCAN_T + 2, end: 6 * SCAN_T + 12 };
    var ORDER = ['look', 'hum', 'blip', 'keep', 'gold'];
    var INK = { look: [232, 131, 58], hum: [201, 161, 85], blip: [222, 148, 128], keep: [184, 208, 222], gold: [242, 190, 99] };
    var EMB = INK.look, BRS = INK.hum, SIL = INK.keep, GLD = INK.gold, ROSE = INK.blip, PAR = [236, 225, 204], SLATE = [143, 163, 173];
    var rgba = function (c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + Math.max(0, Math.min(1, a)).toFixed(3) + ')'; };

    var seed = 20161, plant = { ch0: 82, drift: 0.09 }, cad, tone, hum, blip, fur, first = 0, t = 0, last = 0, running = false, paused = false, shown = true, beat = '';
    var W = 0, H = 0, dpr = 1, box = { x0: 0, y0: 0, x1: 1, y1: 1 }, wide = true;
    var off = document.createElement('canvas'); off.width = NF; off.height = ROWS;
    var octx = off.getContext('2d'), img = octx.createImageData(NF, ROWS);

    function build() {
        cad = Cadence.make(seed, plant);
        tone = Cadence.judge(cad, cad.tone);
        hum = Cadence.judge(cad, cad.hum);
        blip = Cadence.judge(cad, cad.blip);
        fur = Cadence.further(cad.tone);
        first = Cadence.firstRung(tone, fur);           // 0: through rungs 1 to 4
    }

    /* ---------- colour: the light is the power in each bin ---------- */
    var STOPS = [[0, [14, 10, 7]], [0.28, [58, 44, 30]], [0.62, [201, 161, 85]], [1, [244, 234, 214]]];
    function ramp(v, tint, k) {
        var x = Math.max(0, Math.min(1, (v - 1.6) / 4.6)); x = Math.pow(x, 0.9);
        var i = 1; while (i < STOPS.length - 1 && x > STOPS[i][0]) i++;
        var a = STOPS[i - 1], b = STOPS[i], f = (x - a[0]) / (b[0] - a[0]), c = [0, 0, 0];
        for (var j = 0; j < 3; j++) c[j] = a[1][j] + (b[1][j] - a[1][j]) * f;
        if (tint && k > 0) for (var q = 0; q < 3; q++) c[q] += (tint[q] * Math.min(1, x * 1.6) - c[q]) * k;
        return c;
    }
    function paint(rowsShown, goldK, humK, blipK) {
        var d = img.data, P = cad.P, blipR0 = Cadence.BLIP_SCAN * RS + Cadence.BLIP_R0, blipR1 = Cadence.BLIP_SCAN * RS + Cadence.BLIP_R1;
        for (var row = 0; row < ROWS; row++) {
            var y = ROWS - 1 - row, on = ON[(row / RS) | 0];
            var tc = Cadence.pathCh(cad.tone, row);
            for (var c = 0; c < NF; c++) {
                var o = (y * NF + c) * 4;
                if (row >= rowsShown) { d[o] = 14; d[o + 1] = 10; d[o + 2] = 7; d[o + 3] = 255; continue; }
                var v = P[row * NF + c], tint = null, k = 0;
                if (goldK > 0 && on && Math.abs(c - tc) < 1.6) { tint = first ? EMB : GLD; k = goldK; }
                else if (humK > 0 && Math.abs(c - cad.hum.ch0) < 1.6) { tint = EMB; k = humK * 0.7; }
                else if (blipK > 0 && row >= blipR0 && row < blipR1 && Math.abs(c - cad.blip.ch0) < 1.6) { tint = ROSE; k = blipK * 0.8; }
                var lit = goldK > 0 && on && Math.abs(c - tc) < 1.6;
                var col = ramp(v, tint, k), dim = lit ? 1 : 1 - 0.4 * goldK;   // at the payoff, one bright line
                d[o] = col[0] * dim; d[o + 1] = col[1] * dim; d[o + 2] = col[2] * dim; d[o + 3] = 255;
            }
        }
        octx.putImageData(img, 0, 0);
    }

    /* ---------- sound: the row under the playhead, played ---------- */
    var S = { on: true, ctx: null, master: null, hum: null, tone: null, blip: null, hiss: null, chord: false };
    var fq = function (ch) { return 110 * Math.pow(2, (ch / NF) * 3); };   // three octaves across the band
    var panOf = function (ch) { return (ch / NF) * 1.6 - 0.8; };
    function voice(a, type, ch) {
        var o = a.createOscillator(), g = a.createGain(), p = a.createStereoPanner ? a.createStereoPanner() : null;
        o.type = type; o.frequency.value = fq(ch); g.gain.value = 0;
        var tail = g;
        if (type === 'sawtooth') { var lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520; o.connect(lp); lp.connect(g); } else o.connect(g);
        if (p) { p.pan.value = panOf(ch); g.connect(p); tail = p; }
        tail.connect(S.master); o.start();
        return { o: o, g: g, p: p };
    }
    function audio() {
        if (S.ctx) { if (S.ctx.state === 'suspended') S.ctx.resume(); return; }
        var C = window.AudioContext || window.webkitAudioContext; if (!C) return;
        var a = S.ctx = new C(), comp = a.createDynamicsCompressor(); comp.threshold.value = -20; comp.connect(a.destination);
        S.master = a.createGain(); S.master.gain.value = 0; S.master.connect(comp);
        // a room for it to ring in: a short, dark tail made from decaying noise, mixed in under the dry sound
        if (a.createConvolver) {
            var len = a.sampleRate * 2.6 | 0, ir = a.createBuffer(2, len, a.sampleRate), rr = Cadence.rng(11);
            for (var ch = 0; ch < 2; ch++) { var irD = ir.getChannelData(ch); for (var j = 0; j < len; j++) irD[j] = (rr() * 2 - 1) * Math.pow(1 - j / len, 3.2); }
            var cv2 = a.createConvolver(), dark = a.createBiquadFilter(), wet = a.createGain();
            cv2.buffer = ir; dark.type = 'lowpass'; dark.frequency.value = 2400; wet.gain.value = 0.32;
            S.master.connect(cv2); cv2.connect(dark); dark.connect(wet); wet.connect(comp);
        }
        S.hum = voice(a, 'sawtooth', cad.hum.ch0);
        S.tone = voice(a, 'sine', cad.tone.ch0);
        S.blip = voice(a, 'triangle', cad.blip.ch0);
        // the noise floor: a quiet hiss, there in every scan
        var n = a.sampleRate * 2 | 0, buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0), r = Cadence.rng(7);
        for (var i = 0; i < n; i++) d[i] = r() * 2 - 1;
        var src = a.createBufferSource(), bp = a.createBiquadFilter(), hg = a.createGain();
        src.buffer = buf; src.loop = true; bp.type = 'bandpass'; bp.frequency.value = 1600; bp.Q.value = 0.7; hg.gain.value = 0;
        src.connect(bp); bp.connect(hg); hg.connect(S.master); src.start(); S.hiss = hg;
        level();
    }
    function level() { if (S.ctx) S.master.gain.setTargetAtTime(S.on && !document.hidden && shown && !paused ? 0.9 : 0, S.ctx.currentTime, 0.08); }
    function lineLevel(track, row) {   // mean power at the line, this row, above the floor of 1
        var c = Math.round(Cadence.pathCh(track, row)), s = 0, n = 0;
        for (var k = -1; k <= 1; k++) { var cc = c + k; if (cc >= 0 && cc < NF) { s += cad.P[row * NF + cc]; n++; } }
        return Math.max(0, Math.min(1, (s / n - 1) / 3));
    }
    function hear(row, live) {
        if (!S.ctx) return;
        var now = S.ctx.currentTime;
        var hl = live ? lineLevel(cad.hum, row) : 0, tl = live ? lineLevel(cad.tone, row) : 0;
        S.hum.g.gain.setTargetAtTime(0.05 * hl, now, 0.06);
        S.tone.g.gain.setTargetAtTime(0.09 * tl, now, 0.06);
        var bl = live ? lineLevel(cad.blip, row) : 0;
        S.blip.g.gain.setTargetAtTime(0.07 * bl, now, bl > 0.2 ? 0.015 : 0.12);   // a quick strike, a slower fade
        S.blip.o.frequency.setTargetAtTime(fq(cad.blip.ch0), now, 0.02);
        if (S.blip.p) S.blip.p.pan.setTargetAtTime(panOf(cad.blip.ch0), now, 0.02);
        S.tone.o.frequency.setTargetAtTime(fq(Cadence.pathCh(cad.tone, row)), now, 0.05);
        if (S.tone.p) S.tone.p.pan.setTargetAtTime(panOf(Cadence.pathCh(cad.tone, row)), now, 0.05);
        S.hiss.gain.setTargetAtTime(live ? 0.012 : 0, now, live ? 0.1 : 0.25);
    }
    // the payoff: the tone's three ON scans sounded together, each pitch where it was, each as loud as its SNR.
    // If a later rung threw it out, each note gets a sour twin a quarter-tone up, so the chord beats.
    function chord() {
        if (!S.ctx || S.chord) return; S.chord = true;
        var a = S.ctx, now = a.currentTime;
        for (var k = 0; k < SC; k += 2) {
            var ch = Cadence.pathCh(cad.tone, k * RS + RS / 2), amp = 0.06 * Math.min(1, Math.max(0, tone.snr[k]) / 25);
            var o = a.createOscillator(), g = a.createGain(); o.type = 'sine'; o.frequency.value = fq(ch);
            g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(amp, now + 0.5 + k * 0.12); g.gain.exponentialRampToValueAtTime(0.0003, now + 5.5);
            var p = a.createStereoPanner ? a.createStereoPanner() : null;
            if (p) { p.pan.value = panOf(ch); o.connect(g); g.connect(p); p.connect(S.master); } else { o.connect(g); g.connect(S.master); }
            o.start(now); o.stop(now + 5.6);
            if (first) {
                var o2 = a.createOscillator(), g2 = a.createGain(); o2.type = 'sine'; o2.frequency.value = fq(ch) * Math.pow(2, 1 / 24);
                g2.gain.setValueAtTime(0, now); g2.gain.linearRampToValueAtTime(amp * 0.8, now + 0.6 + k * 0.12); g2.gain.exponentialRampToValueAtTime(0.0003, now + 4.5);
                o2.connect(g2); g2.connect(S.master); o2.start(now); o2.stop(now + 4.6);
            }
        }
    }

    /* ---------- layout ---------- */
    function size() {
        dpr = Math.min(2, window.devicePixelRatio || 1);
        var r = cv.getBoundingClientRect();
        W = Math.max(2, Math.round(r.width * dpr)); H = Math.max(2, Math.round(r.height * dpr));
        if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
        wide = W / H > 1.3;
        if (wide) box = { x0: W * 0.5, x1: W * 0.9, y0: H * 0.1, y1: H * 0.7 };
        else box = { x0: W * 0.12, x1: W * 0.86, y0: H * 0.06, y1: H * 0.66 };
    }
    var X = function (ch) { return box.x0 + (ch + 0.5) / NF * (box.x1 - box.x0); };
    var Y = function (row) { return box.y1 - row / ROWS * (box.y1 - box.y0); };

    function phaseAt(tt) { return tt < T.look ? 'look' : tt < T.hum ? 'hum' : tt < T.blip ? 'blip' : tt < T.keep ? 'keep' : tt < T.hush ? 'hush' : 'gold'; }
    var ease = function (x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };

    function mono(txt, x, y, col, px, align) {
        ctx.font = '500 ' + Math.round(px * dpr) + 'px "JetBrains Mono", ui-monospace, monospace';
        ctx.fillStyle = col; ctx.textAlign = align || 'left'; ctx.textBaseline = 'alphabetic';
        if ('letterSpacing' in ctx) ctx.letterSpacing = (px * 0.16 * dpr).toFixed(1) + 'px';
        ctx.fillText(txt, x, y);
        if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    }

    // a four-point star, for the "on the star" mark
    function star4(x, y, r, col) {
        ctx.fillStyle = col; ctx.beginPath();
        for (var i = 0; i < 8; i++) { var a = i * Math.PI / 4 - Math.PI / 2, rr = i % 2 ? r * 0.28 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
        ctx.closePath(); ctx.fill();
    }

    function draw() {
        var ph = phaseAt(t), rowsShown = Math.min(ROWS, Math.floor(t / SCAN_T * RS));
        var scanDone = Math.min(SC, Math.floor(t / SCAN_T));            // whole scans measured so far
        var goldK = ph === 'gold' ? ease((t - T.hush) / 1.6) : 0;
        var humK = scanDone >= 2 ? ease((t - 2 * SCAN_T) / 1.2) : 0;
        var blipK = scanDone >= 5 ? ease((t - 5 * SCAN_T) / 1.2) : 0;   // judged once the third ON scan is in
        paint(rowsShown, goldK, humK, blipK);
        ctx.clearRect(0, 0, W, H);
        var bw = box.x1 - box.x0, bh = box.y1 - box.y0, lw = Math.max(1, dpr * 0.8);

        // the waterfall, crisp, then its own light, softened, on top
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(off, box.x0, box.y0, bw, bh);
        if ('filter' in ctx) {
            ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.28 + 0.4 * goldK;
            ctx.filter = 'blur(' + Math.round(5 * dpr) + 'px)'; ctx.imageSmoothingEnabled = true;
            ctx.drawImage(off, box.x0, box.y0, bw, bh); ctx.restore();
        }

        // the simulated transmitter band (rung 4): amber hatching, named down its length
        var B = Cadence.BAND, bx0 = box.x0 + B.lo / NF * bw, bx1 = box.x0 + (B.hi + 1) / NF * bw, inBand = goldK > 0 && fur.inBand;
        ctx.save(); ctx.beginPath(); ctx.rect(bx0, box.y0, bx1 - bx0, bh); ctx.clip();
        ctx.fillStyle = rgba(EMB, 0.05 + 0.08 * (inBand ? goldK : 0)); ctx.fillRect(bx0, box.y0, bx1 - bx0, bh);
        ctx.strokeStyle = rgba(EMB, 0.13 + 0.12 * (inBand ? goldK : 0)); ctx.lineWidth = lw;
        for (var hx = bx0 - bh; hx < bx1; hx += 9 * dpr) { ctx.beginPath(); ctx.moveTo(hx, box.y1); ctx.lineTo(hx + bh, box.y0); ctx.stroke(); }
        ctx.restore();
        ctx.save(); ctx.setLineDash([2 * dpr, 4 * dpr]); ctx.strokeStyle = rgba(EMB, 0.45); ctx.lineWidth = lw;
        ctx.beginPath(); ctx.moveTo(bx0, box.y0); ctx.lineTo(bx0, box.y1); ctx.moveTo(bx1, box.y0); ctx.lineTo(bx1, box.y1); ctx.stroke(); ctx.restore();
        ctx.save(); ctx.translate((bx0 + bx1) / 2 + 3 * dpr, box.y1 - 8 * dpr); ctx.rotate(-Math.PI / 2);
        mono(wide ? 'TRANSMITTER BAND · SIMULATED' : 'TRANSMITTER BAND', 0, 0, rgba(EMB, 0.78 + 0.22 * (inBand ? goldK : 0)), wide ? 9 : 7.5, 'left');
        ctx.restore();

        // the plate: frame, scan bands, ticks
        ctx.lineWidth = lw; ctx.strokeStyle = rgba(BRS, 0.55); ctx.strokeRect(box.x0 - 0.5, box.y0 - 0.5, bw + 1, bh + 1);
        var fs = wide ? 10 : 8.5;
        for (var k = 0; k < SC; k++) {
            var yA = Y(k * RS), yB = Y((k + 1) * RS), cur = rowsShown < ROWS && ((rowsShown / RS) | 0) === k;
            if (k) { ctx.strokeStyle = rgba(BRS, 0.3); ctx.beginPath(); ctx.moveTo(box.x0 - 6 * dpr, yA); ctx.lineTo(box.x1, yA); ctx.stroke(); }
            var lab = ON[k] ? 'ON' : 'OFF', a = k * RS < rowsShown ? (cur ? 1 : 0.62) : 0.25;
            mono(lab, box.x0 - 10 * dpr, (yA + yB) / 2 + 4 * dpr, rgba(ON[k] ? PAR : SLATE, a), fs, 'right');
        }
        for (var c = 0; c <= NF; c += 8) {
            var tx = box.x0 + c / NF * bw;
            ctx.strokeStyle = rgba(BRS, c % 32 ? 0.25 : 0.5); ctx.beginPath(); ctx.moveTo(tx, box.y1 + 1); ctx.lineTo(tx, box.y1 + (c % 32 ? 4 : 8) * dpr); ctx.stroke();
        }
        mono('FREQUENCY →', box.x1, box.y1 + 20 * dpr, rgba(PAR, 0.5), fs, 'right');
        mono(wide ? 'TIME ↑ · SIX FIVE-MINUTE SCANS' : 'TIME ↑', box.x0, box.y0 - 10 * dpr, rgba(PAR, 0.5), fs);

        // where the dish points right now: a star that lights while it looks, dark while it looks away
        if (rowsShown < ROWS) {
            var onNow = ON[(rowsShown / RS) | 0], sx = box.x1 - (wide ? 7 : 5) * dpr, sy = box.y0 - 14 * dpr, pulse = 0.75 + 0.25 * Math.sin(t * 5);
            if (onNow) {
                var sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, 16 * dpr); sg.addColorStop(0, rgba(GLD, 0.35 * pulse)); sg.addColorStop(1, rgba(GLD, 0));
                ctx.fillStyle = sg; ctx.fillRect(sx - 16 * dpr, sy - 16 * dpr, 32 * dpr, 32 * dpr);
            }
            star4(sx, sy, 5 * dpr, onNow ? rgba(GLD, 0.95) : rgba(SLATE, 0.45));
            mono(onNow ? 'ON THE STAR' : 'LOOKING AWAY', sx - 10 * dpr, sy + 4 * dpr, rgba(onNow ? PAR : SLATE, onNow ? 0.85 : 0.6), fs, 'right');
        }

        // the playhead
        if (rowsShown < ROWS) {
            var py = Y(rowsShown), g = ctx.createLinearGradient(0, py - 18 * dpr, 0, py);
            g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, rgba(INK[ph] || PAR, 0.22));
            ctx.fillStyle = g; ctx.fillRect(box.x0, py - 18 * dpr, bw, 18 * dpr);
            ctx.strokeStyle = rgba(INK[ph] || PAR, 0.85); ctx.lineWidth = 1.2 * dpr; ctx.beginPath(); ctx.moveTo(box.x0, py); ctx.lineTo(box.x1, py); ctx.stroke();
        }

        // the blip, once judged: a dashed ring where it should have come back, in the third ON scan
        if (blipK > 0) {
            var rx = X(cad.blip.ch0), ry = Y(4 * RS + (Cadence.BLIP_R0 + Cadence.BLIP_R1) / 2), rr2 = (wide ? 11 : 8) * dpr;
            ctx.save(); ctx.setLineDash([2 * dpr, 3 * dpr]); ctx.strokeStyle = rgba(ROSE, 0.7 * blipK * (1 - 0.6 * goldK)); ctx.lineWidth = lw;
            ctx.beginPath(); ctx.ellipse(rx, ry, rr2, rr2 * 1.5, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
        }

        // the payoff: a thread through the tone's three ON scans, gold if it got through rungs 1 to 4
        if (goldK > 0) {
            ctx.save(); ctx.setLineDash([3 * dpr, 5 * dpr]); ctx.strokeStyle = rgba(first ? EMB : GLD, 0.55 * goldK); ctx.lineWidth = 1 * dpr;
            ctx.beginPath(); ctx.moveTo(X(Cadence.pathCh(cad.tone, 0)) + 8 * dpr, Y(0)); ctx.lineTo(X(Cadence.pathCh(cad.tone, ROWS)) + 8 * dpr, Y(ROWS)); ctx.stroke(); ctx.restore();
        }

        // fingerprints: six bars under each line, its SNR per scan, as each scan completes.
        // Each sits under its own line when there is room, and is pushed aside (with a leader) when there isn't.
        var bwid = (wide ? 9 : 6) * dpr, gap = (wide ? 4 : 3) * dpr, wTot = SC * bwid + (SC - 1) * gap;
        var fps = [
            { kind: 'hum', track: cad.hum, j: hum, k: humK },
            { kind: 'blip', track: cad.blip, j: blip, k: blipK },
            { kind: 'tone', track: cad.tone, j: tone, k: goldK }
        ];
        // room for each is the wider of its bars and its longest label (measured on the final verdict, so nothing jumps)
        setFont(fs);
        fps.forEach(function (f) {
            f.lx = X(Cadence.pathCh(f.track, ROWS / 2)); f.cx = f.lx;
            f.w = Math.max(wTot, ctx.measureText(labels(f.kind, f.j).name).width, ctx.measureText(labels(f.kind, f.j).verdict).width);
        });
        if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
        fps.sort(function (a, b) { return a.cx - b.cx; });
        var sep = 18 * dpr, minX = box.x0 - 24 * dpr, maxX = Math.min(W - 6 * dpr, box.x1 + 24 * dpr);
        for (var it = 0; it < 4; it++) {
            for (var q = 0; q < fps.length; q++) {
                fps[q].cx = Math.max(minX + fps[q].w / 2, Math.min(maxX - fps[q].w / 2, fps[q].cx));
                if (q) fps[q].cx = Math.max(fps[q].cx, fps[q - 1].cx + (fps[q - 1].w + fps[q].w) / 2 + sep);
            }
            for (var q2 = fps.length - 1; q2 >= 0; q2--) {
                fps[q2].cx = Math.min(maxX - fps[q2].w / 2, fps[q2].cx);
                if (q2 < fps.length - 1) fps[q2].cx = Math.min(fps[q2].cx, fps[q2 + 1].cx - (fps[q2 + 1].w + fps[q2].w) / 2 - sep);
            }
        }
        fps.forEach(function (f) { f.align = 'center'; fingerprint(f, scanDone, fs, bwid, gap, wTot); });
    }

    function fingerprint(f, scanDone, fs, bwid, gap, wTot) {
        var j = f.j, k = f.k, kind = f.kind, n = SC, x0 = f.cx - wTot / 2;
        var top = box.y1 + 46 * dpr, hh = (wide ? 56 : 34) * dpr, base = top + hh;
        var s2y = function (s) { return base - Math.max(0, Math.min(30, s)) / 30 * hh; };
        if (kind === 'blip' && scanDone < 3) return;                    // nothing to show until it has flashed
        // a leader from the line down to its fingerprint
        ctx.save(); ctx.strokeStyle = rgba(PAR, 0.14); ctx.lineWidth = dpr * 0.8; ctx.setLineDash([1 * dpr, 3 * dpr]);
        ctx.beginPath(); ctx.moveTo(f.lx, box.y1 + 10 * dpr); ctx.lineTo(f.lx, box.y1 + 24 * dpr); ctx.lineTo(f.cx, top - 22 * dpr); ctx.stroke(); ctx.restore();
        ctx.strokeStyle = rgba(PAR, 0.18); ctx.lineWidth = dpr * 0.8; ctx.beginPath(); ctx.moveTo(x0 - 4 * dpr, base); ctx.lineTo(x0 + wTot + 4 * dpr, base); ctx.stroke();
        ctx.save(); ctx.setLineDash([2 * dpr, 3 * dpr]); ctx.strokeStyle = rgba(PAR, 0.45); ctx.beginPath(); ctx.moveTo(x0 - 4 * dpr, s2y(TH)); ctx.lineTo(x0 + wTot + 4 * dpr, s2y(TH)); ctx.stroke(); ctx.restore();
        var win = kind === 'tone' && k > 0 && !first;
        for (var s = 0; s < n; s++) {
            if (s >= scanDone) continue;
            var v = j.snr[s], y = s2y(v), bx = x0 + s * (bwid + gap), col = ON[s] ? (kind === 'tone' && k > 0 ? (win ? GLD : EMB) : PAR) : SLATE;
            if (kind === 'hum' && !ON[s] && v >= TH && k > 0) col = EMB;   // the hum, caught in an OFF scan
            if (kind === 'blip' && s === Cadence.BLIP_SCAN) col = k > 0 ? ROSE : PAR;
            ctx.fillStyle = rgba(col, ON[s] ? 0.9 : 0.75); ctx.fillRect(bx, y, bwid, base - y);
            if (kind === 'blip' && k > 0 && ON[s] && v < TH) {             // the ON scans it is missing from
                ctx.save(); ctx.setLineDash([2 * dpr, 2 * dpr]); ctx.strokeStyle = rgba(ROSE, 0.8 * k); ctx.lineWidth = dpr * 0.9;
                ctx.strokeRect(bx + 0.5, s2y(TH), bwid - 1, base - s2y(TH)); ctx.restore();
            }
        }
        var L = labels(kind, j), name = L.name, verdict = k > 0.5 ? L.verdict : '', vcol = L.col;
        var lx = f.align === 'left' ? x0 : f.align === 'right' ? x0 + wTot : f.cx;
        mono(name, lx, top - 8 * dpr, rgba(PAR, 0.6), fs, f.align);
        if (verdict) mono(verdict, lx, base + 16 * dpr, rgba(vcol, 1), fs, f.align);
        if (kind === 'tone' && k > 0) ladder(lx, base + 34 * dpr, f.align, k, fs);
        if (kind === 'tone' && k > 0 && !first) {   // the bright point: its glow
            var gx = X(Cadence.pathCh(f.track, ROWS - RS / 2)), gy = Y(ROWS - 1.5 * RS), r = (box.x1 - box.x0) * 0.22, gr = ctx.createRadialGradient(gx, gy, 0, gx, gy, r);
            gr.addColorStop(0, rgba(GLD, 0.16 * k)); gr.addColorStop(1, rgba(GLD, 0));
            ctx.fillStyle = gr; ctx.globalCompositeOperation = 'lighter'; ctx.fillRect(gx - r, gy - r, 2 * r, 2 * r); ctx.globalCompositeOperation = 'source-over';
        }
    }

    // a fingerprint's name and its final verdict
    function labels(kind, j) {
        if (kind === 'hum') return { name: 'THE HUM', verdict: j.rung === 1 ? (wide ? 'RUNG 1 · IN OFF' : 'RUNG 1') : '', col: EMB };
        if (kind === 'blip') return { name: 'THE BLIP', verdict: j.rung === 2 ? (wide ? 'RUNG 2 · ONCE' : 'RUNG 2') : '', col: ROSE };
        return { name: 'THE TONE', verdict: !first ? (wide ? 'THROUGH RUNGS 1–4' : 'RUNGS 1–4') : first === 4 ? (wide ? 'RUNG 4 · IN THE BAND' : 'RUNG 4') : 'RUNG ' + first, col: first ? EMB : GLD };
    }
    function setFont(px) {
        ctx.font = '500 ' + Math.round(px * dpr) + 'px "JetBrains Mono", ui-monospace, monospace';
        if ('letterSpacing' in ctx) ctx.letterSpacing = (px * 0.16 * dpr).toFixed(1) + 'px';
    }

    // the whole ladder under the tone: rungs it got past lit, the one that stopped it in ember, rung 5 hollow (not run here)
    function ladder(x, y, align, k, fs) {
        var px = (wide ? 17 : 12) * dpr, sz = (wide ? 13 : 9) * dpr, w = 5 * px - (px - sz);
        if (y + 4 * dpr > H) return;
        var x0 = align === 'left' ? x : align === 'right' ? x - w : x - w / 2;
        for (var r = 1; r <= 5; r++) {
            var bx = x0 + (r - 1) * px, by = y - sz + 2 * dpr, stopAt = first || 5, past = r < stopAt, stop = r === first, col;
            if (r === 5 && !first) {
                ctx.save(); ctx.setLineDash([2 * dpr, 2 * dpr]); ctx.strokeStyle = rgba(PAR, 0.45 * k); ctx.lineWidth = dpr * 0.8; ctx.strokeRect(bx + 0.5, by + 0.5, sz - 1, sz - 1); ctx.restore();
                col = rgba(PAR, 0.55 * k);
            } else if (past || stop) {
                ctx.fillStyle = rgba(stop ? EMB : GLD, (stop ? 0.9 : 0.8) * k); ctx.fillRect(bx, by, sz, sz); col = 'rgba(14,10,7,' + (0.95 * k).toFixed(3) + ')';
            } else {
                ctx.strokeStyle = rgba(PAR, 0.2 * k); ctx.lineWidth = dpr * 0.8; ctx.strokeRect(bx + 0.5, by + 0.5, sz - 1, sz - 1); col = rgba(PAR, 0.3 * k);
            }
            ctx.font = '600 ' + Math.round((wide ? 8 : 7) * dpr) + 'px "JetBrains Mono", ui-monospace, monospace';
            ctx.fillStyle = col; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(r), bx + sz / 2, by + sz / 2 + 0.5 * dpr);
        }
        ctx.textBaseline = 'alphabetic';
    }

    /* ---------- words: captions per beat, built from the measured numbers ---------- */
    var f1 = function (x) { return x.toFixed(1); };
    function caption(ph) {
        if (ph === 'look') return 'The dish looks at the star for one scan, then away for the next. Lines sit in the noise.';
        if (ph === 'hum') return hum.rung === 1
            ? 'The low line is there in the OFF scan too (SNR ' + f1(hum.snr[1]) + ', against ' + f1(hum.snr[0]) + ' at the star). It is there wherever the dish points: interference. Rung 1 throws it out.'
            : 'The low line is there wherever the dish points.';
        if (ph === 'blip') return 'Something flashed once, in the second look at the star (SNR ' + f1(blip.snr[2]) + '). If it came from the star, it should be back now, in the third.';
        if (ph === 'keep' || ph === 'hush') return (blip.rung === 2 ? 'The blip never came back. Missing from an ON scan, it fails rung 2. ' : '')
            + 'The tone came back every time the dish returned to the star, a little further right each time: it drifts.';
        var on = [tone.snr[0], tone.snr[2], tone.snr[4]].map(f1).join(', '), offv = [tone.snr[1], tone.snr[3], tone.snr[5]].map(f1).join(', ');
        if (!tone.passes) return 'The tone: SNR ' + on + ' at the star, ' + offv + ' away. It fails rung ' + tone.rung + '.';
        var head = 'The tone: SNR ' + on + ' at the star, ' + offv + ' away, measured here. ';
        if (first === 4) return head + 'It followed the star, so it passes rungs 1 and 2, but it sits in the simulated transmitter band: rung 4 throws it out. Plant it outside the band to try again.';
        if (first) return head + 'It passes rungs 1 and 2, then fails rung ' + first + '.';
        return head + 'It followed the star (rungs 1 and 2), it drifts, so it is no channel-edge spike (3), and it sits outside the transmitter band (4). Rung 5 asks whether another star shows it too. This stage has one star, so it is not a discovery yet.';
    }
    function setBeat(ph) {
        var key = ph === 'hush' ? 'keep' : ph;
        if (cap.textContent !== caption(ph)) cap.textContent = caption(ph);
        if (beat === ph) return; beat = ph;
        var idx = ORDER.indexOf(key), bars = rail.children, labs = railLab.children;
        rail.dataset.phase = key; railLab.dataset.phase = key;
        for (var i = 0; i < bars.length; i++) { bars[i].className = i < idx ? 'done' : i === idx ? 'now' : ''; labs[i].className = i === idx ? 'now' : ''; }
        if (key === 'gold') { rail.dataset.verdict = first ? 'out' : 'through'; railLab.dataset.verdict = rail.dataset.verdict; }
        else { delete rail.dataset.verdict; delete railLab.dataset.verdict; }
    }

    /* ---------- loop ---------- */
    function frame(now) {
        if (!running) return;
        var dt = Math.min(0.1, (now - (last || now)) / 1000); last = now;
        if (!paused) t += dt;
        if (t >= T.end) { t = 0; seed = (seed * 1103515245 + 12345) >>> 0; build(); S.chord = false; }
        var ph = phaseAt(t), row = Math.min(ROWS - 1, Math.floor(t / SCAN_T * RS));
        hear(row, ph !== 'hush' && ph !== 'gold' && !paused);
        if (ph === 'gold' && !paused) chord();
        setBeat(ph); draw();
        requestAnimationFrame(frame);
    }
    function start() { if (running || REDUCE || !shown || document.hidden) return; running = true; last = 0; requestAnimationFrame(frame); }
    function stop() { running = false; }
    function still() { t = T.end - 0.01; setBeat('gold'); draw(); }

    function replant(ch0) {
        plant = { ch0: ch0, drift: plant.drift };
        seed = (seed * 1103515245 + 12345) >>> 0; build(); t = 0; S.chord = false;
        if (REDUCE) still(); else { setBeat('look'); draw(); }
    }
    function chAt(clientX, clientY) {
        var r = cv.getBoundingClientRect(), x = (clientX - r.left) * dpr, y = (clientY - r.top) * dpr;
        var ch = (x - box.x0) / (box.x1 - box.x0) * NF, row = (box.y1 - y) / (box.y1 - box.y0) * ROWS;
        return ch - plant.drift * Math.max(0, Math.min(ROWS, row));    // start the drift so it passes under the touch
    }
    cv.addEventListener('pointerdown', function (e) { audio(); level(); replant(chAt(e.clientX, e.clientY)); });
    cv.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault(); audio(); level(); replant(6 + Math.random() * (NF - 12));
    });
    $('cs-plant').addEventListener('click', function () { audio(); level(); replant(6 + Math.random() * (NF - 12)); });
    var sb = $('cs-sound');
    sb.addEventListener('click', function () {
        S.on = sb.getAttribute('aria-pressed') !== 'true'; sb.setAttribute('aria-pressed', String(S.on)); sb.textContent = S.on ? 'Sound on' : 'Sound off';
        if (S.on) audio(); level();
    });
    var pb = $('cs-pause');
    pb.addEventListener('click', function () {
        paused = !paused; pb.setAttribute('aria-pressed', String(paused)); pb.textContent = paused ? 'Play' : 'Pause'; level();
    });
    document.addEventListener('visibilitychange', function () { level(); if (document.hidden) stop(); else start(); });
    if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { shown = es[0].isIntersecting; level(); if (shown) start(); else stop(); }).observe(cv);
    if ('ResizeObserver' in window) new ResizeObserver(function () { size(); if (!running) draw(); }).observe(cv);
    else window.addEventListener('resize', function () { size(); if (!running) draw(); });

    build(); size();
    if (REDUCE) still(); else { setBeat('look'); draw(); start(); }
    window.__listenStage = { judge: function () { return { tone: tone, hum: hum, blip: blip, further: fur, first: first }; }, T: T };
})();
