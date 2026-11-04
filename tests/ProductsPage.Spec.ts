import {LoginPage} from '../pages/LoginPage';
import { test, expect } from '@playwright/test';
import { ProductsPage } from '../pages/ProductsPage';

test('Verify Products Page Title', { tag: ['@smoke', '@sanity', '@regression', '@products'] }, async ({ page, baseURL }) => {
    let  loginPage = new LoginPage(page);
    await loginPage.goTologin(baseURL);
    await loginPage.doLogin('standard_user', 'secret_sauce');
    let productsPage = new ProductsPage(page);
    let pageTitle = await productsPage.getPageTitle();
    expect(pageTitle).toBe('Products');
});

test('Verify Product Page Items Count', { tag: ['@regression', '@products'] }, async ({ page, baseURL }) => {
    let  loginPage = new LoginPage(page);
    await loginPage.goTologin(baseURL);      
    await loginPage.doLogin('standard_user', 'secret_sauce');
    let productsPage = new ProductsPage(page);
    let itemsCount = await productsPage.getProductItemsCount();
    expect(itemsCount).toBe(6);
}); 

test ('Verfiy Product Added to the cart', { tag: ['@smoke', '@sanity', '@regression', '@products', '@cart'] }, async ({ page, baseURL }) => {
    let  loginPage = new LoginPage(page);
    await loginPage.goTologin(baseURL);        
    await loginPage.doLogin('standard_user', 'secret_sauce');         
    let productsPage = new ProductsPage(page);
    await productsPage.addProductToCart();
    await productsPage.clickOnCartIcon();
    expect(page.url()).toContain('cart.html');
    //Add assertion to verify the product is added to the cart successfully.
});
