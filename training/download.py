"""Collect a small contiguous training/validation slice of each public bitmap file."""
import json
import subprocess
import pathlib
import concurrent.futures
import urllib.parse

here = pathlib.Path(__file__).resolve().parent
data = pathlib.Path('samples')
data.mkdir(exist_ok=True)
def get(label):
    if not label:
        return
    filename = data / (label + '.npy')
    if filename.exists() and filename.stat().st_size >= 1800*784 + 80:
        return
    url = "https://storage.googleapis.com/quickdraw_dataset/full/numpy_bitmap/" + urllib.parse.quote(label) + ".npy"
    p = subprocess.run(['curl', '-fsSL', '--retry', '2', '--max-time', '90', '--range', '0-1411327', '--max-filesize', '1411400', url, '-o', filename])
    print(label, p.returncode, flush=True)

with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
    list(pool.map(get, json.loads((here/'labels.json').read_text()).values()))
