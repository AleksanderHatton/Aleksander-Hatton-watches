-- Apply before enabling Google Customer Reviews. Safe to repeat.
-- NULL until a verified return claims its single opt-in. This is never proof of consent.
-- No new privileges, customer details, ratings or changes to the payment functions.
alter table public.orders add column if not exists google_review_offered_at timestamptz;
