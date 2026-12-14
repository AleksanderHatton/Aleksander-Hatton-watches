import React from 'react';
export function ContactFields({
  details,
  change,
  children,
}: {
  details: { name: string; email: string; phone: string };
  change: React.ChangeEventHandler<HTMLInputElement>;
  children?: React.ReactNode;
}) {
  return (
    <>
      <h2>Your details</h2>
      <label className="full">
        Full name *
        <input
          name="name"
          required
          autoComplete="name"
          value={details.name}
          onChange={change}
          maxLength={120}
        />
      </label>
      <label>
        Email *
        <input
          type="email"
          name="email"
          required
          autoComplete="email"
          value={details.email}
          onChange={change}
          maxLength={320}
        />
      </label>
      <label>
        Phone number *
        <input
          type="tel"
          name="phone"
          required
          autoComplete="tel"
          value={details.phone}
          onChange={change}
          maxLength={40}
        />
      </label>
      {children}
      <p className="hint">
        We use these details to respond to your request.{' '}
        <a className="text-link" href="/policies/privacy">
          Privacy information
        </a>
      </p>
    </>
  );
}
export function RequestSent({ children }: { children: React.ReactNode }) {
  return (
    <div className="after-form" role="status">
      <h2>Thank you</h2>
      <p>{children}</p>
      <a className="primary" href="/shop">
        Browse watches
      </a>
    </div>
  );
}
