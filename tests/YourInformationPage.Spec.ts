import { LoginPage } from '../pages/LoginPage';
import { test, expect } from '@playwright/test';
import { ProductsPage } from '../pages/ProductsPage';

test('Verify Your Information Page Title', { tag: ['@regression', '@checkout'] }, async ({ page, baseURL }) => {

    let loginPage = new LoginPage(page);
    await loginPage.goTologin(baseURL);
    await loginPage.doLogin('standard_user', 'secret_sauce');
    let productsPage = new ProductsPage(page);
    await productsPage.addProductToCart();
    let yourCartPage = await productsPage.clickOnCartIcon();
    let yourInformationPage = await yourCartPage.clickOnCheckoutButton();
    let pageTitle = await yourInformationPage.getPageTitle();
    expect(pageTitle).toBe('Checkout: Your Information');
});

test('Verify entering user information on Your Information Page', { tag: ['@sanity', '@regression', '@checkout'] }, async ({ page, baseURL }) => {
    let loginPage = new LoginPage(page);
    await loginPage.goTologin(baseURL);
    await loginPage.doLogin('standard_user', 'secret_sauce');
    let productsPage = new ProductsPage(page);
    await productsPage.addProductToCart();
    let yourCartPage = await productsPage.clickOnCartIcon();
    let yourInformationPage = await yourCartPage.clickOnCheckoutButton();
    await yourInformationPage.enterFirstName('John');
    await yourInformationPage.enterLastName('Doe');
    await yourInformationPage.enterPostalCode('12345');
    await yourInformationPage.clickContinueButton();
    expect(page.url()).toContain('checkout-step-two.html');
}); 