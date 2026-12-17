/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./index.html",
    "./app.js",
    "./vocab-trainer.js",
    "./ad-service.js",
    "./growth-service.js",
    "./exam-profiles.js"
  ],
  darkMode: "class",
  theme: {
    extend: {
      screens: {
        xs: "400px"
      },
      colors: {
        brand: {
          50: "#eef2ff",
          100: "#e0e7ff",
          500: "#6366f1",
          600: "#4f46e5",
          700: "#4338ca"
        },
        gray: {
          150: "#f1f5f9",
          750: "#1e293b",
          850: "#0f172a"
        },
        slate: {
          850: "#0f172a"
        }
      },
      boxShadow: {
        xs: "0 1px 2px 0 rgb(0 0 0 / 0.05)",
        "2xs": "0 1px 1px 0 rgb(0 0 0 / 0.04)"
      },
      backdropBlur: {
        xs: "2px"
      },
      scale: {
        98: "0.98"
      }
    }
  },
  plugins: []
};
