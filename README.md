# HopeCare Hospital Patient Management System — DevOps assessment

Fictional demo app for patient registration, appointment management and
service summary. Patient and appointment records are fictional and in
memory; user accounts and sessions are stored in SQLite. Do not enter real
patient information or use this as a clinical system.

## Run locally
Requires Node.js 22.5 or newer (uses Node's built-in SQLite module). In
PowerShell:

```powershell
Set-Location app
npm install
$env:ADMIN_EMAIL = "your-admin@example.test"
$env:ADMIN_PASSWORD = "choose-a-unique-password-with-12-chars-minimum"
$bytes = New-Object byte[] 32
[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
$env:SESSION_SECRET = [Convert]::ToBase64String($bytes)
npm start
```

Replace the example values with unique secrets; do not commit them. The
bootstrap admin is created on first start and the password environment
variable does not reset an existing account. Accounts and sessions are
stored in `app/data/hospital.sqlite` by default. Change `DATA_DIR` to use
another writable directory. Open http://127.0.0.1:3000/ to sign in.

Administrators can create and delete Administrator, Nurse, and Clinician
accounts. Nurses can check in fictional patients, record triage observations,
share handoff notes, and document medication administration. Clinicians can
review triage, add medication orders, and share handoff notes. Each encounter
has a timestamped team timeline. Deleting a patient also deletes their
appointments and demo encounters. Medication details and vital signs are
documentation fields only; the app provides no clinical or prescribing advice.

Signed-in users can register, edit, and delete fictional demo patients and
appointments. The API supports
`GET`/`POST /api/patients`, `PATCH`/`DELETE /api/patients/:patientCode`,
`GET`/`POST /api/appointments`, and `PATCH`/`DELETE /api/appointments/:id`.
Patient, appointment, and care encounter records remain in memory and are lost
on restart. Do not enter real patient information; this is not a clinical
system.

## Docker
Set `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and `SESSION_SECRET` in the shell before
running Docker Compose:

```powershell
docker compose -f docker/docker-compose.yml up --build
```

Compose stores the SQLite account database in a
named volume. Its default `COOKIE_SECURE=false` is for local HTTP testing
only; set it to `true` when the app is served over HTTPS.

## Kubernetes
See k8s/README.md. SQLite uses one replica and a persistent volume claim;
the cluster must provide a default StorageClass. Supply bootstrap credentials
as a Kubernetes Secret, not a ConfigMap.

## Linux
Review scripts/ and config/. Run setup-linux.sh only on a Linux host with
sudo privileges. Adjust service paths if you install scripts elsewhere.

## Assessment evidence
Capture your own screenshots and actual command outputs. Do not submit
illustrative output as proof of personal execution.
## Health Check

The hospital application provides a health check endpoint
to monitor application availability.


Endpoint: http://localhost:3000/health
