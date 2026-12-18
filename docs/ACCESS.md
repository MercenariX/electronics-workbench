# Regional availability

The distributor restricts use from Russian IP addresses and Russian regions. These checks operate at startup or upon each server request. They do not inspect a user's identity, citizenship, language, keyboard or circuit contents. There is no online IP lookup, telemetry, account, geolocation permission or remote revocation service. Files on disk remain untouched.

## What each edition can check

* The bundled HTTP server checks the immediate socket peer before serving the editor, downloads, examples or reports. A match returns HTTP 403. When deployed behind a trusted reverse proxy, start with `node scripts/serve.mjs --proxy`. In this mode the server additionally checks the addresses in X-Forwarded-For and X-Real-IP, and denies the request if any match. Provision the ingress to replace untrusted forwarding headers and forward the actual public client IP. The server cannot identify a public origin hidden by the ingress. The default bind is 127.0.0.1 on port 3000. HOST and PORT select another binding.
* The Electron launcher checks the operating system country code reported by Electron and addresses on non-loopback network adapters. On a match it displays an explanation and exits before opening any workbench window. This catches directly assigned public addresses including IPv6. A local private address behind NAT cannot establish the router's public address.
* The HTML renderer, including the renderer inside Electron, checks the system time zone against IANA zone.tab entries assigned to RU. This is a regional setting, not a measurement of physical location. Europe/Kyiv, Europe/Simferopol and Europe/Minsk are distinct. A shared UTC offset or Russian browser language alone is insufficient. A standalone HTML file cannot discover the public IP reliably offline.

Network changes during an offline session, inaccurate or changed regional settings, VPNs, geolocation errors, shared networks, stale address allocations and modified copies can produce false positives or negatives. Client-side controls are best effort. They cannot guarantee exclusion from an offline program distributed with source code. Updating the protected server does not retroactively change old copies. A private preview service may hide the public client address. Test a production gateway on its own infrastructure.

## IP data and updates

[IP Geolocation by DB-IP](https://db-ip.com). [DB-IP Country Lite](https://db-ip.com/db/download/ip-to-country-lite), December 2026, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). This application selects only RU records, merges adjacent ranges and converts the inclusive endpoints to fixed-width hexadecimal. No endorsement is implied. Country Lite has reduced accuracy and coverage.

To reproduce the included index, download [the pinned CSV](https://download.db-ip.com/free/dbip-country-lite-2026-12.csv.gz) to `.cache/country.csv.gz` and run `python3 scripts/country.py .cache/country.csv.gz`. The script verifies the publisher's SHA-1 for the uncompressed CSV. The release includes the derived index so building and launching the application require no database download. For each data refresh, verify the publisher's version and checksums, update the script and acknowledgments, rebuild the index, inspect the changed endpoints and repeat the access tests. No background update service runs.
