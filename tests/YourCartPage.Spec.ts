import {LoginPage} from '../pages/LoginPage';
import { test, expect } from '@playwright/test';
import { ProductsPage } from '../pages/ProductsPage';
//import { YourCartPage } from '../pages/YourCartPage';

test('Verify Your Cart Page Title', { tag: ['@regression', '@cart'] }, async ({ page, baseURL }) => {
    let  loginPage = new LoginPage(page);
    await loginPage.goTologin(baseURL);
    await loginPage.doLogin('standard_user', 'secret_sauce');
    let productsPage = new ProductsPage(page);
    await productsPage.addProductToCart();  
    let yourCartPage = await productsPage.clickOnCartIcon();
    let cartPageTitle = await yourCartPage.getCartPageTitle();
    expect(cartPageTitle).toBe('Your Cart');
});

test('Verify Checkout Button on Your Cart Page and Click on it', { tag: ['@sanity', '@regression', '@cart', '@checkout'] }, async ({ page, baseURL }) => {
    let  loginPage = new LoginPage(page);
    await loginPage.goTologin(baseURL);
    await loginPage.doLogin('standard_user', 'secret_sauce');
    let productsPage = new ProductsPage(page);
    await productsPage.addProductToCart();  
    let yourCartPage = await productsPage.clickOnCartIcon();
    await yourCartPage.clickOnCheckoutButton();
    expect(page.url()).toContain('checkout-step-one.html');     
});