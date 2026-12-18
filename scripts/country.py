"""Generate an offline, RU-only interval index from the published DB-IP CSV.
Usage: python3 scripts/country.py .cache/country.csv.gz
For another monthly version, update the date, published checksum and attribution.
"""
import csv
import gzip
import hashlib
import ipaddress
import json
import sys
from pathlib import Path

release = '2026-12'
expected = '54e57bdfda449e0be2dc91c3331e1a6aa6f5d7ac'
with gzip.open(sys.argv[1], 'rb') as f:
    data = f.read()
if hashlib.sha1(data).hexdigest() != expected:
    sys.exit("Uncompressed file does not match the published DB-IP digest.")
result = {'release': release, 'v4': [], 'v6': []}
for a, b, country in csv.reader(data.decode('ascii').splitlines()):
    if country != 'RU':
        continue
    lo, hi = ipaddress.ip_address(a), ipaddress.ip_address(b)
    assert lo.version == hi.version and lo <= hi
    ranges = result['v' + str(lo.version)]
    assert not ranges or ranges[-1][1] < lo.packed.hex()
    if ranges and int(ranges[-1][1], 16) + 1 == int(lo):
        ranges[-1][1] = hi.packed.hex()
    else:
        ranges.append([lo.packed.hex(), hi.packed.hex()])
assert result['v4'] and result['v6']
Path('desktop/ru-ranges.json').write_text(json.dumps(result, separators=(',', ':')) + '\n')
print(len(result['v4']), 'IPv4 ranges and', len(result['v6']), 'IPv6 ranges')
