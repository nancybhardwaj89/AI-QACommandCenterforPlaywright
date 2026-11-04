import { Page, Locator } from "@playwright/test";
import { ElementUtil } from "../utils/elementUtil";
//import { YourInformationPage } from "../pages/YourInformationPage";

export class OverviewPage {


//1. Page Objects/Locators
    private readonly page: Page;
    private readonly eleUtil: ElementUtil;
    private readonly pageTitle: Locator;
    private readonly finishButton: Locator;



//2. Page Class Constructor
    constructor(page: Page) {
        this.page = page;
        this.eleUtil = new ElementUtil(page);
        this.pageTitle = page.getByText('Checkout: Overview', { exact: true });
        this.finishButton = page.getByRole('button', { name: 'Finish' });
     }

     //3. Page Actions/Methods
        async getPageTitle(): Promise<string | null> {

        const title = await this.eleUtil.getText(this.pageTitle);
        console.log(`Overview Page title: ${title}`);
        return title;
    }   

    async clickFinishButton(): Promise<void> {
        await this.eleUtil.click(this.finishButton);
        console.log('Clicked Finish button');
    }
    




}
