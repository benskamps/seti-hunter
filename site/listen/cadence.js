/* ==========================================================================
   /listen/ stage: one simulated cadence, and the first two rungs run on it
   --------------------------------------------------------------------------
   Six five-minute looks, ON (at the star) and OFF (elsewhere), alternating,
   drawn as one waterfall: frequency across, time up. The noise is drawn from
   the same distribution a power spectrum's bins follow (exponential, mean 1).
   Two things are planted in it:
     the hum     interference, a steady line in every scan wherever we point
     the tone    a drifting line that is only there while the dish is ON
     the blip    a still flash, about a minute long, in one ON scan only
   And the plate carries a simulated transmitter band, for rung 4.
   Nothing about the real survey is in here: no star, no frequency, no date.
   The rungs below are run on these numbers at run time, the same way for both
   lines: sum the power along the line's drift path in each scan, subtract the
   scan's own noise floor, divide by its own scatter. That number (an SNR) is
   what the stage shows and what its sound is built from.
   Pure: no DOM. stage.js draws it; the claims test runs it in node.
   ========================================================================== */
var Cadence = (function () {
    'use strict';
    var NF = 128;          // frequency channels across
    var RS = 36;           // rows (time steps) per scan
    var SCANS = 6;         // ON OFF ON OFF ON OFF
    var ROWS = RS * SCANS;
    var THRESH = 10;       // detection threshold, in SNR
    var HUM_CH = 30;       // where the interference sits
    var KEEP_OFF = 10;     // a planted tone keeps this many channels clear of the hum
    var ON = [true, false, true, false, true, false];
    var COARSE = 32;       // channels per coarse channel: their edges are where the receiver makes spikes
    var BAND = { lo: 106, hi: 122 };   // a simulated human-transmitter band (rung 4); not a real one
    var BLIP_SCAN = 2, BLIP_R0 = 10, BLIP_R1 = 22;   // the blip: second ON scan, rows 10 to 21 of it

    function rng(seed) {   // mulberry32: every cadence is reproducible from its seed
        var a = seed >>> 0;
        return function () {
            a = (a + 0x6D2B79F5) >>> 0;
            var t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    // a planted tone may start anywhere its whole drift stays on the band and off the hum
    function clampPlant(ch0, drift) {
        var span = drift * ROWS, lo = 6, hi = NF - 6 - Math.max(0, span);
        var c = Math.max(lo, Math.min(hi, ch0));
        var end = c + span;
        if (Math.max(c, end) > HUM_CH - KEEP_OFF && Math.min(c, end) < HUM_CH + KEEP_OFF) c = HUM_CH + KEEP_OFF;
        return c;
    }

    // seed: noise; plant: {ch0, drift} for the tone (channels, channels per row)
    function make(seed, plant) {
        var r = rng(seed), P = new Float32Array(ROWS * NF);
        var drift = plant && Number.isFinite(plant.drift) ? plant.drift : 0.09;
        var ch0 = clampPlant(plant && Number.isFinite(plant.ch0) ? plant.ch0 : 82, drift);
        var tone = { name: 'tone', ch0: ch0, drift: drift, amp: 3.4, onOnly: true };
        var hum = { name: 'hum', ch0: HUM_CH, drift: 0, amp: 3.0, onOnly: false };
        var blip = { name: 'blip', ch0: placeBlip(ch0, drift), drift: 0, amp: 7.5, onOnly: true };
        var b0 = BLIP_SCAN * RS + BLIP_R0, b1 = BLIP_SCAN * RS + BLIP_R1;
        var flick = rng(seed ^ 0x9E3779B9);
        for (var row = 0; row < ROWS; row++) {
            var on = ON[(row / RS) | 0];
            var hAmp = hum.amp * (0.8 + 0.4 * flick());     // interference flickers a little
            for (var c = 0; c < NF; c++) {
                var p = -Math.log(1 - r());                  // exponential noise, mean 1
                p += hAmp * prof(c - hum.ch0);
                if (on) p += tone.amp * prof(c - (tone.ch0 + tone.drift * row));
                if (row >= b0 && row < b1) p += blip.amp * prof(c - blip.ch0);
                P[row * NF + c] = p;
            }
        }
        return { seed: seed, P: P, tone: tone, hum: hum, blip: blip };
    }
    // the blip goes where it is farthest from both the hum and the tone's whole path, off the coarse edges
    function placeBlip(ch0, drift) {
        var best = 64, bestD = -1, end = ch0 + drift * ROWS, lo = Math.min(ch0, end), hi = Math.max(ch0, end);
        for (var c = 8; c <= NF - 8; c++) {
            if (Math.abs(c % COARSE) < 4 || COARSE - (c % COARSE) < 4) continue;
            var dt = c < lo ? lo - c : c > hi ? c - hi : 0;
            var d = Math.min(dt, Math.abs(c - HUM_CH));
            if (d > bestD) { bestD = d; best = c; }
        }
        return best;
    }
    function prof(d) { return Math.exp(-0.5 * (d / 0.8) * (d / 0.8)); }   // a line ~2 channels wide

    function pathCh(track, row) { return track.ch0 + track.drift * row; }

    // the SNR of one line in one scan, measured from the waterfall alone
    function snr(cad, track, scan) {
        var P = cad.P, r0 = scan * RS, sum = 0, n = 0;
        // that scan's own floor and scatter, from every pixel well away from both lines
        var fs = 0, fs2 = 0, fn = 0;
        for (var row = r0; row < r0 + RS; row++) {
            var a = pathCh(cad.tone, row), b = pathCh(cad.hum, row), bl = cad.blip ? cad.blip.ch0 : -99;
            for (var c = 0; c < NF; c++) {
                if (Math.abs(c - a) < 4 || Math.abs(c - b) < 4 || Math.abs(c - bl) < 4) continue;
                var v = P[row * NF + c]; fs += v; fs2 += v * v; fn++;
            }
        }
        var mu = fs / fn, sd = Math.sqrt(Math.max(1e-9, fs2 / fn - mu * mu));
        for (var row2 = r0; row2 < r0 + RS; row2++) {
            var cc = Math.round(pathCh(track, row2));
            for (var k = -1; k <= 1; k++) { var c2 = cc + k; if (c2 < 0 || c2 >= NF) continue; sum += P[row2 * NF + c2]; n++; }
        }
        return (sum - n * mu) / (sd * Math.sqrt(n));
    }

    // rungs 1 and 2, as the survey words them
    function judge(cad, track) {
        var s = [], inOn = 0, inOff = 0;
        for (var k = 0; k < SCANS; k++) {
            s.push(snr(cad, track, k));
            if (s[k] >= THRESH) { if (ON[k]) inOn++; else inOff++; }
        }
        var rung = inOff > 0 ? 1 : inOn < 3 ? 2 : 0;
        return { snr: s, inOn: inOn, inOff: inOff, rung: rung, passes: rung === 0 };
    }

    // rungs 3 and 4, simulated, for a line that passed 1 and 2:
    //   3  an instrument artifact: a line that sits still on a coarse-channel edge
    //   4  inside the transmitter band for at least half its rows
    // rung 5 needs a second star's cadence, which this stage does not have.
    function onEdge(ch) { var m = ((ch % COARSE) + COARSE) % COARSE; return Math.min(m, COARSE - m) < 1.5; }
    function further(track) {
        var edge = 0, band = 0;
        for (var row = 0; row < ROWS; row++) {
            var ch = pathCh(track, row);
            if (onEdge(ch)) edge++;
            if (ch >= BAND.lo && ch <= BAND.hi) band++;
        }
        var still = Math.abs(track.drift) < 0.01;
        return { artifact: still && edge >= ROWS / 2, inBand: band >= ROWS / 2, bandShare: band / ROWS };
    }
    // the first rung that throws a line out, 0 if it gets through rungs 1 to 4
    function firstRung(j, f) { return j.rung ? j.rung : f.artifact ? 3 : f.inBand ? 4 : 0; }

    return { NF: NF, RS: RS, SCANS: SCANS, ROWS: ROWS, THRESH: THRESH, ON: ON, HUM_CH: HUM_CH,
             COARSE: COARSE, BAND: BAND, BLIP_SCAN: BLIP_SCAN, BLIP_R0: BLIP_R0, BLIP_R1: BLIP_R1,
             rng: rng, make: make, snr: snr, judge: judge, further: further, firstRung: firstRung,
             pathCh: pathCh, clampPlant: clampPlant, placeBlip: placeBlip };
})();
if (typeof module !== 'undefined') module.exports = Cadence;
