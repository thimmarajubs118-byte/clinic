# Security report (design review; not yet tested against a live database)
This is a new build, so these are risks addressed in the design, not flaws found in your old code.

| # | Risk | Control |
|---|------|---------|
|1,5|Anyone with the public key reads patient data|RLS on all tables, anon has no table access, HTTPS only|
|2,3|Weak login, plain-text passwords|Supabase Auth (hashed passwords)|
|4|User makes themselves admin|Signup is always patient; role column not writable; only admin_update changes roles|
|6|Data leaks in errors/logs|Generic error messages, no console logging|
|7|Duplicate or forged bookings|Writes only through book/set_status; lock and unique indexes|
|8|Fake prescriptions|Only a doctor with an appointment with that patient can add; only the author can edit|
|9|Stolen or idle session|sessionStorage, 15 minute idle sign-out, CSP|
|10|Unsafe deletion|Request, then admin anonymises; medical records are kept|
|11|Malicious input, XSS|Database checks and textContent rendering|

## Still open (do before real patients)
- Dashboard: turn on email confirmation, minimum password length 10, CAPTCHA, and MFA for staff (MFA also needs app code).
- After anonymising, delete that user under Authentication (it holds the email).
- Medical text may still contain identifiers. Confirm retention period and DPDP Act duties with a lawyer.
- No audit log of who viewed or edited records; edits overwrite the old text.
- A doctor keeps access to a patient's history after any non-cancelled appointment.
