import { Page, Locator } from "@playwright/test";
import { ElementUtil } from "../utils/elementUtil";
import { OverviewPage } from "../pages/OverviewPage";

export class YourInformationPage {

    //1. Page Objects/Locators
    private readonly page: Page;
    private readonly eleUtil: ElementUtil;
    private readonly pageTitle: Locator;
    private readonly firstNameInput: Locator;
    private readonly lastNameInput: Locator;
    private readonly postalCodeInput: Locator;
    private readonly continueButton: Locator;

    //2. Page Class Constructor
    constructor(page: Page) {
        this.page = page;
        this.eleUtil = new ElementUtil(page);
        this.pageTitle = page.getByText('Checkout: Your Information', { exact: true });
        this.firstNameInput = page.locator('#first-name');
        this.lastNameInput = page.locator('#last-name');
        this.postalCodeInput = page.locator('#postal-code');
        this.continueButton = page.getByRole('button', { name: 'Continue' });
    }

    //3. Page Actions/Methods
    //** Get the title of the Your Information page */
    async getPageTitle(): Promise<string | null> {
        const title = await this.eleUtil.getText(this.pageTitle);
        console.log(`Your Information Page title: ${title}`);
        return title;



    }

    async enterFirstName(firstName: string): Promise<void> {
        await this.eleUtil.type(this.firstNameInput, firstName);
        console.log(`Entered first name: ${firstName}`);
    }


    async enterLastName(lastName: string): Promise<void> {
        await this.eleUtil.type(this.lastNameInput, lastName);
        console.log(`Entered last name: ${lastName}`);
    }

    async enterPostalCode(postalCode: string): Promise<void> {
        await this.eleUtil.type(this.postalCodeInput, postalCode);
        console.log(`Entered postal code: ${postalCode}`);
    }

    async clickContinueButton(): Promise<OverviewPage> {
        await this.eleUtil.click(this.continueButton);
        console.log('Clicked Continue button');
        return new OverviewPage(this.page);
    }

}
