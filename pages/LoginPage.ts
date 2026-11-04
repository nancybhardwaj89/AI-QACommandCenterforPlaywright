import { Page } from "@playwright/test";
import { ElementUtil } from "../utils/elementUtil";
import { Locator } from '@playwright/test';
import { ProductsPage } from "../pages/ProductsPage";



export class LoginPage {
    //Page Locators/objects
    private readonly page: Page;
    private readonly eleUtil: ElementUtil;
    private readonly username: Locator;
    private readonly password: Locator;
    private readonly loginButton: Locator;
    private readonly usernameErrorMsg: Locator;
    private readonly passwordErrorMsg: Locator;
    private readonly invalidCredErrorMsh: Locator;

    //Page Class Constructor
    constructor(page: Page) {
        this.page = page;
        this.eleUtil = new ElementUtil(page);
        this.username = page.locator('#user-name');
        this.password = page.locator('#password');
        this.loginButton = page.locator('#login-button');
        this.usernameErrorMsg = page.getByRole('heading', { name: 'Epic sadface: Username is required' });
        this.passwordErrorMsg = page.getByRole('heading', { name: 'Epic sadface: Password is required' });
        this.invalidCredErrorMsh = page.getByRole('heading', { name: 'Epic sadface: Username and password do not match any user in this service' });
    }

    //Page Actions/Methods

    /**
     * Navigate to the login page URL
     */
    async goTologin(baseURL: string | undefined): Promise<void> {
        await this.page.goto(baseURL || 'https://www.saucedemo.com/');
    }

    /**
     * Login to thr Application with provided username and password, then return the page title after login.
     * @param username 
     * @param password 
     * @returns 
     */

    async doLogin(username: string, password: string): Promise<ProductsPage> {
        await this.eleUtil.fill(this.username, username);
        await this.eleUtil.fill(this.password, password);
        await this.eleUtil.click(this.loginButton);
        return new ProductsPage(this.page);
       // const title = await this.page.title();
        //console.log(`Page title after login: ${title}`);
        //return title;
    }

    /**
    * Submits the form with empty username → triggers "Username is required" error.
    * Returns the error message text.
    */
    async getInvalidUsernameMsg(username: string, password: string): Promise<string | null> {
        await this.eleUtil.fill(this.username, username);
        await this.eleUtil.fill(this.password, password);
        await this.eleUtil.click(this.loginButton);
        const usernameerrmsg = await this.eleUtil.getText(this.usernameErrorMsg);
        console.log(`Username error message: ${usernameerrmsg}`);
        return usernameerrmsg;
    }

    /**
     * Submits the form with empty password → triggers "Password is required" error.
     * Returns the error message text.
     */
    async getInvalidPasswordMsg(username: string, password: string): Promise<string | null> {
        await this.eleUtil.fill(this.username, username);
        await this.eleUtil.fill(this.password, password);
        await this.eleUtil.click(this.loginButton);
        const passworderrmsg = await this.eleUtil.getText(this.passwordErrorMsg);
        console.log(`Password error message: ${passworderrmsg}`);
        return passworderrmsg;
    }

    /**
    * Submits the form with wrong credentials → triggers "Username and password do not match" error.
    * Returns the error message text.
    */
    async getInvalidCredentialsMsg(username: string, password: string): Promise<string | null> {
        await this.eleUtil.fill(this.username, username);
        await this.eleUtil.fill(this.password, password);
        await this.eleUtil.click(this.loginButton);
        const invalidcredmsg = await this.eleUtil.getText(this.invalidCredErrorMsh);
        console.log(`Invalid credentials error message: ${invalidcredmsg}`);
        return invalidcredmsg;
    }
}



