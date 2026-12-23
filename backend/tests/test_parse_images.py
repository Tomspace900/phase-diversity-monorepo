#!/usr/bin/env python3
"""
Checks of POST /api/parse-images (one file is enough) and of the 2 images needed to compute.

Run from the repository root:  python backend/tests/test_parse_images.py
"""
import asyncio
import io
import sys
from pathlib import Path

import numpy as np
from astropy.io import fits
from fastapi import HTTPException, UploadFile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from phase_diversity_app import compute  # noqa: E402
from phase_diversity_app.main import parse_images  # noqa: E402

IMAGE = np.arange(20 * 24, dtype=np.uint16).reshape(20, 24)


def fits_bytes(*images):
    buffer = io.BytesIO()
    hdus = [fits.PrimaryHDU(images[0]), *(fits.ImageHDU(image) for image in images[1:])]
    fits.HDUList(hdus).writeto(buffer)
    return buffer.getvalue()


def npy_bytes(array):
    buffer = io.BytesIO()
    np.save(buffer, array)
    return buffer.getvalue()


def parse(**files):
    """``a_fits=content`` is sent as the file a.fits"""
    uploads = [
        UploadFile(io.BytesIO(content), filename=name.replace("_", "."))
        for name, content in files.items()
    ]
    return asyncio.run(parse_images(uploads))


def refusal(**files):
    try:
        parse(**files)
    except HTTPException as e:
        assert e.status_code == 400
        return e.detail
    raise AssertionError("not refused")


def test_file_with_a_single_image():
    answer = parse(one_fits=fits_bytes(IMAGE))
    assert np.array_equal(answer["images"], [IMAGE])
    assert answer["stats"]["shape"] == [1, 20, 24]
    assert [i["source_hdu_index"] for i in answer["image_info"]] == [0]
    floats = parse(one_fits=fits_bytes(IMAGE.astype(np.float32)))
    assert floats["stats"]["original_dtype"] == "float32"


def test_npy_has_no_hdu():
    answer = parse(one_npy=npy_bytes(IMAGE), cube_npy=npy_bytes(np.stack([IMAGE, IMAGE])))
    assert [(i["source_file"], i["source_hdu_index"]) for i in answer["image_info"]] == [
        ("one.npy", None),
        ("cube.npy", None),
        ("cube.npy", None),
    ]
    bad = IMAGE.astype(float)
    bad[3, 4] = np.nan
    detail = refusal(bad_npy=npy_bytes(bad))
    assert "bad.npy: 1 pixel(s)" in detail and "HDU" not in detail
    assert "bad.fits [HDU 0]: 1 pixel(s)" in refusal(bad_fits=fits_bytes(bad))


def test_cube_of_a_single_image():
    answer = parse(cube_fits=fits_bytes(IMAGE[None]), one_fits=fits_bytes(IMAGE))
    assert answer["stats"]["shape"] == [2, 20, 24]
    assert [i["in_cube"] for i in answer["image_info"]] == [True, False]


def test_refusals_name_the_file():
    assert refusal(notes_txt=b"text").startswith("notes.txt: no image found")
    # Never left out in silence, even next to a good file
    detail = refusal(corrupt_fits=b"not a FITS file", one_fits=fits_bytes(IMAGE))
    assert detail.startswith("corrupt.fits could not be read")


def test_reads_every_image():
    answer = parse(cube_npy=npy_bytes(np.stack([IMAGE] * 13)), one_fits=fits_bytes(IMAGE))
    assert answer["stats"]["shape"] == [14, 20, 24]
    assert len(answer["image_info"]) == 14


def test_computing_needs_2_images():
    payload = {"images": np.ones((1, 20, 24)), "config": {"defoc_z": [0.0]}}
    try:
        compute.prepare(payload)
    except compute.ComputeError as e:
        assert e.status == 400 and "At least 2 images are required" in e.detail
    else:
        raise AssertionError("1 image accepted")


def test_no_maximum_number_of_images():
    compute.validate_geometry(np.ones((14, 20, 24)), {"defoc_z": [0.0] * 14})


if __name__ == "__main__":
    for name, test in list(globals().items()):
        if name.startswith("test_"):
            test()
            print(f"OK {name}")
