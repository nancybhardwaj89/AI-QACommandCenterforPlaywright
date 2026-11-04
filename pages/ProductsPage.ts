
import { Page, Locator } from "@playwright/test";
import { ElementUtil } from "../utils/elementUtil";
import { YourCartPage } from "./YourCartPage";



export class ProductsPage {

    //1. Page Objects/Locators
    readonly page: Page;
    private readonly eleUtil: ElementUtil
    private readonly pageTitle: Locator;
    private readonly productItemsCount: Locator;
    private readonly addToCartButton: Locator;
    private readonly cartIcon: Locator;

    //2. Page Class Constructor
    constructor(page: Page) {
        this.page = page;
        this.eleUtil = new ElementUtil(page);
        this.pageTitle = page.getByText('Products', { exact: true });
        this.productItemsCount = page.locator(`//div[@class='inventory_item']`);
        this.addToCartButton = page.getByRole('button', { name: 'Add to cart' });
        this.cartIcon = page.locator('.shopping_cart_link');


    }

    //3. Page Actions/Methods

    async isUserLoggedIn(): Promise<boolean> {
            return await this.eleUtil.isVisible(this.pageTitle);

    }

    async getPageTitle(): Promise<string | null> {
        const title = await this.eleUtil.getText(this.pageTitle);
        console.log(`Page title after login: ${title}`);
        return title;
    }

    async getProductItemsCount(): Promise<number> {
        const count = await this.productItemsCount.count();
        console.log(`Number of product items displayed: ${count}`);
        return count;
    }

    async addProductToCart(): Promise<void> {
        await this.eleUtil.click(this.addToCartButton);
        console.log(`Added product to cart`);
    }

    async clickOnCartIcon(): Promise<YourCartPage> {
        await this.eleUtil.click(this.cartIcon);
        console.log(`Clicked on the cart icon`);
        return new YourCartPage(this.page);
    }


}

