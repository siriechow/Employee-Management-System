# Roster HR portal

Open http://127.0.0.1:8787 in a browser. The local Windows launcher creates a private admin.local file. Use admin as the username and the content of that file as the password. Set ADMIN_PASSWORD before starting to override it. Use a long unique value of 12 to 72 ASCII characters.

## Windows setup

Use JDK 17, Maven, and MySQL 8.0 installed in the standard Windows directory. Run the following from this folder.

    powershell.exe -NoProfile -ExecutionPolicy Bypass -File run.ps1

The launcher uses the cached Maven dependencies listed in dependencies.txt when present, otherwise it builds with Maven. A fresh Maven build needs repository access. For a foreground launch use Ctrl+C to stop Java. MySQL remains running. To identify a background instance, check the listening PID with netstat -ano and confirm roster.Portal using the JDK jps -l command before stopping that PID.

The local database uses 127.0.0.1 port 33571. Keep testdb and password.local private and together. Deleting testdb loses the records. For another MySQL database, set DB_URL to a JDBC URL and set DB_USER and DB_PASSWORD before starting. Grant SELECT, INSERT, UPDATE, DELETE and CREATE on the chosen database. Schema creation preserves the original employees table and imports its department names. Use the same character set and collation for the database and employees table.

## Workflows

* Admins can add and edit employees, assign departments and set or reset passwords. Existing records have no login until a password is assigned. Leave the password empty during edits to retain the current credentials. Deleting an employee permanently removes their account, attendance, leave and payroll records.
* Employees sign in with their work email and assigned password. They can upload a profile picture, clock in and out once per day (India time), request leave and print their own salary slips.
* Admins can approve or reject pending leave and issue one final INR payslip per employee per month. Net pay equals gross minus entered deductions. Tax calculations and bank transfers are outside this demo.
* Search and filter the tables before exporting. Excel, CSV and browser printing use all matching rows across pages. Select Save as PDF in the print dialog. Activity displays the latest 500 events.
* Windows email delivery is off by default. To enable leave decision and payslip notifications, configure ROSTER_SMTP_HOST, ROSTER_SMTP_USER, ROSTER_SMTP_PASSWORD and ROSTER_SMTP_FROM for STARTTLS on port 587. Delivery is best effort after the transaction commits. Do not run integration tests with SMTP enabled.

## Tests and deployment

With the server running locally and SMTP disabled, run node verify.js using Node 22. It creates temporary records, deletes them and leaves audit events. For node browser-test.js install Playwright and Chrome. Set BASE to override the local URL. Only run tests on a development instance.

For an optional Linux container build use docker build -t roster . and supply DB_URL, DB_USER, DB_PASSWORD and ADMIN_PASSWORD at runtime with a reachable external MySQL server. Publish only to loopback with -p 127.0.0.1:8787:8787. The PowerShell email helper is Windows only.

This is a local demonstration. Before using real HR data, update dependencies, configure HTTPS, backups and managed secrets, and review access, retention and payroll policies.

## Google setup

Create a Web application OAuth client in https://console.cloud.google.com/auth/clients and configure the consent audience and test users. Register the exact redirect URI below for local testing. Use the same hostname in your browser. Set these variables in your private server environment before starting run.ps1, then restart the server.

    GOOGLE_CLIENT_ID=<web application client ID>
    GOOGLE_CLIENT_SECRET=<client secret>
    GOOGLE_REDIRECT_URI=http://127.0.0.1:8787/google/callback

For public hosting register https://YOUR-HOST/google/callback instead, use that exact value in GOOGLE_REDIRECT_URI, set SECURE_COOKIES=true, and terminate HTTPS at a trusted reverse proxy. Keep the backend private. Never include credentials in Git, JavaScript or screenshots. Review dependencies before deployment. The sign-in limit counts 12 attempts per minute per remote IP per process. Behind a proxy, clients may share that limit.

Employees first sign in with a password and open My profile > Link Google account. Select the verified Google address matching the work email. Subsequent Google sign-ins use the stored Google subject and verified email. No automatic registration or Google access to admin. Password resets remove the link and invalidate old employee sessions. Changing an active login email requires a new password. Unlinking prevents future Google logins. Sign out to close the current session.

## Encrypted leave reasons

New reasons use AES-256-GCM in the browser. Each request gets a random key and 96-bit IV. The employee ID and dates are authenticated with the ciphertext. Save the key securely before submitting and send it separately to the intended HR reviewer over a trusted private channel. In Leave, select Decrypt and enter that key. The key is never submitted to Roster. Losing the key makes decryption impossible. Exports show an Encrypted label.

This protects the reason against disclosure from the stored database. It requires trusted browser code and a secure context (HTTPS or loopback). A compromised endpoint or server delivering modified JavaScript can capture plaintext. Earlier reasons, names, dates, payroll, approval statuses and other fields remain server-readable. Browser encryption does not replace TLS, database access controls or backups.

Run node privacy-test.js using the same Playwright setup as browser-test.js for the two-browser encryption test. With Google configured it also verifies the authorization redirect and rejection of invalid state. Real Google authentication requires a configured client and an interactive Google account.
