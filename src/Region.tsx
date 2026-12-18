import messages from '../desktop/access.json'

// IANA zone.tab entries assigned to RU, plus the legacy IANA names. A
// language, numeric UTC offset, or neighboring country's zone is insufficient.
const zones = new Set([
  'Europe/Kaliningrad',
  'Europe/Moscow',
  'Europe/Kirov',
  'Europe/Volgograd',
  'Europe/Astrakhan',
  'Europe/Saratov',
  'Europe/Ulyanovsk',
  'Europe/Samara',
  'Asia/Yekaterinburg',
  'Asia/Omsk',
  'Asia/Novosibirsk',
  'Asia/Barnaul',
  'Asia/Tomsk',
  'Asia/Novokuznetsk',
  'Asia/Krasnoyarsk',
  'Asia/Irkutsk',
  'Asia/Chita',
  'Asia/Yakutsk',
  'Asia/Khandyga',
  'Asia/Vladivostok',
  'Asia/Ust-Nera',
  'Asia/Magadan',
  'Asia/Sakhalin',
  'Asia/Srednekolymsk',
  'Asia/Kamchatka',
  'Asia/Anadyr',
  'W-SU',
])
export function restrictedZone() {
  return zones.has(Intl.DateTimeFormat().resolvedOptions().timeZone)
}

export function Attribution() {
  return (
    <a
      style={{ color: 'var(--accent, #588df0)' }}
      href="https://db-ip.com"
      rel="noreferrer"
      target="_blank"
    >
      IP Geolocation by DB-IP
    </a>
  )
}

export function Unavailable() {
  const lang = navigator.language.slice(0, 2).toLowerCase() as keyof typeof messages
  return (
    <main style={{ maxWidth: 480, margin: '14vh auto', padding: 32, fontSize: 16, lineHeight: 1.6 }}>
      <p>{messages[lang] || messages.en}</p>
      <small>
        <Attribution />
      </small>
    </main>
  )
}
