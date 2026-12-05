// Demo settings. Loaded before the app.
window.VARDITH_CONFIG = {
  // Booking page for "Book a call". Empty means the button opens an email to CONTACT_EMAIL instead.
  BOOKING_URL: "",
  CONTACT_EMAIL: "sameerjanu165@gmail.com",
};

// Live answers for questions outside the prepared bank: the same-origin Cloudflare Pages Function at /api/ask.
// Live mode is on only where that function exists (*.pages.dev, demo.vardith.com) or when ?live=1 is set,
// so other hosts (GitHub Pages, local preview) never call /api. Set to "" to switch live mode off everywhere.
window.VARDITH_LIVE_URL = '/api';
