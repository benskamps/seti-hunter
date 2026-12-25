/* /listen · Screened so far. Renders screen/screen.json (scripts/bake_screen.py). */
(function () {
    "use strict";
    var root = document.querySelector('[data-slot="screen"]');
    if (!root) return;
    var ORDER = ["PASSES", "PARTIAL", "ONE-OFF", "NOT-RECOVERED", "RFI", "INCOMPLETE", "UNTESTED"];
    var fmt = function (n) { return Number(n).toLocaleString("en-US"); };
    var el = function (tag, cls, text) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    };

    function totals(d) {
        var box = el("div", "scr-totals");
        [["stars screened", fmt(d.stars)],
         ["candidates followed up", fmt(d.candidates)],
         ["channels read", (d.channels / 1e6).toFixed(1) + " M"],
         ["streamed, then deleted", d.streamed_gb + " GB"],
         ["held for review", fmt(d.held_for_review), d.held_for_review > 0]
        ].forEach(function (t) {
            var c = el("div", "scr-tot" + (t[2] ? " hot" : ""));
            c.appendChild(el("p", "l", t[0]));
            c.appendChild(el("p", "v", t[1]));
            box.appendChild(c);
        });
        return box;
    }

    function legend(d) {
        var ul = el("ul", "scr-legend");
        ORDER.forEach(function (v) {
            var n = d.verdict_totals[v] || 0;
            if (!n && v !== "PASSES") return;
            var li = el("li");
            var b = el("b", "v-" + v, v);
            li.appendChild(b);
            li.appendChild(document.createTextNode(fmt(n) + " · " + d.verdict_meaning[v]));
            ul.appendChild(li);
        });
        return ul;
    }

    function cand(c) {
        var box = el("div", "scr-cand");
        var head = el("p", "k");
        head.appendChild(el("b", "v-" + c.verdict, c.verdict));
        head.appendChild(document.createTextNode(c.held
            ? "  rank " + c.rank + " · frequency held for review"
            : "  rank " + c.rank + " · " + c.freq_mhz.toFixed(4) + " MHz · drift " + c.drift_hz_s + " Hz/s · weirdness " + c.weirdness));
        box.appendChild(head);
        box.appendChild(el("p", null, (c.kind ? c.kind + ". " : "") + (c.detail ? "Cadence: " + c.detail + "." : "")));
        if (c.fig) {
            var img = el("img");
            img.loading = "lazy";
            img.decoding = "async";
            img.src = c.fig;
            img.width = c.fig_w || 900;
            img.height = c.fig_h || 450;
            img.alt = "ON versus OFF waterfall around " + c.freq_mhz.toFixed(4) + " MHz, verdict " + c.verdict;
            box.appendChild(img);
        }
        return box;
    }

    function star(r) {
        var d = el("details", "scr-star");
        d.dataset.name = (r.name + " " + r.id).toLowerCase();
        var s = el("summary");
        var left = el("div");
        left.appendChild(el("div", "scr-name", r.name));
        left.appendChild(el("div", "scr-meta",
            r.set + " · " + r.band + "-band · MJD " + (r.mjd || "?") + " · " + (r.scans || "?") + " scans · " + fmt(r.streamed_mb) + " MB"));
        s.appendChild(left);
        var pips = el("div", "scr-pips");
        ORDER.forEach(function (v) {
            if (r.verdicts[v]) pips.appendChild(el("b", "v-" + v, r.verdicts[v] + " " + v));
        });
        s.appendChild(pips);
        d.appendChild(s);
        var body = el("div", "scr-body");
        d.addEventListener("toggle", function once() {
            if (!d.open || body.childNodes.length) return;
            r.candidates.forEach(function (c) { body.appendChild(cand(c)); });
        });
        d.appendChild(body);
        return d;
    }

    fetch("screen/screen.json", { cache: "no-cache" })
        .then(function (res) { if (!res.ok) throw new Error(res.status); return res.json(); })
        .then(function (d) {
            root.textContent = "";
            root.appendChild(totals(d));
            root.appendChild(legend(d));
            var find = el("label", "scr-find");
            find.appendChild(el("span", null, "find a star "));
            var inp = el("input");
            inp.type = "search";
            inp.placeholder = "e.g. HIP1086";
            inp.autocomplete = "off";
            find.appendChild(inp);
            root.appendChild(find);
            var list = el("div", "scr-list");
            d.rows.forEach(function (r) { list.appendChild(star(r)); });
            root.appendChild(list);
            inp.addEventListener("input", function () {
                var q = inp.value.trim().toLowerCase();
                Array.prototype.forEach.call(list.children, function (c) {
                    c.hidden = q && c.dataset.name.indexOf(q) < 0;
                });
            });
            var when = document.querySelector('[data-slot="screen-baked"]');
            if (when) when.textContent = "baked " + d.baked_at.slice(0, 10);
        })
        .catch(function () { root.textContent = "The screen results didn't load."; });
})();
