import { LoginPage } from '../pages/LoginPage';
import { test, expect } from '@playwright/test';
import { ProductsPage } from '../pages/ProductsPage';
import { YourCartPage } from '../pages/YourCartPage';
//import { YourInformationPage } from '../pages/YourInformationPage';
//import { OverviewPage } from '../pages/OverviewPage';


test('Verify Overview Page Title', { tag: ['@smoke', '@regression', '@checkout'] }, async ({ page, baseURL }) => {
    let loginPage = new LoginPage(page);
    await loginPage.goTologin(baseURL);
    await loginPage.doLogin('standard_user', 'secret_sauce');
    let productsPage = new ProductsPage(page);
    await productsPage.addProductToCart();
    await productsPage.clickOnCartIcon();
    let yourCartPage = new YourCartPage(page);
    let yourInformationPage = await yourCartPage.clickOnCheckoutButton();
    await yourInformationPage.enterFirstName('John');
    await yourInformationPage.enterLastName('Doe');
    await yourInformationPage.enterPostalCode('12345');
    let overviewPage = await yourInformationPage.clickContinueButton();
    let pageTitle = await overviewPage.getPageTitle();
    expect(pageTitle).toBe('Checkout: Overview');
});


test('Verfiy clikcking on Finsh button on Overview Page', { tag: ['@smoke', '@sanity', '@regression', '@checkout', '@payment'] }, async ({ page, baseURL }) => {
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
    let overviewPage = await yourInformationPage.clickContinueButton();
    await overviewPage.clickFinishButton();
    expect(page.url()).toContain('checkout-complete.html');

});
