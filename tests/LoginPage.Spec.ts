import {LoginPage} from '../pages/LoginPage';
//import { test, expect } from '@playwright/test';
import { test, expect } from '../fixtures/baseFixtures';

/**
 * Positive test scenario for login functionality
 * Login with valid credentials and verify the page title after login.
 */
test('Login with valid credentials', { tag: ['@smoke', '@sanity', '@regression', '@login'] }, async ({ productsPage }) => {
    //AAA - Arrange, Act, Assert
    await expect(await productsPage.page).toHaveTitle('Swag Labs');

    // let  loginPage = new LoginPage(page);
    // await loginPage.goTologin();
    // const acutaltitle = await loginPage.doLogin('standard_user', 'secret_sauce');
    // expect(acutaltitle).toBe('Swag Labs');
});

/**
 * Negative test scenarios for login functionality
 * Login with empty username → triggers "Username is required" error.
 */
test('Login with empty username', { tag: ['@regression', '@login'] }, async ({ page, baseURL }) => {
    let  loginPage = new LoginPage(page);
    await loginPage.goTologin(baseURL);
    const usernameErrorMsg = await loginPage.getInvalidUsernameMsg('', 'secret_sauce');
    expect(usernameErrorMsg).toBe('Epic sadface: Username is required');
});

/**
 * * Negative test scenarios for login functionality
 * Login with empty password → triggers "Password is required" error.
 */
test('Login with empty password', { tag: ['@regression', '@login'] }, async ({ page, baseURL }) => {
    let  loginPage = new LoginPage(page);
    await loginPage.goTologin(baseURL);
    const passwordErrorMsg = await loginPage.getInvalidPasswordMsg('standard_user', '');
    expect(passwordErrorMsg).toBe('Epic sadface: Password is required');
});     

/**
 * Negative test scenarios for login functionality
 * Login with wrong credentials → triggers "Username and password do not match any user in this service" error.
 */
test('Login with invalid credentials', { tag: ['@sanity', '@regression', '@login'] }, async ({ page, baseURL }) => {
    let  loginPage = new LoginPage(page);
    await loginPage.goTologin(baseURL);
    const invalidCredErrorMsg = await loginPage.getInvalidCredentialsMsg('invalid_user', 'invalid_password');
    expect(invalidCredErrorMsg).toBe('Epic sadface: Username and password do not match any user in this service');
}   );

