/** @type {import('tailwindcss').Config} */
// Only class names written out in full in these files end up in the build, so
// don't assemble them from pieces (e.g. `bg-${color}-100`).
// Brand colours come from public/brand-overrides.css, not from here.
module.exports = {
  content: ['./src/**/*.{js,jsx}', './public/index.html'],
  theme: { extend: {} },
  plugins: [],
};
