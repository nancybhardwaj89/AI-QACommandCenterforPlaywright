import { defineConfig, devices } from '@playwright/test';

/** Narrow aliases for the Command Center's env-driven overrides below. */
type TraceMode = 'off' | 'on' | 'retain-on-failure' | 'on-first-retry' | 'on-all-retries' | 'retain-on-first-failure';
type VideoMode = 'off' | 'on' | 'retain-on-failure' | 'on-first-retry';
type ScreenshotMode = 'off' | 'on' | 'only-on-failure' | 'on-first-failure';

/**
 * Read environment variables from file.
 * https://github.com/motdotla/dotenv
 */
// import dotenv from 'dotenv';
// import path from 'path';
// dotenv.config({ path: path.resolve(__dirname, '.env') });

/**
 * See https://playwright.dev/docs/test-configuration.
 */
export default defineConfig({
  testDir: './tests',
  /* Run tests in files in parallel */
  fullyParallel: true,
  /* Fail the build on CI if you accidentally left test.only in the source code. */
  forbidOnly: !!process.env.CI,
  /* Retry on CI only */
  retries: process.env.CI ? 2 : 0,
  /* Opt out of parallel tests on CI. */
  workers: process.env.CI ? 1 : undefined,
  /* Reporter to use. See https://playwright.dev/docs/test-reporters */
  reporter:[
    [ 'html'],
    ['allure-playwright']
  ],
  /* Shared settings for all the projects below. See https://playwright.dev/docs/api/class-testoptions. */
  use: {
    /* Base URL to use in actions like `await page.goto('')`. */
    // baseURL: 'http://localhost:3000',

    /*
     * AI QA Command Center integration.
     *
     * Every value below falls back to the project's original setting, so with no
     * CC_* environment variable present this config behaves exactly as before.
     * The Command Center sets these per run when the user picks an environment or
     * toggles an execution option. Nothing else about this file changed.
     */
    trace: (process.env.CC_TRACE as TraceMode) ?? 'on-first-retry',
    video: (process.env.CC_VIDEO as VideoMode) ?? 'off',
    headless: process.env.CC_HEADLESS ? process.env.CC_HEADLESS === 'true' : false,
    screenshot: (process.env.CC_SCREENSHOT as ScreenshotMode) ?? 'on-first-failure',
    baseURL: process.env.CC_BASE_URL ?? 'https://www.saucedemo.com/'

  },

  metadata: {

    app: 'SauceDemo', 
    appUsername: process.env.CC_APP_USERNAME ?? 'standard_user',
    appPassword: process.env.CC_APP_PASSWORD ?? 'secret_sauce',
    testType: 'E2E',
    environment: process.env.CC_ENV ?? 'QA',
  },

  /* Configure projects for major browsers */
  projects: [
    // {
    //   name: 'chromium',
    //   use: { ...devices['Desktop Chrome'] },
    // },

    // {
    //   name: 'firefox',
    //   use: { ...devices['Desktop Firefox'] },
    // },

    // {
    //   name: 'webkit',
    //   use: { ...devices['Desktop Safari'] },
    // },

    /* Test against mobile viewports. */
    // {
    //   name: 'Mobile Chrome',
    //   use: { ...devices['Pixel 5'] },
    // },
    // {
    //   name: 'Mobile Safari',
    //   use: { ...devices['iPhone 12'] },
    // },

    /* Test against branded browsers. */
    // {
    //   name: 'Microsoft Edge',
    //   use: { ...devices['Desktop Edge'], channel: 'msedge' },
    // },
    {
      name: 'Google Chrome',
      use: 
      {
        channel: 'chrome',
        viewport: null,
        launchOptions: {
          args: ['--start-maximized'],
          ignoreDefaultArgs: ['--window-size=1280,720']
        }
      }

      
    },
  ],

});
