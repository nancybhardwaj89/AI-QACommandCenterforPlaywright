import {test as base, expect} from '@playwright/test';
import { ProductsPage } from '../pages/ProductsPage';
import { LoginPage } from '../pages/LoginPage';



type MyFixtures = {
    productsPage: ProductsPage;
};

export const test = base.extend<MyFixtures>({
    productsPage: async ({ page, baseURL }, use, testInfo) => {
        
        const loginPage = new LoginPage(page);
        await loginPage.goTologin(baseURL);

        const username = testInfo.project.metadata.appUsername;
        const password = testInfo.project.metadata.appPassword;

        const productsPage = await loginPage.doLogin(username, password);
        await page.waitForTimeout(3000);
        expect(await productsPage.isUserLoggedIn()).toBeTruthy();  
        await use(productsPage);
    }
        
  });



export { expect };
