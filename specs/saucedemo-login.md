# Test Plan: SauceDemo Login

**Target:** https://www.saucedemo.com
**Seed:** tests/seed.spec.ts
**Date:** 2026-07-27

## Overview
This plan covers the SauceDemo login experience for both successful and failed authentication paths. It focuses on the core user flows requested for standard, locked-out, empty-field, and invalid-credential submissions.

## Preconditions
- The SauceDemo application is reachable at the target URL.
- The browser starts on the login page with no authenticated session.
- The default password for all test users is secret_sauce.
- The page is loaded with the standard login form visible.

## Scenarios

### Scenario 1.1 — Standard user logs in successfully
- **Priority:** P0
- **Tags:** @smoke @regression
- **Preconditions:** The user is on the login page and has not yet authenticated.
- **Steps:**
  1. Enter standard_user in the username field — expected: the value is accepted in the form.
  2. Enter secret_sauce in the password field — expected: the value is accepted in the form.
  3. Click the Login button — expected: the user is redirected to the inventory page.
- **Assertions:**
  - The URL changes to /inventory.html.
  - The Products header is visible on the inventory page.
  - The inventory catalog is displayed so the user is clearly authenticated.
- **Edge cases considered:**
  - Session persistence from a previous successful login.
  - Browser navigation back to the login page after authentication.

### Scenario 1.2 — Locked-out user shows the locked error message
- **Priority:** P0
- **Tags:** @regression
- **Preconditions:** The user is on the login page and no session is active.
- **Steps:**
  1. Enter locked_out_user in the username field — expected: the value is accepted in the form.
  2. Enter secret_sauce in the password field — expected: the value is accepted in the form.
  3. Click the Login button — expected: the login attempt is rejected and the error message remains visible.
- **Assertions:**
  - The error heading Epic sadface: Sorry, this user has been locked out. is visible.
  - The user remains on the login page and is not redirected to inventory.
- **Edge cases considered:**
  - Repeated attempts with the same locked-out credentials.
  - Whether the form clears or retains the entered values after the error.

### Scenario 1.3 — Empty username submission shows a validation error
- **Priority:** P0
- **Tags:** @regression
- **Preconditions:** The user is on the login page and no session is active.
- **Steps:**
  1. Leave the username field empty — expected: the field remains blank.
  2. Enter secret_sauce in the password field — expected: the password value is accepted in the form.
  3. Click the Login button — expected: the form shows a validation error.
- **Assertions:**
  - The error heading Epic sadface: Username is required is visible.
  - The user remains on the login page.
- **Edge cases considered:**
  - Submitting with whitespace-only usernames.
  - Submitting after a previous failed attempt.

### Scenario 1.4 — Empty password submission shows a validation error
- **Priority:** P0
- **Tags:** @regression
- **Preconditions:** The user is on the login page and no session is active.
- **Steps:**
  1. Enter standard_user in the username field — expected: the username value is accepted in the form.
  2. Leave the password field empty — expected: the field remains blank.
  3. Click the Login button — expected: the form shows a validation error.
- **Assertions:**
  - The error heading Epic sadface: Password is required is visible.
  - The user remains on the login page.
- **Edge cases considered:**
  - Submitting with whitespace-only password input.
  - Switching focus between fields before submission.

### Scenario 1.5 — Invalid credentials show the authentication error
- **Priority:** P0
- **Tags:** @regression
- **Preconditions:** The user is on the login page and no session is active.
- **Steps:**
  1. Enter standard_user in the username field — expected: the username value is accepted in the form.
  2. Enter a wrong password such as wrong_password in the password field — expected: the value is accepted in the form.
  3. Click the Login button — expected: the login attempt is rejected and an error message is shown.
- **Assertions:**
  - The error heading Epic sadface: Username and password do not match any user in this service is visible.
  - The user remains on the login page and is not redirected to inventory.
- **Edge cases considered:**
  - Typing a password that is close to the correct one.
  - Reusing the same invalid credentials after a prior failed attempt.

## Not covered (and why)
- Password reset or recovery flows are not covered because the request is limited to login behavior.
- Other user types such as problem_user and visual_user are not included because the requested scenarios focus on the standard login and error cases.
