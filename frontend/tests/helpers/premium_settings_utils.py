"""Utilities for the premium settings page."""

import time

from selenium.webdriver.common.by import By
from selenium.webdriver.remote.webelement import WebElement
from selenium.webdriver.support import expected_conditions as ec
from selenium.webdriver.support.select import Select

from helpers.jam_test_utils import JamTestUtils


class PremiumSettingsUtils(JamTestUtils):

    def __init__(self, **kwargs):
        self._init(**kwargs)

    @property
    def incomplete_qualifications_alert(self) -> WebElement:
        """Get the incomplete qualifications warning alert element."""

        return self.get_element("incomplete-qualifications-alert")

    @property
    def confirmation_link_alert(self) -> WebElement:
        """Get the confirmation link alert element."""

        return self.get_element("confirmation-link-alert")

    @property
    def confirmation_link_heading(self) -> WebElement:
        """Get the confirmation link heading element."""

        return self.get_element("confirmation-link-heading")

    @property
    def confirmation_link_prompt(self) -> WebElement:
        """Get the confirmation link prompt element."""

        return self.get_element("confirmation-link-prompt")

    @property
    def confirmation_link_confirm_button(self) -> WebElement:
        """Get the confirmation link confirm button element."""

        return self.get_element("confirmation-link-prompt-confirm-button")

    @property
    def confirmation_link_cancel_button(self) -> WebElement:
        """Get the confirmation link cancel button element."""

        return self.get_element("confirmation-link-prompt-cancel-button")

    def dismiss_confirmation_link_alert(self) -> None:
        """Dismiss the warning alert to trigger the showConfirm prompt."""

        self.confirmation_link_alert.find_element(By.CSS_SELECTOR, ".btn-close").click()
        time.sleep(0.5)

    def delete_stripe_data(self) -> None:
        """Delete Stripe customer data for the user"""

        response = self.client.delete("/test/payments/delete-all-customers")
        assert response.status_code == 200

    def advance_clock(self, days: int = 15) -> None:
        """Advance the Stripe clock"""

        response = self.client.post("/test/payments/advance-test-clock", json={"days": days})
        assert response.status_code == 200
        self.advance_browser_clock_days(days)

    @property
    def subscription_button(self) -> WebElement:
        """Subscribe button element"""

        return self.get_element("subscription-button")

    def assert_status_title(self, expected_title: str) -> None:
        """Assert status title"""

        assert self.wait_for_element_text("status-title", expected_title)

    def assert_status_message(self, expected_message: str) -> None:
        """Assert status message"""

        assert self.wait_for_element_text("status-message", expected_message)

    @property
    def stripe_return_to_business_link(self) -> WebElement:
        """Return to business link element"""

        return self.get_element("[data-testid='return-url-link']", By.CSS_SELECTOR)

    def open_stripe_portal_subscription(self) -> None:
        """Open the active subscription page from the Stripe billing portal overview"""

        self.get_element("[data-testid^='overview-active-plan-sub_']", By.CSS_SELECTOR).click()

    def set_stripe_payment_details(self) -> None:
        """Set the card details in the Stripe billing portal payment iframe"""

        self.get_webdriver_wait(15).until(
            ec.frame_to_be_available_and_switch_to_it((By.CSS_SELECTOR, "iframe[src*='elements-inner-payment']"))
        )
        self.get_element("card-tab").click()
        self.set_text(self.get_element("payment-numberInput"), "4242 4242 4242 4242")
        self.set_text(self.get_element("payment-cvcInput"), "123")
        Select(self.get_element("payment-countryInput")).select_by_visible_text("United States")
        self.set_text(self.get_element("payment-expiryInput"), "1228")
        self.set_text(self.get_element("payment-postalCodeInput"), "10001")
        self.driver.switch_to.default_content()

    def add_stripe_portal_payment_method(self) -> None:
        """Add a card to the active subscription from the Stripe billing portal"""

        self.open_stripe_portal_subscription()
        self.get_element("[data-testid='payment-method-section'] a", By.CSS_SELECTOR).click()
        self.get_element("a[href*='/add-payment-method']", By.CSS_SELECTOR).click()
        self.set_stripe_payment_details()
        self.get_element("[data-testid='add-payment-method-confirm-button']", By.CSS_SELECTOR).click()
        self.get_element("[data-testid='update-subscription-payment-method-save-button']", By.CSS_SELECTOR).click()
        self.get_element("[data-testid='subscription-detail-page-payment-instrument']", By.CSS_SELECTOR, enabled=False)

    def cancel_stripe_portal_subscription(self) -> None:
        """Cancel the active subscription from the Stripe billing portal"""

        self.open_stripe_portal_subscription()
        self.get_element("[data-testid='cancel-subscription-button']", By.CSS_SELECTOR).click()
        self.get_element(
            "//*[@data-testid='cancel-subscription-v2-page']//a[@role='button'][contains(., 'Cancel plan')]", By.XPATH
        ).click()
        self.get_element("[data-testid='cancel-subscription-confirmed-page']", By.CSS_SELECTOR, enabled=False)

    def switch_to_stripe_checkout_frame(self) -> None:
        """Switch into the Stripe Checkout iframe holding the contact, payment and submit form"""

        self.get_webdriver_wait(15).until(
            ec.frame_to_be_available_and_switch_to_it((By.CSS_SELECTOR, "iframe[src*='elements-inner-habanero']"))
        )

    @property
    def stripe_checkout_submit_button(self) -> WebElement:
        """Checkout submit button element (must be inside the Stripe Checkout iframe)"""

        return self.get_element("[data-testid='payment-form-submit-button']", By.CSS_SELECTOR)

    def start_stripe_trial(self) -> None:
        """Submit the Stripe Checkout trial form"""

        self.switch_to_stripe_checkout_frame()
        self.stripe_checkout_submit_button.click()
        self.driver.switch_to.default_content()

    def subscribe_with_stripe_checkout(self) -> None:
        """Fill in the card details in the Stripe Checkout form and submit it"""

        self.switch_to_stripe_checkout_frame()
        self.get_element("//*[normalize-space(text())='Card']", By.XPATH).click()
        self.set_text(self.get_element("payment-numberInput"), "4242 4242 4242 4242")
        self.set_text(self.get_element("payment-expiryInput"), "1228")
        self.set_text(self.get_element("payment-cvcInput"), "123")
        self.set_text(self.get_element("payment-nameInput"), "Test User")
        Select(self.get_element("payment-countryInput")).select_by_visible_text("United Kingdom")
        self.stripe_checkout_submit_button.click()
        self.driver.switch_to.default_content()
