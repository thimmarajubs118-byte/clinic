# Deploy
1. Supabase > SQL Editor: run schema.sql (empty project).
2. Authentication > turn on "Confirm email"; set Site URL to your Vercel URL.
3. In this folder: `npx vercel --prod` (framework: Other, no build step).
4. Register, then run the admin SQL at the end of schema.sql. Doctors and receptionists register, then admin sets their role.

# Test before real use (use fake data)
- Patient A cannot see patient B's appointments or records.
- Patient cannot change own role.
- Same patient, doctor and date cannot be booked twice.
- Receptionist sees no medical records; doctor without an appointment sees none.
- Anonymised account cannot read or book.

Limits: walk-in patients must register first; queue updates on reload; past-dated appointments are not listed.
