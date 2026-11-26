const appBase = (process.env.NUXT_APP_BASE_URL || '/').replace(/\/?$/, '/')

export default defineNuxtConfig({
  compatibilityDate: '2026-09-08',
  devtools: { enabled: false },
  css: ['~/assets/css/main.css'],
  app: {
    baseURL: process.env.NUXT_APP_BASE_URL || '/',
    head: {
      title: 'XAU Impact',
      htmlAttrs: { lang: 'en' },
      meta: [
        { charset: 'utf-8' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        {
          name: 'description',
          content:
            'XAUUSD path score from rates, inflation, labor, growth and unscheduled events. Predicted pressure from released actual vs forecast — not the next print.'
        }
      ],
      link: [
        { rel: 'icon', type: 'image/svg+xml', href: `${appBase}favicon.svg` },
        { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
        { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' },
        {
          rel: 'stylesheet',
          href: 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,500&family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;500;600&display=swap'
        }
      ]
    }
  },
  runtimeConfig: {
    calendarUrl: 'https://biquote.io/api/calendar'
  },
  routeRules: {
    '/api/**': {
      headers: { 'Cache-Control': 'no-store' }
    }
  },
  nitro: {
    preset: process.env.NUXT_APP_BASE_URL ? 'github-pages' : undefined,
    prerender: {
      crawlLinks: true,
      routes: ['/', '/live', '/daily']
    },
    vercel: {
      functions: {
        maxDuration: 60
      }
    }
  }
})
