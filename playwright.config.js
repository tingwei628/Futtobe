import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir:'tests', testMatch:'*.spec.js', workers:1,
  use:{channel:process.env.USE_CHROME?'chrome':undefined,baseURL:'http://127.0.0.1:'+(process.env.TEST_PORT||4199),launchOptions:{args:['--enable-unsafe-swiftshader']}},
  globalSetup:'./tests/serve.js'
})
