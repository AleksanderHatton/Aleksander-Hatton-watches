# Google Customer Reviews for AH Watches

This is an optional, free store survey on the website checkout. It ships disabled.
Leave it off until the business approves the rollout, terms and privacy arrangements.

## What the buyer sees

1. The contact form explains the transfer below the email field, before leaving for Stripe. It links to the privacy notice.
2. Stripe returns the browser to `/account?payment=success&session_id={CHECKOUT_SESSION_ID}`. Stripe fills in its own placeholder. Only the checkout browser has the signed, hour-long, HTTP-only receipt cookie. Guest and signed-in purchases use the same flow.
3. A separate, mobile-friendly HTML5 confirmation view replaces the dashboard on that return. It removes the session parameter from the address bar and requests verification by same-origin POST. The initial return URL still reaches Netlify. Keep full request URLs, cookies and response bodies out of logs and analytics.
4. The signed Stripe webhook or existing reconciliation must have marked the order Paid. The server also retrieves the live Stripe session and checks the order, watch, amount, GBP currency, email, GB shipping country and successful, captured payment. It withholds invitations for test, unpaid, expired, mismatched, disputed or refunded payments at verification time.
5. A conditional update to one order prevents duplicate attempts across simultaneous tabs, reloads and replays. The timestamp records the attempt to deliver an invitation. It cannot establish that the buyer saw it, opted in or submitted a review.
6. The browser loads Google's official survey opt-in once. The merchant ID, order ID, order confirmation email, delivery country and estimated delivery date are passed to Google when the prompt loads, **before the buyer chooses whether to receive a survey**. The estimate uses the existing maximum dispatch and transit times, London dates and England and Wales working days. The five-day example starting 24 December 2026 gives 5 January 2027. Review the holiday list annually and for exceptional closures.

Google may send an email after estimated delivery only to customers who opt in. Only buyers can provide the feedback. Offer the same choice on all verified website purchases. Never import eBay feedback, add pre-filled ratings, offer incentives, screen by sentiment or send replacement invitations. There is no badge, ratings markup or product feed change.

## Rollout after approval

- In Merchant Center check the exact store, claimed domain and free Google Customer Reviews add-on under Settings → Add-ons. The authorised business representative needs to review and accept the applicable programme agreement. Product Ratings is a separate programme.
- Check the privacy notice, lawful basis for the transfer and whether Google's current scripts use any storage that requires prior consent in the UK. The Google survey choice covers receiving the survey. It does not authorise the earlier transfer. Keep the feature off until these checks are satisfied.
- Apply `supabase/google-customer-reviews.sql` once to the existing orders database. It only adds a nullable timestamp. Keep the existing RLS, reservation routines, required Stripe webhook events and signature checks in place.
- Check that the existing restricted Stripe credential can retrieve Checkout Sessions with the PaymentIntent and latest charge expanded. Do not put credentials in Git, Vite or browser code. Configure Netlify production Functions only. Set `SITE_URL` to `https://ahwatches.com`, confirm the runtime URL is the same, set `GOOGLE_CUSTOMER_REVIEWS_MERCHANT_ID` to the verified numeric store ID, and set `GOOGLE_CUSTOMER_REVIEWS_RETURN_KEY` to a separate, randomly generated 32-byte secret in hex. Leave `GOOGLE_CUSTOMER_REVIEWS_ENABLED` off in every preview, branch and test environment.
- Run `npm ci` and `npm run check` using Node 22 or later. Mocks in `tests/google-reviews.test.ts` exercise the SDK calls, signed browser binding, duplicate prevention and a local PostgreSQL migration. Never send sample transactions to Google or pay for a test watch. Use a stub for the Google script and isolated test data for browser tests.
- After approval and the checks above, set `GOOGLE_CUSTOMER_REVIEWS_ENABLED=true` only for the production deployment. Netlify picks up variable changes on a new deploy. Keep the Vite confirmation template in the page function bundle. Only that response permits the Google script and frame. Retain the rest of the site's existing policy.
- On genuine purchases monitor Merchant Center → Reviews → Google Customer Reviews. Check the opt-in, email and response counts separately. Activation does not guarantee publication or immediate stars.

## Failure and rollback

The confirmation page polls for up to about one minute while payment is pending. A closed page, a different browser, blocked cookies, a blocked script, a late payment or an unavailable service may mean the buyer misses the invitation. The feature never changes fulfilment, cancels payment, retries a charge or sends a fallback email. Subsequent refunds or disputes cannot withdraw an invitation already passed to Google.

To disable collection, switch off the production flag and redeploy, or restore the preceding deploy. Leave the nullable column and timestamps intact. Disabling the feature cannot recall data previously shared or cancel a survey Google has already scheduled.

## Reference links

- [Programme setup](https://support.google.com/merchants/answer/14628817?hl=en-GB) and [eligibility](https://support.google.com/merchants/answer/14629803?hl=en-GB)
- [Opt-in fields](https://support.google.com/merchants/answer/14629205?hl=en-GB), [survey and data sharing](https://support.google.com/merchants/answer/14629305?hl=en-GB) and [store rating eligibility](https://support.google.com/merchants/answer/190657?hl=en-GB)
- [Stripe’s return URL](https://docs.stripe.com/payments/checkout/custom-success-page) and [fulfilment](https://docs.stripe.com/checkout/fulfillment)
- [Netlify runtime variables](https://docs.netlify.com/build/functions/environment-variables/) and [response headers](https://docs.netlify.com/manage/routing/headers/)
- [GOV.UK bank holidays](https://www.gov.uk/bank-holidays) and [ICO privacy notices](https://ico.org.uk/for-organisations/advice-for-small-organisations/privacy-notices-and-cookies/cookies-and-privacy-notices-in-detail/)
