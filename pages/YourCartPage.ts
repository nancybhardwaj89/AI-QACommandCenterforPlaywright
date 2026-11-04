import { Page, Locator } from "@playwright/test";
import { ElementUtil } from "../utils/elementUtil";
import { YourInformationPage } from "../pages/YourInformationPage";

export class YourCartPage {

    //1. Page Objects/Locators
    private readonly page: Page;
    private readonly eleUtil: ElementUtil
    private readonly cartpageTitle: Locator;
    private readonly checkoutButton: Locator;

    //2. Page Class Constructor
    constructor(page: Page) {
        this.page = page;
        this.eleUtil = new ElementUtil(page);
        this.cartpageTitle = page.getByText('Your Cart', { exact: true });
        this.checkoutButton = page.getByRole('button', { name: 'Checkout' });
    }

    async getCartPageTitle(): Promise<string | null> {
        const title = await this.eleUtil.getText(this.cartpageTitle);
        console.log(`Cart Page title: ${title}`);
        return title;
    }

    async clickOnCheckoutButton(): Promise<YourInformationPage> {
        await this.eleUtil.click(this.checkoutButton);
        console.log(`Clicked on the Checkout button`);
        return new YourInformationPage(this.page);
    }



}

