#!/usr/bin/env python3
"""
api_smoke_test.py — Test de fumée + vérification scientifique de l'API Phase Diversity.

1. Upload (POST /api/parse-images) des FITS synthétiques produits par
   gen_synthetic_data.py, et des cas limites (codes HTTP attendus/obtenus).
2. POST /api/preview-config avec la config par défaut de l'UI.
3. POST /api/search-phase avec la config par défaut de l'UI puis avec
   phase_flag=True, et avec plus de modes (champ nb_modes=K).
4. Projection de la phase retrouvée (phase_map_notilt, en nm) sur les Zernike
   (Noll) et comparaison avec la vérité terrain (truth.json).
5. WebSocket /ws/logs : vérifie que les logs arrivent PENDANT le calcul.
6. Deux recherches concurrentes : mesure la sérialisation.

Dépendances : uniquement la bibliothèque standard + numpy (+ 'websockets'
pour l'étape 5, présent dans backend/venv). Aucune dépendance à 'requests'.

Usage :
    backend/venv/bin/python docs/audit-2026-12/tools/api_smoke_test.py \
        --api http://localhost:8000 --data /tmp/pd-data [--quick]

Code retour : 0 si toutes les vérifications "bloquantes" passent, 1 sinon.
"""
import argparse
import asyncio
import json
import os
import sys
import threading
import time
import urllib.request
import urllib.error
import uuid

import numpy as np

UI_DEFAULT_CONFIG = {  # frontend/src/types/session.ts DEFAULT_OPTICAL_CONFIG
    "xc": None, "yc": None, "N": None, "defoc_z": [-0.01, 0.01], "pupilType": 0,
    "flattening": 1.0, "obscuration": 0.28, "angle": 0.0, "nedges": 0,
    "spiderAngle": 0.0, "spiderArms": [], "spiderOffset": [], "illum": [1.0, 0, 0, 0],
    "wvl": 800e-9, "fratio": 30.0, "pixelSize": 7.4e-6, "edgeblur_percent": 3.0,
    "object_fwhm_pix": 0.7, "object_shape": "gaussian", "basis": "eigen", "Jmax": 55,
}
UI_DEFAULT_FLAGS = {  # frontend/src/types/session.ts DEFAULT_SEARCH_FLAGS
    "defoc_z_flag": False, "focscale_flag": False, "optax_flag": True,
    "amplitude_flag": True, "background_flag": False, "phase_flag": True,
    "illum_flag": False, "objsize_flag": False, "estimate_snr": False,
    "verbose": False, "tolerance": 1e-5,
}

RESULTS = []  # (name, ok, detail, blocking)


def check(name, ok, detail="", blocking=True):
    RESULTS.append((name, bool(ok), detail, blocking))
    print(f"[{'PASS' if ok else 'FAIL'}] {name} {detail}")


def post_multipart(url, paths):
    boundary = uuid.uuid4().hex
    body = b""
    for p in paths:
        body += (f"--{boundary}\r\nContent-Disposition: form-data; name=\"files\"; "
                 f"filename=\"{os.path.basename(p)}\"\r\nContent-Type: application/octet-stream\r\n\r\n").encode()
        body += open(p, "rb").read() + b"\r\n"
    body += f"--{boundary}--\r\n".encode()
    req = urllib.request.Request(url, data=body, headers={"Content-Type": f"multipart/form-data; boundary={boundary}"})
    return _do(req)


def post_json(url, payload, timeout=600):
    req = urllib.request.Request(url, data=json.dumps(payload).encode(), headers={"Content-Type": "application/json"})
    return _do(req, timeout)


def _do(req, timeout=600):
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, json.loads(r.read() or b"null")
    except urllib.error.HTTPError as e:
        raw = e.read()
        try:
            return e.code, json.loads(raw)
        except Exception:
            return e.code, raw.decode(errors="replace")[:300]


# ---------------------------------------------------------------- Zernike (Noll)
def noll_to_nm(j):
    n = 0
    while j > (n + 1) * (n + 2) // 2:
        n += 1
    m_list = [m for m in range(-n, n + 1, 2)]
    k = j - n * (n + 1) // 2 - 1
    ms = sorted({abs(m) for m in m_list})
    order = []
    for m in ms:
        order += [m] if m == 0 else [m, m]
    m = order[k]
    return n, m


def zernike(j, r, t):
    from math import factorial
    n, m = noll_to_nm(j)
    R = np.zeros_like(r)
    for s in range((n - m) // 2 + 1):
        R += (-1) ** s * factorial(n - s) / (factorial(s) * factorial((n + m) // 2 - s) * factorial((n - m) // 2 - s)) * r ** (n - 2 * s)
    if m == 0:
        return np.sqrt(n + 1) * R
    f = np.cos(m * t) if j % 2 == 0 else np.sin(m * t)
    return np.sqrt(2 * (n + 1)) * R * f


def project_zernike(phase_map_nm, pupilmap, pdiam, jmax=22):
    pm = np.array(phase_map_nm); pup = np.array(pupilmap)
    N = pm.shape[0]
    g = np.arange(N) - N / 2.0
    x, y = np.meshgrid(g, g, indexing="ij")
    idx = pup.nonzero()
    r = np.sqrt(x[idx] ** 2 + y[idx] ** 2) / (pdiam / 2)
    t = np.arctan2(y[idx], x[idx])
    Z = np.stack([zernike(j, r, t) for j in range(1, jmax + 1)], axis=1)
    c, *_ = np.linalg.lstsq(Z, pm[idx], rcond=None)
    return {j: float(c[j - 1]) for j in range(1, jmax + 1)}


def compare(name, results, config_info, truth, tol_nm=10.0, blocking=True):
    coeffs = project_zernike(results["phase_map_notilt"], results["pupilmap"], config_info["pdiam"])
    tz = {int(k): v for k, v in truth["zernike_noll_nm_rms"].items()}
    lines, worst = [], 0.0
    for j in range(4, 16):
        err = coeffs[j] - tz.get(j, 0.0)
        worst = max(worst, abs(err))
        lines.append(f"Z{j}: vrai={tz.get(j, 0.0):6.1f} retrouvé={coeffs[j]:7.1f} nm")
    print("   " + "\n   ".join(lines))
    check(name, worst < tol_nm, f"(écart max Z4-Z15 = {worst:.1f} nm, tolérance {tol_nm} nm)", blocking)
    return coeffs, worst


# ---------------------------------------------------------------- tests
def test_parse(api, data):
    st, js = post_multipart(f"{api}/api/parse-images", [f"{data}/nominal_0.fits", f"{data}/nominal_1.fits"])
    check("parse-images nominal (2 FITS)", st == 200 and np.array(js["images"]).shape == (2, 128, 128), f"HTTP {st}")
    if st == 200:
        keys = set(js["stats"])
        check("stats: clés attendues par le frontend (min/max/mean/std)",
              {"min", "max", "mean", "std"} <= keys, f"clés reçues={sorted(keys)}", blocking=False)
    return js

EDGE_CASES = [  # (nom, fichiers, codes HTTP acceptables)
    ("2 x .npy (annoncé dans README)", ["nominal.npy", "nominal.npy"], (200,)),
    ("image unique", ["edge_single.fits"], (400,)),
    ("tailles différentes 128/96", ["edge_size_a.fits", "edge_size_b.fits"], (400,)),
    ("NaN", ["edge_nan_0.fits", "edge_nan_1.fits"], (200, 400)),
    ("saturé", ["edge_sat_0.fits", "edge_sat_1.fits"], (200,)),
    ("non carré 128x192", ["edge_rect_0.fits", "edge_rect_1.fits"], (200,)),
    ("1024x1024", ["edge_huge_0.fits", "edge_huge_1.fits"], (200,)),
    ("mauvaise extension .txt", ["edge_wrongext.txt", "edge_wrongext.txt"], (400,)),
    ("cube 3D (3,128,128)", ["edge_cube3d.fits"], (200,)),
    ("uint16 BZERO", ["edge_u16_0.fits", "edge_u16_1.fits"], (200,)),
    ("extension .FITS majuscule", ["EDGE_UPPER_0.FITS", "EDGE_UPPER_1.FITS"], (200,)),
    ("FITS corrompu + 1 valide", ["edge_corrupt.fits", "nominal_0.fits"], (400,)),
    ("cube mauvais axe (128,128,2)", ["edge_cube_wrongaxis.fits"], (400,)),
    ("MEF 2 HDU image", ["edge_mef.fits"], (200,)),
]


def test_edges(api, data):
    out = {}
    for name, files, ok_codes in EDGE_CASES:
        t0 = time.time()
        st, js = post_multipart(f"{api}/api/parse-images", [f"{data}/{f}" for f in files])
        dt = time.time() - t0
        detail = js.get("detail") if isinstance(js, dict) and "detail" in js else (
            f"shape={js['stats']['shape']} dtype={js['stats']['original_dtype']}" if isinstance(js, dict) and "stats" in js else str(js)[:120])
        check(f"parse-images [{name}]", st in ok_codes, f"HTTP {st} ({dt:.1f}s) -> {detail}", blocking=False)
        out[name] = (st, js)
    return out


def test_search(api, images, truth, quick=False):
    base = {"images": images, "config": dict(UI_DEFAULT_CONFIG)}
    st, js = post_json(f"{api}/api/preview-config", base)
    check("preview-config défaut UI", st == 200, f"HTTP {st} {js.get('config_info') if isinstance(js, dict) else js}")

    t0 = time.time()
    st, js = post_json(f"{api}/api/search-phase", {**base, **UI_DEFAULT_FLAGS})
    check("search-phase flags par défaut UI", st == 200, f"HTTP {st} en {time.time()-t0:.1f}s")
    if st == 200:
        r = js["results"]
        check("JSON: tous les champs de PhaseResults présents",
              all(k in r for k in ["phase", "phase_map", "model_images", "rms_stats"]))
        check("SearchPhaseResponse.warnings présent (attendu par types/session.ts)", "warnings" in js, blocking=False)
        compare("Sanity: flags par défaut UI retrouvent les aberrations", r, js["config_info"], truth, blocking=False)

    flags = dict(UI_DEFAULT_FLAGS, phase_flag=True)
    t0 = time.time()
    st, js = post_json(f"{api}/api/search-phase", {**base, **flags})
    dt = time.time() - t0
    check("search-phase phase_flag=True", st == 200, f"HTTP {st} en {dt:.1f}s")
    if st == 200:
        r = js["results"]
        print(f"   {len(r['phase'])} coefficients modaux ajustés ; rms notilt={r['rms_stats']['raw_notilt']:.1f} nm")
        compare("Sanity: phase_flag=True (10 modes, défaut coeur)", r, js["config_info"], truth, tol_nm=10, blocking=False)
    if quick:
        return
    for K in (20, 30):
        t0 = time.time()
        st, js = post_json(f"{api}/api/search-phase", {**base, **flags, "nb_modes": K})
        dt = time.time() - t0
        if st == 200:
            print(f"   K={K} modes, {dt:.1f}s")
            check(f"nb_modes={K}: {K} coefficients et config_info.fitted_modes",
                  len(js["results"]["phase"]) == K and js["config_info"].get("fitted_modes") == K,
                  f"len(phase)={len(js['results']['phase'])} config_info={js['config_info'].get('fitted_modes')}/{js['config_info'].get('basis_size')}")
            compare(f"Sanity: phase_flag=True, {K} modes (nb_modes)", js["results"], js["config_info"], truth, tol_nm=10)
        else:
            check(f"search-phase {K} modes", False, f"HTTP {st} {js}")
    # nb_modes > taille de base, ou incohérent avec initial_phase -> 400 lisible
    st, js = post_json(f"{api}/api/search-phase", {**base, **flags, "nb_modes": UI_DEFAULT_CONFIG["Jmax"] + 1})
    check("nb_modes > Jmax -> 400", st == 400, f"HTTP {st} {js.get('detail') if isinstance(js, dict) else js}")
    cfg = dict(UI_DEFAULT_CONFIG, initial_phase=[0.0] * 10)
    st, js = post_json(f"{api}/api/search-phase", {"images": images, "config": cfg, **flags, "nb_modes": 20})
    check("nb_modes != len(initial_phase) -> 400", st == 400, f"HTTP {st} {js.get('detail') if isinstance(js, dict) else js}")


def test_guards(api, data, images):
    """Garde-fous : plafond mémoire (1024² refusé vite), confirmation du coeur (409 puis force)."""
    huge = post_multipart(f"{api}/api/parse-images", [f"{data}/edge_huge_0.fits", f"{data}/edge_huge_1.fits"])[1]
    if isinstance(huge, dict) and "images" in huge:
        t0 = time.time()
        st, js = post_json(f"{api}/api/search-phase", {"images": huge["images"], "config": UI_DEFAULT_CONFIG,
                                                        **UI_DEFAULT_FLAGS, "force": True})
        dt = time.time() - t0
        check("1024² (N auto) refusé vite même avec force (plafond mémoire)",
              st == 400 and isinstance(js, dict) and js.get("code") == "memory_limit" and dt < 10,
              f"HTTP {st} en {dt:.1f}s : {(js.get('detail') if isinstance(js, dict) else js)!s:.160}")
    cfg = dict(UI_DEFAULT_CONFIG, pixelSize=13e-6)  # échantillonnage 1,8 < 2 : le coeur demande confirmation
    st, js = post_json(f"{api}/api/search-phase", {"images": images, "config": cfg, **UI_DEFAULT_FLAGS})
    check("Shannon violé sans force -> 409 + message du coeur",
          st == 409 and isinstance(js, dict) and js.get("code") == "confirmation_required" and js.get("warnings"),
          f"HTTP {st} {(js.get('warnings') or [''])[0][:80] if isinstance(js, dict) else js!s:.80}")
    st, js = post_json(f"{api}/api/search-phase", {"images": images, "config": cfg, **UI_DEFAULT_FLAGS, "force": True})
    check("Shannon violé avec force -> 200 + warning", st == 200 and any("Shannon" in w for w in js.get("warnings", [])),
          f"HTTP {st}")


def test_ws_realtime(api, images):
    try:
        import websockets
    except ImportError:
        print("websockets absent : test WS ignoré"); return
    ws_url = api.replace("http", "ws") + "/ws/logs"
    stamps = []

    async def listen(stop):
        async with websockets.connect(ws_url) as ws:
            while not stop.is_set():
                try:
                    m = await asyncio.wait_for(ws.recv(), 0.2)
                    stamps.append((time.time(), m))
                except asyncio.TimeoutError:
                    pass

    stop = threading.Event()
    th = threading.Thread(target=lambda: asyncio.run(listen(stop)), daemon=True)
    th.start(); time.sleep(1.0)
    t0 = time.time()
    st, _ = post_json(f"{api}/api/search-phase", {"images": images, "config": UI_DEFAULT_CONFIG,
                                                  **dict(UI_DEFAULT_FLAGS, phase_flag=True)})
    t1 = time.time(); time.sleep(1.5); stop.set(); th.join(3)
    during = [s for s, _ in stamps if t0 < s < t1 - 0.05]
    after = [s for s, _ in stamps if s >= t1 - 0.05]
    check("WS: logs reçus", len(stamps) > 1, f"{len(stamps)} messages")
    check("WS: logs diffusés PENDANT le calcul (temps réel)", len(during) > 0,
          f"pendant={len(during)} après la fin={len(after)} (calcul {t1-t0:.1f}s)", blocking=False)


def test_concurrency(api, images):
    payload = {"images": images, "config": UI_DEFAULT_CONFIG, **dict(UI_DEFAULT_FLAGS, phase_flag=True)}
    t0 = time.time(); post_json(f"{api}/api/search-phase", payload); single = time.time() - t0
    times = {}

    def run(i):
        s = time.time(); post_json(f"{api}/api/search-phase", payload); times[i] = time.time() - s

    def ping():
        s = time.time()
        urllib.request.urlopen(f"{api}/", timeout=600).read()
        times["ping"] = time.time() - s

    ths = [threading.Thread(target=run, args=(i,)) for i in range(2)]
    t0 = time.time()
    for t in ths: t.start()
    time.sleep(0.3); ping()
    for t in ths: t.join()
    total = time.time() - t0
    check("Concurrence: GET / répond pendant un calcul (<1s)", times["ping"] < 1.0,
          f"GET / = {times['ping']:.1f}s ; 1 run = {single:.1f}s ; 2 runs simultanés = {total:.1f}s", blocking=False)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--api", default="http://localhost:8000")
    ap.add_argument("--data", default="synthetic_data")
    ap.add_argument("--quick", action="store_true", help="ignore les cas limites, K modes, WS et concurrence")
    a = ap.parse_args()
    truth = json.load(open(f"{a.data}/truth.json"))
    parsed = test_parse(a.api, a.data)
    images = parsed["images"]
    if not a.quick:
        test_edges(a.api, a.data)
    test_search(a.api, images, truth, a.quick)
    if not a.quick:
        test_guards(a.api, a.data, images)
        test_ws_realtime(a.api, images)
        test_concurrency(a.api, images)
    nfail = [r for r in RESULTS if not r[1]]
    print(f"\n{len(RESULTS) - len(nfail)}/{len(RESULTS)} OK ; échecs bloquants : {sum(1 for r in nfail if r[3])}")
    sys.exit(1 if any(r[3] for r in nfail) else 0)


if __name__ == "__main__":
    main()
