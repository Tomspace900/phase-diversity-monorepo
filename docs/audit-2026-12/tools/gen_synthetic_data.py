#!/usr/bin/env python3
"""
gen_synthetic_data.py — Génère des images de diversité de phase synthétiques
(PSF défocalisées avec aberrations connues) + des cas limites pour tester
l'application Phase Diversity.

Le modèle direct réutilise la classe Opticsetup du coeur (paquet phase-diversity,
importé sans modification via phase_diversity_app/core_loader.py) : pupille, éclairement, défocus et
convolution pixel sont donc exactement ceux de l'algorithme. La phase injectée
est construite en ZONAL à partir de polynômes de Zernike (normalisation de Noll,
zernike.zer), indépendamment de la base modale utilisée ensuite pour l'ajustement.

Usage :
    python docs/audit-2026-12/tools/gen_synthetic_data.py \
        --backend-dir backend --out /tmp/pd-data

Sorties (dans --out) :
    nominal_{0,1}.fits / nominal.npy   2 images, config par défaut de l'UI
                                        (λ=800nm, f/30, pix 7.4µm, obsc 0.28,
                                        défocus ±10 mm), 128x128, bruit photon+lecture
    nominal3_{0,1,2}.fits              3 images (-10, 0, +10 mm)
    truth.json                         paramètres et coefficients Zernike injectés (nm RMS)
    edge_*                             cas limites (tailles différentes, image unique,
                                        NaN, saturation, non carré, énorme, mauvaise
                                        extension, cube 3D, int16 BZERO, extension en
                                        majuscules, FITS corrompu)

Pré-requis : phase-diversity-app installé (numpy, astropy, le cœur).
"""
import argparse
import json
import os
import sys
import io
import contextlib

import numpy as np

# --- Configuration "par défaut" de l'UI (frontend/src/types/session.ts) ---
DEFAULT = dict(
    wvl=800e-9, fratio=30.0, pixelSize=7.4e-6, obscuration=0.28,
    illum=[1.0, 0.0, 0.0, 0.0], edgeblur_percent=3.0, object_fwhm_pix=0.7,
)
# Aberrations injectées : indice de Noll -> nm RMS
TRUTH_ZERNIKE_NM = {5: 60.0, 6: -30.0, 7: 40.0, 8: -25.0, 11: 30.0}


def load_core(backend_dir):
    # Installed app (pip install phase-diversity-app / pip install -e .), or the
    # sources in backend_dir with the phase-diversity core installed
    sys.path.insert(0, os.path.abspath(backend_dir))
    from phase_diversity_app.core_loader import div, zer  # noqa: E402
    return div, zer


def simulate(div, zer, N, defoc_z, zern_nm, flux=2e6, ron=3.0, bg=10.0, seed=0, **cfg):
    """Retourne un cube (nbim, N, N) centré (indices [x, y], convention du coeur)."""
    c = dict(DEFAULT); c.update(cfg)
    with contextlib.redirect_stdout(io.StringIO()):
        p = div.Opticsetup(np.zeros((len(defoc_z), N, N)), None, None, None, list(defoc_z),
                           0, 1.0, c["obscuration"], 0.0, 0, 0.0, [], [], c["illum"],
                           c["wvl"], c["fratio"], c["pixelSize"], c["edgeblur_percent"],
                           c["object_fwhm_pix"], "gaussian", "eigen", 12)
    phi = np.zeros(p.r.size)
    for j, nm in zern_nm.items():
        phi += nm * 1e-9 * 2 * np.pi / p.wvl * zer.zer(p.r, p.theta, j)
    a4 = p.defoc_z / p.rad2z
    tf_obj = p.tf_pixobj * p.compute_tf_object(c["object_fwhm_pix"], "gaussian")
    imgs = []
    for i in range(p.nbim):
        E = p.mappy(p.pupillum * np.exp(1j * (p.defoc * a4[i] + phi)))
        psf = np.abs(np.fft.ifft2(E)) ** 2
        psf = np.fft.fft2(np.fft.ifft2(psf) * tf_obj).real
        psf = np.clip(psf, 0, None)
        psf = psf / psf.sum() * flux
        imgs.append(np.fft.fftshift(psf))  # recentre (le coeur refait un fftshift)
    imgs = np.array(imgs)
    rng = np.random.default_rng(seed)
    noisy = rng.poisson(imgs + bg).astype(float) + rng.normal(0, ron, imgs.shape) - bg
    return noisy, p


def save_fits(path, arr, **hdr):
    from astropy.io import fits
    h = fits.Header()
    for k, v in hdr.items():
        h[k] = v
    fits.PrimaryHDU(arr, header=h).writeto(path, overwrite=True)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--backend-dir", default="backend")
    ap.add_argument("--out", default="synthetic_data")
    ap.add_argument("--size", type=int, default=128)
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)
    div, zer = load_core(args.backend_dir)
    from astropy.io import fits

    N = args.size
    d2 = [-0.01, 0.01]
    d3 = [-0.01, 0.0, 0.01]
    cube2, p = simulate(div, zer, N, d2, TRUTH_ZERNIKE_NM, seed=1)
    cube3, _ = simulate(div, zer, N, d3, TRUTH_ZERNIKE_NM, seed=2)
    for i in range(2):
        save_fits(f"{args.out}/nominal_{i}.fits", cube2[i].astype(np.float32), DEFOC=d2[i])
    np.save(f"{args.out}/nominal.npy", cube2)
    for i in range(3):
        save_fits(f"{args.out}/nominal3_{i}.fits", cube3[i].astype(np.float32), DEFOC=d3[i])
    # Sans aberration (contrôle : doit donner ~0 nm)
    flat, _ = simulate(div, zer, N, d2, {}, seed=3)
    for i in range(2):
        save_fits(f"{args.out}/flat_{i}.fits", flat[i].astype(np.float32))

    truth = dict(config=DEFAULT, defoc_z_2=d2, defoc_z_3=d3, size=N,
                 zernike_noll_nm_rms={str(k): v for k, v in TRUTH_ZERNIKE_NM.items()},
                 pdiam=float(p.pdiam), nphi=int(p.r.size))
    json.dump(truth, open(f"{args.out}/truth.json", "w"), indent=2)

    # ---------------- Cas limites ----------------
    e = args.out
    save_fits(f"{e}/edge_single.fits", cube2[0])
    save_fits(f"{e}/edge_size_a.fits", cube2[0])
    save_fits(f"{e}/edge_size_b.fits", cube2[1][:96, :96])
    nan = cube2.copy(); nan[0, 10, 10] = np.nan; nan[1, 64, 64] = np.nan
    save_fits(f"{e}/edge_nan_0.fits", nan[0]); save_fits(f"{e}/edge_nan_1.fits", nan[1])
    sat = np.clip(cube2 * 50, None, 65535.0)
    save_fits(f"{e}/edge_sat_0.fits", sat[0]); save_fits(f"{e}/edge_sat_1.fits", sat[1])
    rect, _ = simulate(div, zer, 128, d2, TRUTH_ZERNIKE_NM, seed=4)
    rect = np.pad(rect, ((0, 0), (0, 0), (32, 32)))  # 128 x 192
    save_fits(f"{e}/edge_rect_0.fits", rect[0]); save_fits(f"{e}/edge_rect_1.fits", rect[1])
    huge = np.pad(cube2, ((0, 0), (448, 448), (448, 448)))  # 1024 x 1024
    save_fits(f"{e}/edge_huge_0.fits", huge[0].astype(np.float32))
    save_fits(f"{e}/edge_huge_1.fits", huge[1].astype(np.float32))
    np.save(f"{e}/edge_wrongext.txt", cube2)  # écrit edge_wrongext.txt.npy
    os.replace(f"{e}/edge_wrongext.txt.npy", f"{e}/edge_wrongext.txt")
    save_fits(f"{e}/edge_cube3d.fits", cube3.astype(np.float32))
    # int16 avec BZERO (style uint16 caméra) : astropy écrit BZERO=32768 pour du uint16
    u16 = np.clip(cube2 / cube2.max() * 60000, 0, 65535).astype(np.uint16)
    fits.PrimaryHDU(u16[0]).writeto(f"{e}/edge_u16_0.fits", overwrite=True)
    fits.PrimaryHDU(u16[1]).writeto(f"{e}/edge_u16_1.fits", overwrite=True)
    save_fits(f"{e}/EDGE_UPPER_0.FITS", cube2[0]); save_fits(f"{e}/EDGE_UPPER_1.FITS", cube2[1])
    with open(f"{e}/edge_corrupt.fits", "wb") as f:
        f.write(b"SIMPLE  =                    T" + b"\x00" * 100)
    # Cube 3D avec défocus en dernière dimension (128,128,2) -> mauvais axe
    save_fits(f"{e}/edge_cube_wrongaxis.fits", np.moveaxis(cube2, 0, -1).astype(np.float32))
    # Multi-extension FITS (2 images dans 2 HDU)
    fits.HDUList([fits.PrimaryHDU(), fits.ImageHDU(cube2[0]), fits.ImageHDU(cube2[1])]).writeto(
        f"{e}/edge_mef.fits", overwrite=True)
    print(f"OK -> {os.path.abspath(args.out)}  (pdiam={p.pdiam:.1f}px, nphi={p.r.size})")


if __name__ == "__main__":
    main()
