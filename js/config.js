/* ─────────────────────────────────────────────────────────────
   MCC Forms — kiosk settings
   Who receives each form is NOT set here. It lives in the backend
   (backend/Code.gs → ROUTING) so nobody can change it from the iPad.
   ───────────────────────────────────────────────────────────── */
window.MCC_CONFIG = {
  orgName: 'Muslim Community Center',
  orgShort: 'MCC',
  address: '4380 N. Elston Ave • Chicago, Illinois 60641',
  phone: '(773) 725-9047',

  // Paste the Google Apps Script web-app URL here (ends in /exec).
  // While this is empty the app runs in DEMO MODE: it builds the PDF
  // and shows it, but emails nothing.
  submitUrl: '',

  // Must match KIOSK_KEY in backend/Code.gs.
  kioskKey: 'change-me',

  // Hijri date on the home screen, as announced by the Central Hilal Committee
  // of North America. The app reads today's date from their public feed; the
  // table below is only a backup for when the iPad can't reach it.
  hijriLiveUrl: 'https://hilalcommittee.org/api/home/live',
  hijriMonthStarts: [
    { start: '2026-06-16', month: 'Muharram', year: 1448 },
    { start: '2026-07-16', month: 'Safar', year: 1448 },
    { start: '2026-08-14', month: 'Rabi al-Awwal', year: 1448 },
    { start: '2026-09-13', month: 'Rabi al-Thani', year: 1448 },
    { start: '2026-10-12', month: 'Jumada al-Ula', year: 1448 },
    { start: '2026-11-11', month: 'Jumada al-Akhirah', year: 1448 },
    { start: '2026-12-11', month: 'Rajab', year: 1448 }
  ],

  // Privacy on a shared iPad: wipe an abandoned form after this long.
  idleSeconds: 240,
  // Seconds the "You're all set" screen stays up before returning home.
  doneSeconds: 45
};
